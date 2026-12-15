'use client';

import { WatchButton } from './Watch';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Info, Pause, Play, Plus, Star, X } from 'lucide-react';
import { movies, type Movie } from './films';
import { CinemaDialog } from './Dialog';
import { useCinemaMotion, motionTokens, springs } from './motion';

const featured = [
  { id: 1, art: 'dune', video: 'Way9Dexny3w', extra: 'Adventure' },
  { id: 11, art: 'interstellar', video: '2LqzF5WauAw', extra: 'Drama' },
  { id: 5, art: 'batman', video: 'mqqft2x_Aa4', extra: 'Crime' },
  { id: 4, art: 'spider', video: 'cqGjhVJWtEg', extra: 'Action' },
].map(entry=>({...entry, movie:movies.find(m=>m.id===entry.id)!, image:'/cinema/'+entry.art+'.jpg'}));

export function trailerFor(movie: Movie){
  const entry=featured.find(item=>item.id===movie.id);
  return entry ? 'https://www.youtube.com/watch?v='+entry.video :
    'https://www.youtube.com/results?search_query='+encodeURIComponent(movie.title+' '+movie.year+' official trailer');
}

export function backdropFor(movie:Movie) {
  return featured.find(item=>item.id===movie.id)?.image;
}

function FilmTitle({film}: {film: typeof featured[number]}) {
  if (film.art==='dune') return <div className="dune-wordmark" aria-hidden="true">
    <svg viewBox="0 0 417 71" fill="none" stroke="currentColor" strokeWidth="5" focusable="false">
      <path d="M2 4h28a31.5 31.5 0 0 1 0 63H2M117 2v33a32 32 0 0 0 64 0V2M236 69V36a32 32 0 0 1 64 0v33M415 4h-28a31.5 31.5 0 0 0 0 63h28"/>
      <circle cx="391" cy="35.5" r="5" stroke="none" fill="currentColor"/>
    </svg>
    <span>Part Two</span>
  </div>;
  if (film.art==='spider') return <div aria-hidden="true" className="spider-wordmark">Spider-Man<small>Across the Spider-Verse</small></div>;
  return <span aria-hidden="true" className={film.art+'-wordmark'}>{film.movie.title}</span>;
}

