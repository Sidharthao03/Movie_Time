import {randomUUID} from 'node:crypto';
import type {Server} from 'socket.io';
import {z} from 'zod';
import {isRoomReaction,type RoomReaction} from '../../shared/roomReactions';

export const reactionChannel=(roomId:string)=>'reaction-room:'+roomId;
type Reply={ok:boolean;error?:string};
type Ack=(reply:Reply)=>void;
const room=z.object({roomId:z.string().min(1).max(120)}).strict();
const reaction=room.extend({reaction:z.string().max(12)});
const noAccess={ok:false,error:'Join this room to react.'};
const emitAck=(ack:unknown,message:Reply)=>{if(typeof ack==='function')(ack as Ack)(message);};

export function installRoomReactions(io:Server,isMember:(roomId:string,userId:string)=>boolean,displayName:(id:string)=>string|undefined){
  const perUser=new Map<string,number[]>();
  const purge=setInterval(()=>{
    const now=Date.now();
    for(const [id,times] of perUser)if(!times.length||now-times[times.length-1]>5000)perUser.delete(id);
  },30_000);
  purge.unref();

  io.on('connection',socket=>{
    const userId=socket.data.userId as unknown;
    if(typeof userId!=='string')return;
    let joined='';
    const channel=reactionChannel;
    function unsubscribe(){
      if(joined){void socket.leave(channel(joined));joined='';}
    }
    socket.on('reactions:join',(body:unknown,ack:unknown)=>{
      const parsed=room.safeParse(body);
      if(!parsed.success||!isMember(parsed.data.roomId,userId))return emitAck(ack,noAccess);
      unsubscribe();
      joined=parsed.data.roomId;
      void socket.join(channel(joined));
      return emitAck(ack,{ok:true});
    });
    socket.on('reactions:send',(body:unknown,ack:unknown)=>{
      const parsed=reaction.safeParse(body);
      if(!parsed.success||parsed.data.roomId!==joined||!isMember(joined,userId))return emitAck(ack,noAccess);
      const value=parsed.data.reaction;
      if(!isRoomReaction(value))return emitAck(ack,{ok:false,error:'Choose a reaction from this room.'});
      const now=Date.now();
      const recent=(perUser.get(userId)??[]).filter(time=>now-time<5000);
      if(recent.length>=4)return emitAck(ack,{ok:false,error:'Wait a moment before reacting again.'});
      perUser.set(userId,[...recent,now]);
      const event:RoomReaction={id:randomUUID(),roomId:joined,name:displayName(userId)||'Movie Time member',reaction:value};
      const group=io.sockets.adapter.rooms.get(channel(joined));
      for(const id of group??[]){
        const target=io.sockets.sockets.get(id);
        const viewer=target?.data.userId;
        if(target&&typeof viewer==='string'&&isMember(joined,viewer))target.emit('reactions:new',event);
      }
      return emitAck(ack,{ok:true});
    });
    socket.on('reactions:leave',unsubscribe);
  });
}