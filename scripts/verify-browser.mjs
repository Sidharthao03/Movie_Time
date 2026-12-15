import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { WebSocket } from 'ws';

const root=fileURLToPath(new URL('../',import.meta.url));
const chrome=[
  process.env.CHROME_BIN,
  process.env.ProgramFiles&&join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe'),
  process.env['ProgramFiles(x86)']&&join(process.env['ProgramFiles(x86)'],'Google/Chrome/Application/chrome.exe'),
].find(p=>p&&existsSync(p));
assert(chrome,'Install Chrome or set CHROME_BIN for the optional browser test');
assert(existsSync(join(root,'dist','index.html')),'Build the frontend first: npm run build');
const temp=await realpath(tmpdir());
const dir=await realpath(await mkdtemp(join(temp,'movie-browser-qa-')));
const apiPort=randomInt(41000,45000), uiPort=randomInt(48000,52000);
const base='http://127.0.0.1:'+uiPort;
const service='http://127.0.0.1:'+apiPort;
const sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
let api, browser, web, cdp;

async function poll(label,fn,timeout=10000){
  const end=Date.now()+timeout;
  let last;
  while(Date.now()<end){
    try { last=await fn(); if(last) return last; } catch(error){last=error;}
    await sleep(125);
  }
  throw Error(label+' did not finish: '+String(last));
}

async function stop(child) {
  if(child?.pid&&child.exitCode===null&&child.signalCode===null){
    const exited=once(child,'exit');
    child.kill();
    await exited;
  }
}