export function Spotlight({watchlist,onSave,onSelect,day}:{
  watchlist:number[]; onSave:(id:number)=>void; onSelect:(movie:Movie)=>void;day:number;
}){
  const [index,setIndex]=useState(()=>((day%featured.length)+featured.length)%featured.length);
  const [direction,setDirection]=useState(1);
  const reduced=useReducedMotion();
  const [paused,setPaused]=useState(Boolean(reduced));
  const [reading,setReading]=useState(false);
  const [visible,setVisible]=useState(true);
  const carousel=useRef<HTMLElement>(null);
  const [trailer,setTrailer]=useState(false);
  const start = useRef<{x:number;y:number}|null>(null);
  const {animated,transition,offset,tap}=useCinemaMotion();
  const film=featured[index];
  const {movie}=film;
  const saved=watchlist.includes(movie.id);
  const change=(step:number)=>{
    setDirection(step<0?-1:1);
    setIndex(i=>(i+step+featured.length)%featured.length);
  };
  useEffect(()=>{
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting));
    observer.observe(carousel.current!);
    return ()=>observer.disconnect();
  },[]);
  const running=!paused&&!reading&&!trailer&&visible;
  useEffect(()=>{
    if(!running)return;
    let timer:number;
    const schedule=()=>{
      window.clearTimeout(timer);
      if(document.hidden||document.querySelector('dialog[open]'))return;
      timer=window.setTimeout(()=>change(1),7000);
    };
    const dialogs=new MutationObserver(schedule);
    dialogs.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
    document.addEventListener('visibilitychange',schedule);
    schedule();
    return ()=>{window.clearTimeout(timer);dialogs.disconnect();document.removeEventListener('visibilitychange',schedule)};
  },[running,index]);
  useEffect(()=>{if(reduced)setPaused(true)},[reduced]);
  const count=(num:number)=>String(num).padStart(2,'0');

  return <section ref={carousel} className="spotlight" aria-label="Featured films" aria-roledescription="carousel"
    onFocus={e=>{if(e.target.matches(':focus-visible')&&!e.target.closest('.auto-control'))setPaused(true)}}
    onTouchCancel={()=>{start.current=null;setReading(false)}}
    onKeyDown={e=>{
      if(trailer||document.querySelector('dialog[open]'))return;
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();change(e.key==='ArrowRight'?1:-1);}
    }}
    onTouchStart={e=>{setReading(true);const t=e.touches[0];start.current=e.touches.length===1?{x:t.clientX,y:t.clientY}:null;}}
    onTouchEnd={e=>{
      const gesture=start.current;start.current=null;setReading(false);
      if(!gesture||trailer)return;
      const dx=e.changedTouches[0].clientX-gesture.x;
      if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-gesture.y)*2) change(dx<0?1:-1);
    }}>
    <div className="backdrops" aria-hidden="true">
      <AnimatePresence initial={false} custom={direction}>
        <motion.div className={'still still-'+film.art} key={film.art}
          custom={direction} variants={{
            enter:(dir:number)=>({opacity:0,x:animated?dir*100:0}),
            leave:(dir:number)=>({opacity:0,x:animated?-dir*80:0})
          }} initial="enter" animate={{opacity:1,x:0}} exit="leave" transition={transition('slow')}>
          <img src={film.image} fetchPriority="high" alt=""
            onError={e=>{const img=e.currentTarget;if(!img.dataset.fallback){img.dataset.fallback='true';img.src=movie.image;}else img.hidden=true;}}/>
        </motion.div>
      </AnimatePresence>
    </div>
    <div className="spotlight-inner">
      <div className="feature-copy">
        <div className="feature-label"><i aria-hidden="true"/>In the spotlight</div>
        <div aria-live={running?'off':'polite'} aria-atomic="true">
          <AnimatePresence mode="wait">
            <motion.div className="film-summary" key={film.id}
              initial={{opacity:0,y:offset}} animate={{opacity:1,y:0}}
              exit={{opacity:0,transition:transition('instant')}} transition={transition('slow')}>
              <h1 aria-label={movie.title}><FilmTitle film={film}/></h1>
              <div className="film-meta">
                <span className="film-stars"><Star size={17} fill="currentColor" aria-hidden="true"/>{movie.rating.toFixed(1)}</span>
                <i/>{movie.year}<i/>{movie.runtime}<i/>{movie.genre} <span className="extra-genre"> · {film.extra}</span>
              </div>
              <p>{movie.description}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="feature-actions"><WatchButton movie={movie}/>
          <motion.button whileTap={tap} transition={springs.snappy} className="watch-trailer" onClick={()=>setTrailer(true)}>
            <Play size={19} fill="currentColor" aria-hidden/>Trailer
          </motion.button>
          <motion.button whileTap={tap} transition={springs.snappy} className="more-info" onClick={()=>onSelect(movie)}>
            <Info size={20} aria-hidden/>More Info
          </motion.button>
          <motion.button className="add-watch" onClick={()=>onSave(movie.id)} aria-pressed={saved}
            title={saved?'Remove from watchlist':'Add to watchlist'} aria-label={saved?'Remove from watchlist':'Add to watchlist'}
            whileTap={tap} transition={springs.snappy}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={String(saved)}
                initial={{opacity:0,scale:animated?motionTokens.scale.press:1,rotate:animated?-45:0}}
                animate={{opacity:1,scale:1,rotate:0}} exit={{opacity:0}} transition={transition('fast')}>
                {saved?<Check size={23}/>:<Plus size={24}/>}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>
      </div>
      <div className="feature-controls">
        <div className="feature-index" aria-label="Select featured movie">
          <strong>{count(index+1)}</strong>
          {featured.map((entry,i)=><button key={entry.id} aria-label={'Feature '+entry.movie.title}
            aria-current={index===i?'true':undefined} onClick={()=>change(i-index)}>
            <span/>{index===i&&<motion.b layoutId={animated?'feature-marker':undefined} transition={springs.snappy}/>}
          </button>)}
          <span>{count(featured.length)}</span>
        </div>
        <button className="round-control" onClick={()=>change(-1)} aria-label="Previous featured film"><ChevronLeft/></button>
        <button className="round-control" onClick={()=>change(1)} aria-label="Next featured film"><ChevronRight/></button>
        <button className="round-control auto-control" onClick={()=>setPaused(value=>!value)}
          aria-label={paused?'Play slideshow':'Pause slideshow'} title={paused?'Play slideshow':'Pause slideshow'}>
          {paused?<Play fill="currentColor"/>:<Pause fill="currentColor"/>}
        </button>
      </div>
    </div>
    <AnimatePresence>
      {trailer&&<CinemaDialog key="trailer" wide title={movie.title+' trailer'} onClose={()=>setTrailer(false)}>
        <div className="trailer-box">
          <header><h2>{movie.title}</h2><button className="cinema-icon" aria-label="Close trailer" onClick={()=>setTrailer(false)}><X/></button></header>
          <iframe src={'https://www.youtube-nocookie.com/embed/'+film.video+'?autoplay=1&rel=0'}
            title={movie.title+' official trailer'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>
          <a href={trailerFor(movie)} target="_blank" rel="noreferrer">Watch on YouTube <ArrowUpRight size={16}/></a>
        </div>
      </CinemaDialog>}
    </AnimatePresence>
  </section>;
}
