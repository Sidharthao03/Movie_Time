import type {LicensedFilm} from './licensedFilms';

export function nativeScreeningPlayer(film:LicensedFilm,blocked:()=>void,failed:()=>void){
  if(!film.direct)throw new Error('No native source for this film');
  const video=document.createElement('video');
  video.src=film.direct.url;
  video.playsInline=true;
  video.preload='metadata';
  video.setAttribute('aria-label',film.title+' synchronized direct player');
  let closed=false;
  let playInFlight=false;
  video.addEventListener('error',failed);
  const player={
    getCurrentTime:()=>video.currentTime,
    getDuration:()=>video.duration,
    getPlayerState:()=>video.ended?0:video.seeking||video.readyState===0?3:video.paused?2:video.readyState<2?3:1,
    playVideo:()=>{
      if(playInFlight||closed)return;
      playInFlight=true;
      void video.play().catch((error:Error)=>{
        if(closed||error.name==='AbortError')return;
        if(error.name==='NotAllowedError')blocked();
        else failed();
      }).finally(()=>{playInFlight=false;});
    },
    pauseVideo:()=>video.pause(),
    seekTo:(seconds:number)=>{ if(video.readyState>=1&&Number.isFinite(seconds))video.currentTime=seconds; },
    destroy:()=>{
      closed=true;video.removeEventListener('error',failed);video.pause();video.removeAttribute('src');video.load();video.remove();
    },
  };
  return {video,player};
}