try {
  api=spawn(process.execPath,['--import','tsx','backend/index.ts'],{
    cwd:root,windowsHide:true,env:{...process.env, NODE_ENV:'test', PORT:String(apiPort),
      DATA_DIR:dir, CORS_ORIGIN:base, TMDB_API_KEY:''},stdio:['ignore','pipe','pipe'],
  });
  let log='';
  api.stdout.on('data',buffer=>{log+=buffer;});
  api.stderr.on('data',buffer=>{log+=buffer;});
  await poll('Isolated API startup',()=>log.includes('API listening on'));
  web=await preview({configFile:false,root,preview:{
    host:'127.0.0.1',port:uiPort,strictPort:true,
    proxy:{'/api':service,'/socket.io':{target:service,ws:true}},
  }});
  browser=spawn(chrome,['--headless=new','--disable-gpu','--disable-background-networking',
    '--no-first-run','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',
    '--remote-debugging-port=0','--user-data-dir='+join(dir,'profile'),'about:blank'],
    {windowsHide:true,stdio:'ignore'});
  const [port,path]=(await poll('Test browser startup',()=>readFile(join(dir,'profile','DevToolsActivePort'),'utf8'))).trim().split(/\r?\n/);
  cdp=new WebSocket('ws://127.0.0.1:'+port+path);
  await once(cdp,'open',{signal:AbortSignal.timeout(7000)});
  let counter=0;
  const pending=new Map();
  cdp.on('message',raw=>{
    const packet=JSON.parse(raw);
    const call=pending.get(packet.id);
    if(!call) return;
    pending.delete(packet.id);
    clearTimeout(call.timer);
    if(packet.error) call.reject(Error(packet.error.message));
    else call.resolve(packet.result);
  });
  function send(method,params={},sessionId) {
    const id=++counter;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{ pending.delete(id); reject(Error(method+' timed out')); },6500);
      pending.set(id,{resolve,reject,timer});
      cdp.send(JSON.stringify({id,method,params,sessionId}));
    });
  }
  async function tab(){
    const {browserContextId}=await send('Target.createBrowserContext');
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    return {
      sessionId,
      navigate:(path)=>send('Page.navigate',{url:base+path},sessionId),
      async run(expression){
        const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
        if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
        return result.result.value;
      },
    };
  }
  const [a,b]=await Promise.all([tab(),tab()]);
  const ready=(t,text)=>poll(text,()=>t.run('document.body?.innerText.includes('+JSON.stringify(text)+')'));
  const fetchIn=(t,path,method='GET',data)=>t.run(
    '(async()=>{const r=await fetch('+JSON.stringify('/api'+path)+',{method:'+JSON.stringify(method)+
    ',headers:{"Content-Type":"application/json"},body:'+JSON.stringify(data===undefined?undefined:JSON.stringify(data))+
    '});if(!r.ok)throw Error("HTTP "+r.status);return await r.json()})()');
  const click=(t,label)=>t.run('(()=>{const el=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==='+JSON.stringify(label)+'&&!b.disabled);if(!el)return false;el.click();return true;})()');

  if(process.argv.includes('--social')){
    const input=(tab,label,value)=>tab.run('(()=>{const l=[...document.querySelectorAll("label")].find(e=>e.firstChild?.textContent?.trim()==='+JSON.stringify(label)+');const field=l?.querySelector("input,textarea");if(!field)return false;const proto=field.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(field,'+JSON.stringify(value)+');field.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
    const form=async(tab,label,value)=>poll('set '+label,()=>input(tab,label,value));
    async function signup(tab,handle){
      await tab.navigate('/social');await ready(tab,'Create an account');
      assert(await click(tab,'Create an account'));await ready(tab,'Create Movie Time account');
      await form(tab,'Username',handle);await form(tab,'Password','browser fixture phrase '+handle);
      assert(await click(tab,'Create Movie Time account'));
      await ready(tab,'Signed in as @'+handle);
    }
    await signup(a,'alice_browser');await signup(b,'bob_browser');
    await fetchIn(a,'/preferences','POST',{favs:[],watchlist:[1],communitiesJoined:[]});
    async function find(tab,handle){
      await form(tab,'Find by username',handle);
      assert(await click(tab,'Find person'));
    }
    await find(b,'alice_browser');await ready(b,'This person hasn’t shared');
    assert(await click(b,'Send friend request'));
    await ready(b,'Cancel request');
    assert(await click(a,'Refresh connections'));
    await ready(a,'Incoming friend request');
    assert(await click(a,'@bob_browser · Incoming friend request'));
    await ready(a,'Accept friend request');assert(await click(a,'Accept friend request'));
    await ready(a,'Remove friend');
    assert(await click(a,'Share my watchlist'));
    await ready(a,'Revoke watchlist access');
    assert(await click(b,'Refresh profile'));
    await poll('shared list',()=>b.run('document.querySelector(".mt-social-columns>section ul")?.children.length===1'));
    assert(await click(a,'Revoke watchlist access'));
    await ready(a,'Watchlist access revoked.');
    assert(await click(b,'Refresh profile'));
    await ready(b,'This person hasn’t shared');
    assert(await click(a,'My profile'));
    await ready(a,'Publish post');await form(a,'Write a post','Browser fixture favorite tonight.');
    await poll('publish post',()=>click(a,'Publish post'));await ready(a,'Browser fixture favorite tonight.');
    assert(await click(b,'Refresh profile'));
    await ready(b,'Browser fixture favorite tonight.');
    assert(await click(b,'Sign out'));
    await ready(b,'Sign in to Movie Time');
    console.log('PASS browser account upgrades, followable profiles, accepted friends, posts and revocable watchlist sharing');
  } else if(process.argv.includes('--media')){
    await a.navigate('/watch-online');
    await ready(a,'Pendatang');await ready(a,'PUPARIA');
    assert(await a.run('(()=>{const button=[...document.querySelectorAll(".licensed-shelf button")].find(b=>b.textContent.startsWith("Pendatang"));button?.click();return !!button;})()'));
    await ready(a,'Feature film');
    assert(await click(a,'Load official player'));
    await poll('public licensed feature metadata',()=>a.run('document.querySelector(".licensed-screen video")?.duration>5800'),14000);
    await a.run('document.querySelector(".licensed-screen video").muted=true;document.querySelector(".licensed-screen video").play().then(()=>true)');
    await poll('actual feature frames advance',()=>a.run('document.querySelector(".licensed-screen video")?.currentTime>1'),12000);
    console.log('PASS the full feature Pendatang plays from the Creative Commons stream in Chrome');
    await Promise.all([a.navigate('/rooms'),b.navigate('/rooms')]);
    await Promise.all([ready(a,'Rooms with a pulse.'),ready(b,'Rooms with a pulse.')]);
    await Promise.all([fetchIn(a,'/state'),fetchIn(b,'/state')]);
    const roomId=(await fetchIn(a,'/rooms','POST',{name:'Direct screening QA',description:'Authorized streaming verification',genre:'Drama',privacy:'Public'})).room.id;
    await fetchIn(b,'/rooms/'+roomId+'/join','POST');
    await Promise.all([a.navigate('/rooms/'+roomId),b.navigate('/rooms/'+roomId)]);
    await ready(a,'Watch together');
    await poll('select direct screening',()=>a.run('(()=>{const s=document.querySelector(".room-screening select");if(!s||s.disabled)return false;s.value="pendatang";s.dispatchEvent(new Event("change",{bubbles:true}));return true;})()'));
    await Promise.all([ready(a,'Screening: Pendatang'),ready(b,'Screening: Pendatang')]);
    await Promise.all([poll('host enables player',()=>click(a,'Enable synchronized player')),poll('guest enables player',()=>click(b,'Enable synchronized player'))]);
    const prepare=(tab)=>poll('metadata and muted test player',()=>tab.run('(()=>{const video=document.querySelector(".room-screening-frame video");if(!video)return false;video.muted=true;return video.duration>5800;})()'),14000);
    await Promise.all([prepare(a),prepare(b)]);
    await poll('host play',()=>click(a,'Play for room'));
    const active=(tab)=>tab.run('(()=>{const v=document.querySelector(".room-screening-frame video");return v&&!v.paused&&v.currentTime>1;})()');
    await Promise.all([poll('host plays the live file',()=>active(a),14000),poll('guest plays the live file',()=>active(b),14000)]);
    await poll('host pauses',()=>click(a,'Pause for room'));
    const paused=(tab)=>tab.run('document.querySelector(".room-screening-frame video")?.paused');
    await Promise.all([poll('host pauses',()=>paused(a)),poll('guest pauses',()=>paused(b))]);
    console.log('PASS two browsers play and pause an actual authorized feature film in sync');
  } else {
  await a.navigate('/explore');
  await ready(a,'Watch full films in Open Cinema');
  const link=await a.run('document.querySelector("a[href=\\"/watch-online\\"]")?.getAttribute("href")');
  assert.equal(link,'/watch-online');
  await a.navigate(link);
  await ready(a,'Wing It!');
  assert.equal(await a.run('document.querySelectorAll(".licensed-shelf button").length'),10);
  await send('Network.enable',{},a.sessionId);
  await send('Network.setBlockedURLs',{urls:['*youtube*']},a.sessionId);
  assert(await click(a,'Load official player'));
  await poll('official playback iframe',()=>a.run('document.querySelector(".licensed-screen iframe")?.src.includes("YE7VzlLtp-4")'));
  console.log('PASS browser navigation from Explore to ten official films and the official player');

  await a.navigate('/moviepal');
  await ready(a,'MoviePal is all ears.');
  const history=[{id:'older',role:'user',content:'I want sci-fi movies.'},...Array.from({length:16},(_,i)=>({id:'old-'+i,role:'assistant',content:'An older demo reply.'}))];
  await a.run('localStorage.setItem("mt-moviepal",'+JSON.stringify(JSON.stringify(history))+')');
  await a.navigate('/moviepal');
  await ready(a,'I want sci-fi movies.');
  await poll('chat form',()=>a.run('Boolean(document.querySelector("textarea"))'));
  const submitted=await a.run('(()=>{const el=document.querySelector("textarea");if(!el?.form)return false;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(el,"show me more");el.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
  assert(submitted);
  await poll('chat submit',()=>a.run('(()=>{const form=document.querySelector("textarea")?.form;const button=form?.querySelector("button.primary");if(!button||button.disabled)return false;form.requestSubmit();return true;})()'));
  await ready(a,'From the Movie Time collection');
  await ready(a,'Interstellar');
  console.log('PASS MoviePal browser remembers an older genre without a paid AI request');

  await Promise.all([a.navigate('/rooms'),b.navigate('/rooms')]);
  await Promise.all([ready(a,'Rooms with a pulse.'),ready(b,'Rooms with a pulse.')]);
  const ua=await fetchIn(a,'/state'), ub=await fetchIn(b,'/state');
  assert.notEqual(ua.user.id,ub.user.id);
  await fetchIn(a,'/profile','POST',{name:'Caller QA',genres:['Sci-Fi']});
  await fetchIn(b,'/profile','POST',{name:'Recipient QA',genres:['Sci-Fi']});
  const created=await fetchIn(a,'/rooms','POST',{name:'Video QA Room',description:'Synthetic test',genre:'Sci-Fi',privacy:'Public'});
  const roomId=created.room.id;
  await fetchIn(b,'/rooms/'+roomId+'/join','POST');
  await Promise.all([a.navigate('/rooms/'+roomId),b.navigate('/rooms/'+roomId)]);
  await Promise.all([ready(a,'Invite to video call'),ready(b,'Invite to video call')]);
  assert.equal(await a.run('document.querySelectorAll(".room-call video").length'),0);
  const select='(()=>{const el=document.querySelector(".room-call select");if(!el||el.disabled||!Array.from(el.options).some(o=>o.value==='+JSON.stringify(ub.user.id)+'))return false;el.value='+JSON.stringify(ub.user.id)+';el.dispatchEvent(new Event("change",{bubbles:true}));return true;})()';
  await poll('select a call recipient',()=>a.run(select));
  await poll('invite recipient',()=>click(a,'Invite to video call'));
  await ready(b,'Accept with camera and mic');
  assert(await click(b,'Accept with camera and mic'));
  await Promise.all([ready(a,'In a call with'),ready(b,'In a call with')]);
  const tracks='document.querySelectorAll(".room-call video")[1]?.srcObject?.getVideoTracks().length>0';
  assert(await a.run(tracks)); assert(await b.run(tracks));
  await send('Network.enable',{},b.sessionId);
  await send('Network.setBlockedURLs',{urls:['*youtube*']},b.sessionId);
  await poll('select an official film',()=>a.run('(()=>{const s=document.querySelector(".room-screening select");if(!s||s.disabled)return false;s.value="sintel";s.dispatchEvent(new Event("change",{bubbles:true}));return true;})()'));
  await ready(b,'Screening: Sintel');
  assert.equal(await b.run('document.querySelector(".room-screening select")===null'),true);
  assert(await click(b,'Enable synchronized player'));
  await poll('synchronized official iframe',()=>b.run('document.querySelector(".room-screening-frame iframe")?.src.includes("enablejsapi=1")'));
  await poll('host plays for room',()=>click(a,'Play for room'));
  await ready(a,'Pause for room');
  console.log('PASS browser host selects an official screening, guest joins player, and host playback controls update');
  const love='(()=>{const button=[...document.querySelectorAll(".room-reaction-buttons button")].find(b=>b.getAttribute("aria-label")==="React: Love");if(!button||button.disabled)return false;button.click();return true;})()';
  await poll('send a live reaction',()=>a.run(love));
  await poll('receive a live reaction',()=>b.run('document.querySelector(".room-reaction-stream")?.innerText.includes("Caller QA")'));
  console.log('PASS two Chrome users share live emoji reactions while watching together');
  assert(await click(a,'End call'));
  await ready(b,'The call ended.');
  assert.equal(await a.run('document.querySelectorAll(".room-call video").length'),0);
  assert.equal(await b.run('document.querySelectorAll(".room-call video").length'),0);
  console.log('PASS two isolated browser users connect and end a call with synthetic camera and microphone');
  }
} finally {
  cdp?.terminate();
  await stop(browser);
  if(web) {
    web.httpServer.closeAllConnections();
    await Promise.race([new Promise(resolve=>web.httpServer.close(resolve)),sleep(2000)]);
  }
  await stop(api);
  const scope=relative(temp,dir);
  if(scope.startsWith('movie-browser-qa-')&&!isAbsolute(scope)&&!/[\\/]/.test(scope)) await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
}