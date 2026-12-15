import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = ['backend/src/index.ts','backend/index.ts','server/index.ts']
  .map((path) => join(root, path)).find((path) => existsSync(path));
assert(entry, 'Could not locate the Movie Time API entry point');
const backend = existsSync(join(root,'backend','package.json')) ? join(root,'backend') : root;
const frontend = existsSync(join(root,'frontend','package.json')) ? join(root,'frontend') : root;
const { io } = createRequire(join(frontend,'package.json'))('socket.io-client');

const port = randomInt(42000, 52000);
const base = 'http://127.0.0.1:' + port;
const data = await mkdtemp(join(tmpdir(), 'movie-time-qa-'));
let child, socket;

async function start() {
  let log = '';
  let error;
  child = spawn(process.execPath, ['--import','tsx',entry], {
    cwd: backend, env: { ...process.env, NODE_ENV:'test', PORT:String(port), DATA_DIR:data },
    windowsHide:true, stdio:['ignore','pipe','pipe'],
  });
  child.on('error', (err) => { error=err; });
  child.stdout.on('data',(part) => { log+=part; });
  child.stderr.on('data',(part) => { log+=part; });
  for (let i=0;i<75;i++) {
    if (error) throw error;
    if (child.exitCode !== null) throw Error('Test server exited: '+log);
    if (log.includes('API listening on')) return;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw Error('Test server did not start: '+log);
}
async function stop() {
  socket?.disconnect();
  socket=undefined;
  if (child?.pid && child.exitCode===null && child.signalCode===null) {
    const exited=once(child,'exit');
    child.kill();
    await exited;
  }
}
function session() {
  return {
    cookie:'',
    async request(path,method='GET',body,status=200) {
      const headers={};
      if(this.cookie) headers.Cookie=this.cookie;
      if(body!==undefined) headers['Content-Type']='application/json';
      const response=await fetch(base+'/api'+path,{
        method,headers,signal:AbortSignal.timeout(5000),
        body:body===undefined ? undefined : JSON.stringify(body),
      });
      const next=response.headers.get('set-cookie');
      if(next) this.cookie=next.split(';')[0];
      const result=await response.json();
      assert.equal(response.status,status,method+' '+path.split('?')[0]+': '+(result.error??'HTTP status'));
      return result;
    },
  };
}

try {
  await start();
  const a=session(), b=session();
  const initialA=await a.request('/state');
  const initialB=await b.request('/state');
  assert.notEqual(initialA.user.id,initialB.user.id);
  assert(a.cookie && b.cookie);
  await a.request('/profile','POST',{name:'Movie Time QA',genres:['Sci-Fi']});
  await a.request('/preferences','POST',{favs:[1],watchlist:[2],communitiesJoined:[]});

  const community='Sci-Fi Universe';
  const communityToggle='/communities/'+encodeURIComponent(community)+'/toggle';
  for(const joined of [true,false,true]) {
    assert.equal((await a.request(communityToggle,'POST')).joined,joined);
  }
  assert(!(await b.request('/state')).communitiesJoined.includes(community));

  const create=(privacy)=>a.request('/rooms','POST',{
    name:privacy+' QA Room',description:'Isolated smoke test',genre:'Sci-Fi',privacy,
  },201);
  const publicRoom=(await create('Public')).room;
  const privateRoom=(await create('Private')).room;
  const browse=(await b.request('/state')).rooms;
  assert(browse.some(({id})=>id===publicRoom.id));
  assert(!browse.some(({id})=>id===privateRoom.id));
  await b.request('/rooms/'+publicRoom.id+'/join','POST');
  await b.request('/rooms/'+publicRoom.id+'/join','DELETE');
  assert(privateRoom.inviteCode);
  await b.request('/rooms/'+privateRoom.id+'?invite='+encodeURIComponent(privateRoom.inviteCode));
  assert((await b.request('/state')).joined.includes(privateRoom.id));
  console.log('PASS sessions, profiles, public rooms, and private invitations');

  socket=io(base,{extraHeaders:{Cookie:b.cookie},reconnection:false,timeout:5000});
  await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});
  const subscribed=await socket.timeout(5000).emitWithAck('room:join',privateRoom.id);
  assert.equal(subscribed.ok,true);
  const text='QA: see you at Movie Time';
  let timer;
  try {
    const receipt=new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('No room message received')),5000);
      socket.once('room:message',resolve);
    });
    const [posted,received]=await Promise.all([
      a.request('/rooms/'+privateRoom.id+'/messages','POST',{message:text},201),receipt,
    ]);
    assert.equal(received.id,posted.message.id);
    assert.equal(received.text,text);
  } finally { clearTimeout(timer); }
  console.log('PASS live chat between two independent sessions');
  socket.disconnect();
  const missed='QA: sent while the other guest is offline';
  const missedMessage=(await a.request('/rooms/'+privateRoom.id+'/messages','POST',{message:missed},201)).message;
  const reconnect=once(socket,'connect');
  socket.connect();
  let reconnectTimer;
  try {
    await Promise.race([reconnect,new Promise((_,reject)=>{
      reconnectTimer=setTimeout(()=>reject(Error('Socket did not reconnect')),5000);
    })]);
  } finally { clearTimeout(reconnectTimer); }
  assert.equal((await socket.timeout(5000).emitWithAck('room:join',privateRoom.id)).ok,true);
  const backlog=(await b.request('/state')).messages[privateRoom.id];
  assert.equal(backlog.filter(message=>message.id===missedMessage.id).length,1);
  console.log('PASS missed messages can be restored from persisted state after reconnect');

  for(const expected of [true,false,true]) {
    assert.equal((await a.request('/votes/1/toggle','POST')).voted,expected);
  }
  await b.request('/votes/1/toggle','POST');
  await a.request('/votes/1/toggle?period=week','POST');
  const [daily,weekly,weeklyB]=await Promise.all([
    b.request('/leaderboards?period=day'),
    a.request('/leaderboards?period=week'),
    b.request('/leaderboards?period=week'),
  ]);
  assert.equal(daily.counts[1],2,'two guest accounts count as two voters');
  assert.equal(weekly.counts[1],1,'daily votes do not count in the independently selected weekly vote');
  assert.deepEqual(daily.myVotes,[1]);
  assert.deepEqual(weekly.myVotes,[1]);
  assert.deepEqual(weeklyB.myVotes,[],'my weekly votes are separate from daily votes');
  await b.request('/votes/1/toggle?period=week','POST');
  assert.equal((await a.request('/leaderboards?period=week')).counts[1],2);
  console.log('PASS community membership and shared, deduplicated leaderboard counts');

  await a.request('/rooms/'+privateRoom.id+'/movie','POST',{movie:'Interstellar'});
  const watch=(await a.request('/watch-sessions','POST',{
    roomId:privateRoom.id,movieId:1,date:'Tomorrow 7pm',
  },201)).session;
  await stop();
  await start();
  const savedA=await a.request('/state');
  const savedB=await b.request('/state');
  assert.equal(savedA.user.id,initialA.user.id);
  assert.equal(savedA.user.name,'Movie Time QA');
  assert.deepEqual(savedA.favs,[1]);
  assert.deepEqual(savedA.watchlist,[2]);
  assert.equal(savedA.votes.filter((id)=>id===1).length,1);
  assert(savedA.sessions.some(({id})=>id===watch.id));
  assert(savedB.messages[privateRoom.id].some((message)=>message.text===text));
  assert(savedA.communitiesJoined.includes(community));
  assert(!savedB.communitiesJoined.includes(community));
  assert.equal(savedB.rooms.find(({id})=>id===privateRoom.id)?.movie,'Interstellar');
  assert.equal((await b.request('/leaderboards?period=day')).counts[1],2);
  const trending=await b.request('/trending?genre=Sci-Fi');
  const row=trending.films.find(({filmId})=>filmId==='1');
  assert.equal(row?.uniqueMembers,2,'genre trending deduplicates members across vote periods');
  assert.equal(row?.externalSource,null,'no external rating is advertised without data');
  assert.equal(trending.outsideRatings,false);
  assert.equal('memberKey' in row,false,'no individual identity is returned');
  console.log('PASS vote add/remove, watch session, genre trending, and database persistence after restart');
} finally {
  await stop();
  await unlink(join(data,'movie-time.sqlite')).catch(()=>{});
  await rmdir(data).catch(()=>{});
}
