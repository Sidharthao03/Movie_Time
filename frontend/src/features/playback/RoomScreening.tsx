import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { licensedFilms, officialWatchUrl } from './licensedFilms';
import { LicensedFilmCredits } from './LicensedFilmCredits';
import { nativeScreeningPlayer } from './nativeScreeningPlayer';
import RoomReactions from './RoomReactions';
import { chooseLatest, correctionFor, projectPlayback, type PlaybackState } from '../../../../shared/watchTimeline';
import './roomScreening.css';

type Player = {
  getCurrentTime: () => number; getDuration: () => number; getPlayerState: () => number;
  playVideo: () => void; pauseVideo: () => void; seekTo: (seconds:number,allowSeekAhead:boolean)=>void;
  destroy: () => void;
};
type PlayerApi = { Player: new (frame:HTMLIFrameElement, options:{events:{
  onReady:(event:{target:Player})=>void; onError:()=>void; onAutoplayBlocked:()=>void;
}})=>Player };
type PlayerWindow = Window & { YT?:PlayerApi; onYouTubeIframeAPIReady?:()=>void };
type RoomReply={ok:boolean;error?:string;snapshot?:PlaybackState|null;serverNowMs?:number};
let playerLoad:Promise<PlayerApi> | undefined;
function youtube() {
  const w=window as PlayerWindow;
  if(w.YT?.Player)return Promise.resolve(w.YT);
  if(!playerLoad){
    playerLoad=new Promise<PlayerApi>((resolve,reject)=>{
      const old=w.onYouTubeIframeAPIReady;
      const script=document.createElement('script');
      const timeout=window.setTimeout(()=>{script.remove(); w.onYouTubeIframeAPIReady=old; reject(Error('Player API timed out'));},8500);
      w.onYouTubeIframeAPIReady=()=>{
        window.clearTimeout(timeout);
        w.onYouTubeIframeAPIReady=old;
        if(w.YT?.Player) resolve(w.YT);
        else reject(Error('Player unavailable'));
        old?.();
      };
      script.src='https://www.youtube.com/iframe_api';
      script.onerror=()=>{window.clearTimeout(timeout);script.remove();w.onYouTubeIframeAPIReady=old;reject(Error('Player unavailable'));};
      document.head.appendChild(script);
    }).catch(error=>{playerLoad=undefined;throw error;});
  }
  return playerLoad;
}

