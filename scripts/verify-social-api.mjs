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
const data = await mkdtemp(join(tmpdir(), 'movie-social-qa-'));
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

const a=session(),b=session(),c=session();
try {
  await start();
  const guest=await a.request('/state');
  await a.request('/preferences','POST',{favs:[],watchlist:[1,2],communitiesJoined:[]});
  const oldGuest=a.cookie;
  await c.request('/social/contacts','GET',undefined,401);
  socket=io(base,{extraHeaders:{Cookie:a.cookie},reconnection:false,timeout:5000});
  await new Promise((accept,reject)=>{socket.once('connect',accept);socket.once('connect_error',reject);});
  const disconnected=once(socket,'disconnect',{signal:AbortSignal.timeout(5000)});
  const author=(await a.request('/accounts/register','POST',{handle:'alice_qa',password:'fixture only alpha phrase'},201)).account;
  await disconnected;
  assert.equal(author.userId,guest.user.id);
  assert.notEqual(a.cookie,oldGuest);
  c.cookie=oldGuest;
  assert.equal((await c.request('/accounts')).account,null);
  await b.request('/accounts/register','POST',{handle:'bob_qa',password:'fixture only beta phrase'},201);
  assert.equal((await b.request('/accounts')).account.handle,'bob_qa');
  const action=(actor,handle,action)=>actor.request('/social/people/'+handle+'/action','POST',{action});
  const lookup=(actor,handle)=>actor.request('/social/people/'+handle);
  const p=await a.request('/social/posts','POST',{body:'Movie club pick for friends'},201);
  assert.equal((await lookup(b,'alice_qa')).posts.length,0);
  await action(b,'alice_qa','follow');
  assert.equal((await lookup(b,'alice_qa')).relation.friend,'none');
  await action(b,'alice_qa','friendRequest');
  assert.equal((await a.request('/social/contacts')).contacts[0].relation.friend,'received');
  assert.equal((await action(b,'alice_qa','acceptFriend')).changed,false,'requester cannot accept own request');
  await action(a,'bob_qa','acceptFriend');
  const friend=await lookup(b,'alice_qa');
  assert.equal(friend.posts[0].id,p.id);
  assert.equal(friend.watchlist,null,'friendship does not grant access');
  await action(a,'bob_qa','shareWatchlist');
  assert.deepEqual((await lookup(b,'alice_qa')).watchlist,[1,2]);
  await action(a,'bob_qa','unshareWatchlist');
  assert.equal((await lookup(b,'alice_qa')).watchlist,null);
  await b.request('/social/posts/'+p.id,'DELETE',undefined,404);
  const oldAccount=a.cookie;
  await a.request('/accounts/logout','POST',{});
  c.cookie=oldAccount;
  await c.request('/social/contacts','GET',undefined,401);
  await c.request('/accounts/login','POST',{handle:'alice_qa',password:'wrong fixture password'},401);
  console.log('PASS signup preserves guest data; session rotation, friendship consent, post audience, watchlist access and revocation work');
  await stop();await start();
  const login=await a.request('/accounts/login','POST',{handle:'alice_qa',password:'fixture only alpha phrase'});
  assert.equal(login.account.userId,author.userId);
  const state=await a.request('/state');
  assert.deepEqual(state.watchlist,[1,2]);
  assert.equal(state.sessionType,'account');
  assert.equal((await lookup(b,'alice_qa')).posts[0].id,p.id);
  assert.equal((await lookup(b,'alice_qa')).watchlist,null);
  console.log('PASS durable account sign-in, posts and privacy survive API restart');
} finally{
  await stop();
  await unlink(join(data,'movie-time.sqlite')).catch(()=>{});
  await rmdir(data).catch(()=>{});
}