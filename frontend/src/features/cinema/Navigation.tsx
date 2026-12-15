'use client';

import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Bookmark, ChevronDown, Menu, Plus, Search, Sparkles, UserRound, X } from 'lucide-react';
import { movies, type Movie } from './films';
import { CinemaDialog } from './Dialog';
import { useCinemaMotion, springs } from './motion';

const pages = [
  ['Home', '/'], ['Explore', '/explore'], ['Communities','/communities'],
  ['Rooms', '/rooms'], ['Leaderboards','/leaderboards'], ['Watch Together','/watch-together'],
] as const;

type NavigationProps = {
  signedIn:boolean;
  initials: string;
  name: string;
  onCreate: () => void;
  onSelect: (movie: Movie) => void;
};

function SearchFilms({onClose, onSelect}: Pick<NavigationProps,'onSelect'> & {onClose:()=>void}) {
  const [query,setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = movies.filter(m=>[m.title,m.genre,String(m.year)].some(value=>value.toLowerCase().includes(q)));
  return <CinemaDialog title="Search movies" onClose={onClose}>
    <section className="film-search">
      <form onSubmit={e=>{e.preventDefault();if(matches[0]) onSelect(matches[0]);}}>
        <Search size={22}/>
        <input type="search" aria-label="Search movies" value={query} onChange={e=>setQuery(e.target.value)}
          placeholder="Search by title, genre or year" />
        <button type="button" className="cinema-icon" onClick={onClose} aria-label="Close search"><X/></button>
      </form>
      <h2 aria-live="polite">{q ? matches.length+' results' : 'Browse movies'}</h2>
      <div className="film-results">
        {matches.map(movie=><button key={movie.id} onClick={()=>onSelect(movie)}>
          <img src={movie.image} loading="lazy" alt=""/>
          <span><strong>{movie.title}</strong><small>{movie.year} · {movie.genre} · {movie.runtime}</small></span>
          <ArrowUpRight size={17}/>
        </button>)}
        {!matches.length && <p>No matches. Try a genre like Comedy or another title.</p>}
      </div>
      <Link to={q?"/explore?q="+encodeURIComponent(query):"/explore"} onClick={onClose}>{q?"Search online for “"+query+"”":"Browse all films"} <ArrowUpRight size={16}/></Link>
    </section>
  </CinemaDialog>;
}

export function Navigation({signedIn,initials,name,onCreate,onSelect}:NavigationProps){
  const { pathname } = useLocation();
  const [popup,setPopup] = useState<'menu'|'profile'|'search'|null>(null);
  const [scrolled,setScrolled] = useState(false);
  const header=useRef<HTMLElement>(null);
  const {enter,shown,exit,transition,animated}=useCinemaMotion();
  const close=()=>setPopup(null);
  const create=()=>{close();onCreate();};
  const menu=popup==='menu', profile=popup==='profile';

  useEffect(()=>{
    close();
    const update=()=>setScrolled(window.scrollY>20);
    update();
    window.addEventListener('scroll',update,{passive:true});
    return ()=>window.removeEventListener('scroll',update);
  },[pathname]);
  useEffect(()=>{
    function onKey(e:KeyboardEvent) {
      if(document.querySelector('dialog[open]'))return;
      if(e.key==='Escape' && popup) {
        header.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
        close();
      }
      if((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==='k') {
        e.preventDefault();setPopup('search');
      }
    }
    function dismiss(e:Event){
      if(e.target instanceof Element && e.target.closest('dialog'))return;
      if(popup!=='search' && !header.current?.contains(e.target as Node)) close();
    }
    document.addEventListener('keydown',onKey);
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('focusin',dismiss);
    return ()=>{
      document.removeEventListener('keydown',onKey);
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('focusin',dismiss);
    };
  },[popup]);

  const links=pages.map(([label,path])=><NavLink to={path} key={path} end={path==='/'} onClick={close}>
    {({isActive})=><>{label}{isActive&&<motion.span aria-hidden className="active-line"
      layoutId={animated?'navigation-line':undefined} transition={springs.snappy}/>}</>}
  </NavLink>);
  return <>
    <header ref={header} className={'cinema-nav'+(pathname==='/'&&!scrolled&&!menu?' transparent':'')}>
      <div className="nav-inner">
        <button className="cinema-icon mobile-toggle" aria-label={menu?'Close navigation':'Open navigation'}
          aria-controls="mobile-links" aria-expanded={menu} onClick={()=>setPopup(menu?null:'menu')}>
          {menu?<X/>:<Menu/>}
        </button>
        <Link className="cinema-logo" to="/" onClick={close} aria-label="Movie Time home">
          <img src="/mark.svg" alt=""/><span>Movie<b>Time</b></span>
        </Link>
        <nav className="cinema-links" aria-label="Main">{links}</nav>
        <div className="nav-tools">
          <button className="cinema-icon" title="Search (Ctrl / ⌘ K)" aria-label="Search movies" onClick={()=>setPopup('search')}><Search size={22}/></button>
          <NavLink className="pal-link" aria-label="MoviePal" to="/moviepal" onClick={close}><Sparkles size={17}/><span>MoviePal</span></NavLink>
          <button className="nav-create" onClick={create}><Plus size={17}/>Create room</button>
          <button className="profile-toggle" aria-label="Profile menu" aria-controls="profile-links"
            aria-expanded={profile} onClick={()=>setPopup(profile?null:'profile')}>
            <span>{initials}</span><ChevronDown size={15}/>
          </button>
        </div>
        <AnimatePresence>
          {(profile || menu) && <motion.nav key={popup} aria-label={menu?'Mobile navigation':'Account'}
            id={menu?'mobile-links':'profile-links'} className={'cinema-popover '+(menu?'mobile-links':'profile-links')}
            initial={enter} animate={shown} exit={exit} transition={transition('fast')}>
            {menu ? <>{links}<Link to="/moviepal"><Sparkles size={17}/>MoviePal</Link></> :
              <div className="menu-person"><strong>{name}</strong><small>{signedIn?'Signed in':'Guest account'}</small></div>}
            <Link to="/profile" onClick={close}><UserRound size={17}/>Profile</Link>
            <Link to="/social" onClick={close}><UserRound size={17}/>Friends &amp; account</Link>
            <Link to="/profile?tab=Watchlist" onClick={close}><Bookmark size={17}/>Watchlist</Link>
            <button onClick={create}><Plus size={17}/>Create room</button>
          </motion.nav>}
        </AnimatePresence>
      </div>
    </header>
    <AnimatePresence mode="wait">
      {popup==='search'&&<SearchFilms key="search" onClose={close} onSelect={movie=>{close();onSelect(movie);}}/>}
    </AnimatePresence>
  </>;
}
