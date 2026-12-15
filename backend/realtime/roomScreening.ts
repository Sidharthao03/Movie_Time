import type { Server } from 'socket.io';
import { z } from 'zod';
import { licensedFilms } from '../../shared/licensedFilms';
import { projectPlayback, type PlaybackState } from '../../shared/watchTimeline';

const room = z.object({roomId:z.string().min(1).max(120)}).strict();
const control = z.object({
  roomId:z.string().min(1).max(120),
  action:z.enum(['select','play','pause','seek']),
  filmId:z.string().max(80).optional(),
  seconds:z.number().finite().min(0).max(21600).optional(),
}).strict();
const titleIds = new Set(licensedFilms.map(film=>film.id));
const absent = {ok:false,error:'This screening is not available.'};
type Ack = (reply:{ok:boolean;error?:string;snapshot?:PlaybackState | null;serverNowMs?:number})=>void;

export function installRoomScreenings(
  io:Server,
  isMember:(roomId:string,userId:string)=>boolean,
  isHost:(roomId:string,userId:string)=>boolean,
) {
  const screenings=new Map<string,PlaybackState>();
  const rooms=new Map<string,Set<string>>();
  let revision=0;
  function get(roomId:string, now:number) {
    const row=screenings.get(roomId);
    if (row && now-row.serverTimeMs>8*60*60*1000){screenings.delete(roomId);return null;}
    return row??null;
  }
  io.on('connection',socket=>{
    const userId=socket.data.userId;
    if(typeof userId!=='string'||!userId)return;
    let watching='';
    function unsubscribe(){
      if(!watching)return;
      const ids=rooms.get(watching);
      ids?.delete(socket.id);
      if(!ids?.size) rooms.delete(watching);
      watching='';
    }
    socket.on('screening:join',(payload:unknown,ack?:Ack)=>{
      const result=room.safeParse(payload);
      if(!result.success||!isMember(result.data.roomId,userId))return ack?.(absent);
      unsubscribe();
      watching=result.data.roomId;
      const ids=rooms.get(watching)??new Set<string>();
      ids.add(socket.id);
      rooms.set(watching,ids);
      const now=Date.now();
      return ack?.({ok:true,snapshot:get(watching,now),serverNowMs:now});
    });
    socket.on('screening:control',(payload:unknown,ack?:Ack)=>{
      const result=control.safeParse(payload);
      if(!result.success)return ack?.(absent);
      const {roomId,action,filmId,seconds}=result.data;
      if(watching!==roomId||!isMember(roomId,userId)||!isHost(roomId,userId))return ack?.(absent);
      const now=Date.now();
      const current=get(roomId,now);
      let state:PlaybackState;
      if(action==='select'){
        if(!filmId||!titleIds.has(filmId))return ack?.({ok:false,error:'Choose a film from Open Cinema.'});
        state={filmId,seconds:0,playing:false,serverTimeMs:now,revision:++revision};
      } else {
        if(!current||action==='seek'&&seconds===undefined)return ack?.(absent);
        state={
          filmId:current.filmId,seconds:action==='seek'?(seconds??0):projectPlayback(current,now),
          playing:action==='play'||(action==='seek'&&current.playing),serverTimeMs:now,revision:++revision,
        };
      }
      screenings.set(roomId,state);
      ack?.({ok:true,snapshot:state,serverNowMs:now});
      for(const id of rooms.get(roomId)??[]){
        const user=io.sockets.sockets.get(id);
        if(user&&typeof user.data.userId==='string'&&isMember(roomId,user.data.userId)){
          user.emit('screening:update',{roomId,snapshot:state,serverNowMs:now});
        }
      }
    });
    socket.on('screening:leave',unsubscribe);
    socket.on('disconnect',unsubscribe);
  });
}