'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Info, Star, ThumbsUp } from 'lucide-react';
import { motion } from 'motion/react';
import type { Movie } from './films';
import { motionTokens, springs, useCinemaMotion } from './motion';

type CardProps = {
  movie: Movie;
  onSelect: (m: Movie) => void;
  voted?: boolean;
  onVote?: () => void;
};

export function MovieCard({movie,onSelect,voted,onVote}:CardProps) {
  const { animated,tap }=useCinemaMotion();
  const [broken,setBroken]=useState(false);
  return <motion.article className="movie-card" transition={springs.snappy}
    whileHover={animated?{y:-motionTokens.distance.xs}:undefined}>
    <motion.button className="poster-button" onClick={()=>onSelect(movie)}
      aria-label={'Details for '+movie.title} whileTap={tap} transition={springs.snappy}>
      <span className="poster-fallback" style={{background:'linear-gradient(155deg,'+movie.color+',#17151d)'}}>{movie.title}</span>
      {!broken&&<img src={movie.image} alt={movie.title+' poster'} loading="lazy" onError={()=>setBroken(true)}/>}
      <span className="poster-overlay"><span><Info size={16}/> More Info</span></span>
      <span className="rating-chip"><Star size={13} fill="currentColor"/>{movie.rating.toFixed(1)}</span>
    </motion.button>
    <div className="movie-info">
      <button className="movie-name" onClick={()=>onSelect(movie)} title={movie.title}>{movie.title}</button>
      <div className="movie-meta">{movie.genre}<span>·</span>{movie.year}</div>
      {onVote&&<button className={'vote-mini'+(voted?' voted':'')} aria-pressed={voted} onClick={onVote}
        aria-label={(voted?'Remove vote for ':'Vote for ')+movie.title}>
        {voted?<Check size={15}/>:<ThumbsUp size={15}/>} {voted?'Voted':'Want to watch'}
      </button>}
    </div>
  </motion.article>;
}

type ShelfProps = {
  title:string;
  icon:ReactNode;
  films: Movie[];
  votes:number[];
  onVote:(id:number)=>void;
  onSelect:(m:Movie)=>void;
  link?:string;
};

export function MovieShelf({title,icon,films,votes,onVote,onSelect,link='/explore'}:ShelfProps) {
  const {animated,enter,shown,exit,transition}=useCinemaMotion();
  return <ShelfFrame title={title} icon={icon} count={films.length} action={<Link to={link}>View all <ArrowUpRight size={16}/></Link>}>
      {films.map((movie,i)=><motion.div key={movie.id} className="shelf-item"
        initial={enter} whileInView={shown} exit={exit} viewport={{once:true,margin:'80px'}}
        transition={{...transition('normal'), delay:animated?(i%6)*motionTokens.duration.instant:0}}>
        <MovieCard movie={movie} onSelect={onSelect} voted={votes.includes(movie.id)} onVote={()=>onVote(movie.id)}/>
      </motion.div>)}
  </ShelfFrame>;
}

export function ShelfFrame({title,icon,count,action,children,expanded=false}:{
  title:string;icon:ReactNode;count:number;action:ReactNode;children:ReactNode;expanded?:boolean;
}){
  const track=useRef<HTMLDivElement>(null);
  const [bounds,setBounds]=useState({start:true,end:false});
  const {animated}=useCinemaMotion();

  useEffect(()=>{
    const list=track.current!;
    function update(){
      const start=list.scrollLeft<2;
      const end=list.scrollLeft+list.clientWidth>=list.scrollWidth-2;
      setBounds(prev=>prev.start===start&&prev.end===end?prev:{start,end});
    }
    const observer=new ResizeObserver(update);
    observer.observe(list);
    list.addEventListener('scroll',update,{passive:true});
    update();
    return ()=>{observer.disconnect();list.removeEventListener('scroll',update);};
  },[count,expanded]);

  function scrollByPage(direction:number){
    const list=track.current!;
    const [first,second]=list.children;
    if(!second)return;
    const stride=second.getBoundingClientRect().left-first.getBoundingClientRect().left;
    const steps=Math.max(1, Math.round(list.clientWidth/stride));
    list.scrollBy({left:direction*stride*steps,behavior:animated?'smooth':'instant'});
  }

  return <section className="movie-shelf" aria-label={title}>
    <div className="shelf-header">
      <h2>{icon}{title}</h2>
      {action}
      {!expanded&&!(bounds.start&&bounds.end)&&<div className="shelf-buttons">
        <button className="round-control" disabled={bounds.start} aria-label={'Previous in '+title} onClick={()=>scrollByPage(-1)}><ChevronLeft/></button>
        <button className="round-control" disabled={bounds.end} aria-label={'Next in '+title} onClick={()=>scrollByPage(1)}><ChevronRight/></button>
      </div>}
    </div>
    <div ref={track} className={expanded?"collection-grid":"shelf-track"}>
      {children}
    </div>
  </section>;
}
