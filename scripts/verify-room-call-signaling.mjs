import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
const entry=['../backend/realtime/roomCallSignaling.ts','../backend/src/realtime/roomCallSignaling.ts','../server/realtime/roomCallSignaling.ts'].find(path=>existsSync(new URL(path,import.meta.url)));
assert(entry);
const { installRoomCallSignaling }=await import(entry);
const http=createServer();
const transport=new Server(http);
const sockets=[];
transport.use((socket,next)=>{
  socket.data.userId=socket.handshake.auth.fixtureUser;
  next();
});
installRoomCallSignaling(transport,(room,who)=>room==='open-night'&&['sam','ari','toni'].includes(who));
try {
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  const connect=async fixtureUser=>{
    const s=io('http://127.0.0.1:'+http.address().port,{auth:{fixtureUser},transports:['websocket'],forceNew:true});
    sockets.push(s);
    await once(s,'connect',{signal:AbortSignal.timeout(5000)});
    return s;
  };
  const [a,b,c]=await Promise.all(['ari','sam','toni'].map(connect));
  const ack=(socket,event,data)=>socket.timeout(5000).emitWithAck(event,data);
  for (const s of sockets) assert.deepEqual(await ack(s,'rtc:ready',{roomId:'open-night'}),{ok:true});
  let unrelatedSignals=0;
  c.on('rtc:signal',()=>unrelatedSignals++);
  const incoming=once(b,'rtc:incoming',{signal:AbortSignal.timeout(5000)});
  const dial=await ack(a,'rtc:invite',{roomId:'open-night',to:'sam'});
  assert.equal(dial.ok,true);
  assert.equal((await incoming)[0].from,'ari');
  const payload={callId:dial.callId,signal:{kind:'offer',sdp:'fixture only'}};
  assert.equal((await ack(a,'rtc:signal',payload)).ok,false,'no negotiation before recipient accepts');
  const accepted=once(a,'rtc:accepted',{signal:AbortSignal.timeout(5000)});
  assert.equal((await ack(b,'rtc:accept',{callId:dial.callId})).ok,true);
  assert.equal((await accepted)[0].callId,dial.callId);
  const offer=once(b,'rtc:signal',{signal:AbortSignal.timeout(5000)});
  assert.equal((await ack(a,'rtc:signal',payload)).ok,true);
  assert.deepEqual((await offer)[0],payload);
  const done=once(b,'rtc:ended',{signal:AbortSignal.timeout(5000)});
  a.disconnect();
  assert.equal((await done)[0].reason,'disconnected');
  assert.equal(unrelatedSignals,0);
  console.log('PASS call signaling: opt-in invite, accepted relay to the intended participant, and disconnect cleanup');
} finally {
  for(const socket of sockets) socket.disconnect();
  await transport.close();
}