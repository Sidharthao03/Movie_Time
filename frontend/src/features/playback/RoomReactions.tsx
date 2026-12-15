import {useEffect,useRef,useState} from 'react';
import {io,type Socket} from 'socket.io-client';
import {isRoomReaction,roomReactions,type ReactionName,type RoomReaction} from '../../../../shared/roomReactions';

type Reply={ok:boolean;error?:string};
type Recent=RoomReaction&{expires:number};
export default function RoomReactions({roomId}:{roomId:string}){
  const socket=useRef<Socket|undefined>(undefined);
  const [connected,setConnected]=useState(false);
  const [recent,setRecent]=useState<Recent[]>([]);
  const [problem,setProblem]=useState('');
  useEffect(()=>{
    const base=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
    const client=io(base||undefined,{withCredentials:true});
    socket.current=client;
    client.on('connect',()=>{
      client.timeout(4000).emit('reactions:join',{roomId},(error:Error|null,result?:Reply)=>{
        setConnected(!error&&!!result?.ok);
      });
    });
    client.on('disconnect',()=>setConnected(false));
    client.on('reactions:new',(event:RoomReaction)=>{
      if(event.roomId!==roomId||!isRoomReaction(event.reaction))return;
      setRecent(last=>[...last,{...event,expires:Date.now()+6500}].slice(-5));
    });
    const timeout=window.setInterval(()=>setRecent(last=>{
      if(last.length&&last[0].expires<Date.now())return last.filter(item=>item.expires>Date.now());
      return last;
    }),700);
    return()=>{window.clearInterval(timeout);client.removeAllListeners();client.disconnect();socket.current=undefined;};
  },[roomId]);
  function send(reaction:ReactionName){
    if(!socket.current?.connected)return;
    socket.current.timeout(3500).emit('reactions:send',{roomId,reaction},(error:Error|null,result?:Reply)=>{
      setProblem(error||!result?.ok?result?.error||'The reaction did not send.':'');
    });
  }
  return <section className="room-reactions" aria-label="Live emoji reactions">
    <h4>Live reactions</h4>
    <div className="room-reaction-buttons">
      {(Object.keys(roomReactions) as ReactionName[]).map(key=><button key={key} type="button" aria-label={'React: '+roomReactions[key].label}
        title={roomReactions[key].label} disabled={!connected} onClick={()=>send(key)}>{roomReactions[key].symbol}</button>)}
    </div>
    <ul className="room-reaction-stream" role="log" aria-label="Recent reactions" aria-live="polite">
      {recent.map(event=><li key={event.id}><span aria-hidden="true">{roomReactions[event.reaction].symbol}</span> <b>{event.name}</b> <small>{roomReactions[event.reaction].label}</small></li>)}
    </ul>
    {problem&&<p role="status">{problem}</p>}
  </section>;
}