export default function RoomScreening({roomId,host}:{roomId:string;host:boolean}) {
  const [snapshot,setSnapshot]=useState<PlaybackState|null>(null);
  const [online,setOnline]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [seconds,setSeconds]=useState('');
  const [retry,setRetry]=useState(0);
  const [playBlocked,setPlayBlocked]=useState(false);
  const playBlockedRef=useRef(false);
  function updateBlocked(blocked:boolean){playBlockedRef.current=blocked;setPlayBlocked(blocked);}
  const active=useRef<PlaybackState|null>(null);
  const clockOffset=useRef(0);
  const socket=useRef<Socket|null>(null);
  const mount=useRef<HTMLDivElement|null>(null);
  const player=useRef<Player|null>(null);
  const film=licensedFilms.find(value=>value.id===snapshot?.filmId);

  useEffect(()=>{
    const origin=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
    const client=io(origin||undefined,{withCredentials:true});
    socket.current=client;
    function sync(reply:RoomReply){
      if(!reply.ok){setError(reply.error||'The screening is unavailable.');return;}
      if(reply.serverNowMs!==undefined) clockOffset.current=reply.serverNowMs-Date.now();
      if(reply.snapshot){
        active.current=chooseLatest(active.current,reply.snapshot);
        setSnapshot(active.current);
      }else if(reply.snapshot===null){active.current=null;setSnapshot(null);}
    }
    client.on('connect',()=>{
      client.timeout(5000).emit('screening:join',{roomId},(err:Error|null,reply?:RoomReply)=>{
        setOnline(!err&&!!reply?.ok);
        if(reply) sync(reply);
        else setError('Could not connect to the screening.');
      });
    });
    client.on('screening:update',(event:{roomId:string;snapshot:PlaybackState;serverNowMs:number})=>{
      if(event.roomId===roomId)sync({ok:true,...event});
    });
    client.on('disconnect',()=>setOnline(false));
    return ()=>{client.removeAllListeners();client.disconnect();socket.current=null;active.current=null;};
  },[roomId]);

  useEffect(()=>{
    const parent=mount.current;
    if(!loaded||!film||!parent)return;
    let cancelled=false;
    // The licensed direct copy is used when available; remaining films use the creator's embed.
    setError('');
    updateBlocked(false);
    const align=()=>{
      const current=active.current;
      const p=player.current;
      if(!p||!current||current.filmId!==film.id)return;
      try{
        const mode=p.getPlayerState();
        if(mode===3)return;
        const duration=p.getDuration();
        if(mode===0&&duration>0&&projectPlayback(current,Date.now()+clockOffset.current)>=duration-0.5)return;
        const correction=correctionFor({filmId:film.id,playing:mode===1,seconds:p.getCurrentTime()},current,Date.now()+clockOffset.current,duration||undefined);
        if(correction.type==='seek')p.seekTo(correction.seconds,true);
        if(correction.type==='seek'||correction.type==='play-state'){
          if(correction.playing&&!playBlockedRef.current)p.playVideo();
          if(!correction.playing)p.pauseVideo();
        }
      }catch{/* Player not ready yet. */}
    };
    let interval:number|undefined;
    if(film.direct){
      const {video,player:direct}=nativeScreeningPlayer(film,()=>{if(!cancelled)updateBlocked(true);},
        ()=>{if(!cancelled)setError('Direct playback is unavailable. Try again or use the official YouTube video outside the room.');});
      player.current=direct;
      parent.replaceChildren(video);
      video.addEventListener('loadedmetadata',align);
      interval=window.setInterval(align,500);
      return ()=>{
        cancelled=true;
        window.clearInterval(interval);
        video.removeEventListener('loadedmetadata',align);
        direct.destroy();
        player.current=null;
      };
    }
    const iframe=document.createElement('iframe');
    const query=new URLSearchParams({enablejsapi:'1',origin:window.location.origin,controls:'0',playsinline:'1'});
    iframe.src='https://www.youtube-nocookie.com/embed/'+film.youtubeId+'?'+query;
    iframe.title=film.title+' synchronized official player';
    iframe.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
    iframe.referrerPolicy='strict-origin-when-cross-origin';
    iframe.allowFullscreen=true;
    parent.replaceChildren(iframe);
    const launch=youtube().then(api=>{
      if(cancelled)return;
      new api.Player(iframe,{events:{
        onReady:event=>{
          if(cancelled){event.target.destroy();return;}
          player.current=event.target;
          align();
          interval=window.setInterval(align,900);
        },
        onError:()=>{if(!cancelled)setError('The official embed is unavailable. You can still open the film on YouTube.');},
        onAutoplayBlocked:()=>{if(!cancelled)updateBlocked(true);},
      }});
    }).catch(()=>{if(!cancelled)setError('Could not load the synchronized player. Try again or open the official video.');});
    void launch;
    return ()=>{
      cancelled=true;
      if(interval!==undefined)window.clearInterval(interval);
      player.current?.destroy();
      player.current=null;
      parent.replaceChildren();
    };
  },[loaded,film?.id,retry]);

  function control(action:'select'|'play'|'pause'|'seek',detail:{filmId?:string;seconds?:number}={}) {
    if(!online||!host)return;
    setError('');
    socket.current?.timeout(5000).emit('screening:control',{roomId,action,...detail},(err:Error|null,reply?:RoomReply)=>{
      if(err||!reply?.ok)setError(reply?.error||'Could not update the screening.');
    });
    if(action==='play'&&player.current){updateBlocked(false);player.current.playVideo();}
  }
  return <section className="room-screening" aria-label="Open Cinema screening">
    <h3>Watch together</h3>
    <p>{film?'Screening: '+film.title:'Choose an authorized Open Cinema film for this room.'}</p>
    {host&&<div className="room-screening-controls">
      <label>Film <select value={film?.id??''} disabled={!online} onChange={event=>{if(event.target.value)control('select',{filmId:event.target.value});}}>
        <option value="">Choose a film</option>
        {licensedFilms.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      {film&&<>
        <button type="button" onClick={()=>control(snapshot?.playing?'pause':'play')} disabled={!online}>{snapshot?.playing?'Pause for room':'Play for room'}</button>
        <form onSubmit={event=>{event.preventDefault();control('seek',{seconds:Number(seconds)});}}>
          <label>Jump to seconds <input type="number" min="0" max="21600" value={seconds} onChange={event=>setSeconds(event.target.value)} required /></label>
          <button type="submit" disabled={!online}>Jump</button>
        </form>
      </>}
    </div>}
    {film&&<>
      {!loaded&&<button type="button" onClick={()=>setLoaded(true)}>Enable synchronized player</button>}
      {loaded&&<div className="room-screening-frame" ref={mount}/>}
      {playBlocked&&<button type="button" onClick={()=>{
        if(active.current&&player.current){
          player.current.seekTo(projectPlayback(active.current,Date.now()+clockOffset.current),true);
          if(active.current.playing)player.current.playVideo();
          updateBlocked(false);
        }
      }}>Join playback</button>}
      {error&&loaded&&<button type="button" onClick={()=>setRetry(value=>value+1)}>Retry player</button>}
      <p><a href={officialWatchUrl(film)} target="_blank" rel="noreferrer">Open official YouTube video</a> <LicensedFilmCredits film={film}/></p>
    </>}
    {error&&<p role="status">{error}</p>}
    <RoomReactions roomId={roomId}/>
  </section>;
}