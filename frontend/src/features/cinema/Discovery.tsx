'use client';
import { useState, useEffect } from 'react';
import { ArrowUpRight, CalendarDays, ChevronUp, Film, Star, X } from 'lucide-react';
import { ShelfFrame } from './MovieShelf';
import { CinemaDialog } from './Dialog';
import { WatchButton } from './Watch';
import './discovery.css';

type Pick = {title:string;year:number;page:string;poster:string;score?:number;overview?:string};
type Collections = {upcoming:Pick[];famous:Pick[]};
const launch=Date.UTC(2026,11,15);
function calendarDay(){
  const now=new Date();
  return Math.floor((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-launch)/86400000);
}
export function useCalendarDay(){
  const [day,setDay]=useState(calendarDay);
  useEffect(()=>{
    let timer:number;
    function update(){
      clearTimeout(timer);
      setDay(calendarDay());
      const midnight=new Date();
      midnight.setHours(24,0,0,0);
      timer=window.setTimeout(update,midnight.getTime()-Date.now()+100);
    }
    update();
    document.addEventListener('visibilitychange',update);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',update)};
  },[]);
  return day;
}

export function rotate<T>(items:T[],offset:number){
  if(!items.length)return items;
  const start=((offset%items.length)+items.length)%items.length;
  return [...items.slice(start),...items.slice(0,start)];
}

// Mix well-known titles near the top of each source list with discoveries further down.
function daily(items:Pick[],day:number) {
  const boundary=Math.min(30,Math.ceil(items.length/2));
  const leaders=rotate(items.slice(0,boundary),day*5);
  const rest=rotate(items.slice(boundary),day*7);
  const result:Pick[]=[];
  while(leaders.length||rest.length)result.push(...leaders.splice(0,4),...rest.splice(0,2));
  return result;
}
function Collection({items,upcoming=false}:{items:Pick[];upcoming?:boolean}){
  const [expanded,setExpanded]=useState(false);
  const [active,choose]=useState<Pick>();
  const title=upcoming?'Coming Soon':'Famous Movies';
  const close=()=>choose(undefined);
  const displayed=expanded?items:items.slice(0,24);
  return <>
    <ShelfFrame title={title} icon={upcoming?<CalendarDays/>:<Star/>} count={displayed.length} expanded={expanded}
      action={<button className="collection-toggle" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?<>Show less <ChevronUp size={16}/></>:<>View all {items.length} <ArrowUpRight size={16}/></>}
      </button>}>
      {displayed.map((movie,i)=><div key={movie.page} className="shelf-item">
        <button className="poster-button discovery-poster" aria-label={'Details for '+movie.title} onClick={()=>choose(movie)}>
          <span className="poster-fallback">{movie.title}</span>
          <img src={movie.poster} loading={i<6?'eager':'lazy'} alt="" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>
          <span className="rating-chip">{upcoming?<><CalendarDays size={14}/>{movie.year}</>:<><Star size={13} fill="currentColor"/>{movie.score?.toFixed(1)}</>}</span>
          <span className="poster-overlay"><span>More Info</span></span>
        </button>
        <div className="movie-info"><button className="movie-name" title={movie.title} onClick={()=>choose(movie)}>{movie.title}</button>
          <div className="movie-meta">{upcoming?'Expected '+movie.year:movie.year+' · IMDb'}</div></div>
      </div>)}
    </ShelfFrame>
    {active&&<CinemaDialog wide title={active.title} onClose={close}>
      <div className="discovery-details">
        <button className="cinema-icon" onClick={close} aria-label="Close details"><X/></button>
        <img src={active.poster} alt="" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true}/>
        <div>
          <div className="eyebrow">{upcoming?'COMING SOON · '+active.year:active.year+' · IMDb '+active.score?.toFixed(1)}</div>
          <h2>{active.title}</h2>
          {active.overview&&<p>{active.overview}</p>}
          {upcoming&&<p>Release plans may change. Check the latest dates for India on JustWatch.</p>}
          <div className="discovery-actions">
            {!upcoming&&<WatchButton movie={active} onBrowse={close}/>}
            <a className="button light" target="_blank" rel="noreferrer" href={'https://www.youtube.com/results?search_query='+encodeURIComponent(active.title+' '+active.year+' official trailer')}><Film size={16}/>Find trailer</a>
            <a className="button secondary" target="_blank" rel="noreferrer" href={active.page}>JustWatch <ArrowUpRight size={14}/></a>
          </div>
        </div>
      </div>
    </CinemaDialog>}
  </>;
}

export function Discovery({day}:{day:number}){
  const [feed,setFeed]=useState<Collections>();
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const read=async(url:string)=>{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok)throw Error();
      return await response.json() as Collections;
    };
    const origin=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
    async function load(){
      setError(false);
      const year=new Date().getFullYear();
      const local=await read('/cinema/home.json').catch(()=>undefined);
      if(local&&!controller.signal.aborted)setFeed({...local,upcoming:local.upcoming.filter(m=>m.year>year)});
      if(controller.signal.aborted)return;
      const live=await read(origin+'/api/catalog/home').catch(()=>undefined);
      if(controller.signal.aborted)return;
      if(live)setFeed({upcoming:live.upcoming.length?live.upcoming:local?.upcoming.filter(m=>m.year>year)||[],
        famous:live.famous.length?live.famous:local?.famous||[]});
      else if(!local)setError(true);
    }
    load();
    return ()=>controller.abort();
  },[day,retry]);
  if(error)return <button className="button secondary" onClick={()=>setRetry(r=>r+1)}>Retry movie listings</button>;
  if(!feed)return <p role="status">Loading today’s films…</p>;
  return <div className="discovery">
    {!!feed.upcoming.length&&<Collection key={'soon'+day} upcoming items={daily(feed.upcoming,day)}/>}
    {!!feed.famous.length&&<Collection key={'hits'+day} items={daily(feed.famous,day)}/>}
    <small>Film listings from JustWatch India · Upcoming release years are estimates.</small>
  </div>;
}
