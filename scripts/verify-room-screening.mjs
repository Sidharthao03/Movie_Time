import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { installRoomScreenings } from '../backend/realtime/roomScreening';
import {projectPlayback} from '../shared/watchTimeline';
const http=createServer();
const sockets=[];
const transport=new Server(http);
transport.use((socket,next)=>{socket.data.userId=socket.handshake.auth.fixtureUser;next();});
installRoomScreenings(transport,(room,who)=>room==='open-night'&&['host','guest'].includes(who),(_,who)=>who==='host');
try {
  http.listen(0,'127.0.0.1');await once(http,'listening');
  async function connect(fixtureUser){
    const socket=io('http://127.0.0.1:'+http.address().port,{auth:{fixtureUser},transports:['websocket']});
    sockets.push(socket);await once(socket,'connect',{signal:AbortSignal.timeout(5000)});return socket;
  }
  const [a,b]=await Promise.all(['host','guest'].map(connect));
  const send=(s,event,data)=>s.timeout(5000).emitWithAck(event,{roomId:'open-night',...data});
  assert.equal((await send(a,'screening:join')).ok,true);
  assert.equal((await send(a,'screening:control',{action:'select',filmId:'commercial-demo'})).ok,false);
  assert.equal((await send(a,'screening:control',{action:'select',filmId:'spring'})).snapshot.filmId,'spring');
  assert.equal((await send(a,'screening:control',{action:'seek',seconds:55})).snapshot.seconds,55);
  assert.equal((await send(a,'screening:control',{action:'play'})).snapshot.playing,true);
  const late=(await send(b,'screening:join')).snapshot;
  assert.equal(late.filmId,'spring');assert.equal(late.playing,true);
  assert(projectPlayback(late,late.serverTimeMs+1000)>=56);
  assert.equal((await send(b,'screening:control',{action:'pause'})).ok,false);
  const pushed=once(b,'screening:update',{signal:AbortSignal.timeout(5000)});
  await send(a,'screening:control',{action:'pause'});
  assert.equal((await pushed)[0].snapshot.playing,false);
  console.log('PASS official screening: room host selects, guests inherit playhead, and both get pause updates');
}finally{for(const socket of sockets)socket.disconnect();await transport.close();}