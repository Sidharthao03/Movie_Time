import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Play, Tv, X } from 'lucide-react';
import { CinemaDialog } from './Dialog';
import { licensedFilms } from '../playback/licensedFilms';
import './watch.css';

type Film = {title:string;year:number|string};
type Listing = Film & {poster:string;page:string;offers:{url:string;ads:boolean;name:string}[]};
const regions={IN:'India',US:'United States',GB:'United Kingdom',CA:'Canada',AU:'Australia'};
const genres:Record<string,string>={Action:'act',Animation:'ani',Comedy:'cmy',Drama:'drm',Family:'fml',Fantasy:'fnt',Horror:'hrr',Romance:'rma','Sci-Fi':'scf',Thriller:'trl',Documentary:'doc'};
const normalize=(text:string)=>text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu,'');
function useCountry(){
  const [region,set]=useState(()=>{const code=localStorage.getItem('mt-country');return code&&Object.prototype.hasOwnProperty.call(regions,code)?code:'IN'});
  const picker=<select aria-label="Streaming country" value={region} onChange={e=>{set(e.target.value);localStorage.setItem('mt-country',e.target.value)}}>
    {Object.entries(regions).map(([value,name])=><option key={value} value={value}>{name}</option>)}</select>;
  return {region,picker};
}
function useListings(q:string,region:string,genre='act',enabled=true){
  const [retry,refresh]=useState(0);
  const params=new URLSearchParams({q:q.trim().slice(0,140),region,genre}).toString();
  const [result,set]=useState<{key:string;rows:Listing[];error?:boolean}>();
  useEffect(()=>{
    if(!enabled)return;
    const abort=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch((import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'')+'/api/catalog/listings?'+params,{signal:abort.signal,credentials:'include'});
        if(!response.ok)throw Error();
        const {films}=await response.json();
        if(!abort.signal.aborted)set({key:params,rows:films});
      }catch{if(!abort.signal.aborted)set({key:params,rows:[],error:true})}
    },q?420:0);
    return ()=>{clearTimeout(timer);abort.abort()};
  },[params,retry,enabled]);
  const data=enabled&&result?.key===params?result:undefined;
  return {rows:data?.rows||[],status:!enabled?null:!data?<p role="status">Checking free streaming options…</p>:data.error?<p role="status">Couldn’t check providers. <button onClick={()=>{set(undefined);refresh(n=>n+1)}}>Try again</button></p>:null};
}
function Provider({offer}:{offer:Listing['offers'][number]}){
  return <a href={offer.url} className="stream-link" target="_blank" rel="noopener noreferrer"><Play size={16} fill="currentColor"/><span>Watch on {offer.name}<small>{offer.ads?'Free with ads':'Free'}</small></span><ArrowUpRight size={17}/></a>
}
function WatchPanel({movie,close,onBrowse}:{movie:Film;close:()=>void;onBrowse?:()=>void}){
  const {region,picker}=useCountry();
  const direct=licensedFilms.find(f=>f.year===Number(movie.year)&&normalize(f.title)===normalize(movie.title));
  const {rows,status}=useListings(movie.title,region,'act',!direct);
  const matches=rows.filter(f=>Number(f.year)===Number(movie.year)&&normalize(f.title)===normalize(movie.title));
  const film=matches.length===1?matches[0]:undefined;
  const search='https://www.justwatch.com/'+region.toLowerCase()+'/search?q='+encodeURIComponent(movie.title+' '+movie.year);
  return <CinemaDialog title={'Watch '+movie.title} onClose={close}>
    <div className="watch-panel">
      <header><span><Tv size={17}/>Where to watch</span><button className="cinema-icon" aria-label="Close watch options" onClick={close}><X/></button></header>
      <h2>{movie.title} <small>{movie.year}</small></h2>
      {direct?<a className="stream-link" href={'/watch-online?film='+direct.id}><Play size={18}/>Play free in Movie Time</a>:<>
        <label>Streaming in {picker}</label>
        {status|| (film?.offers.length?film.offers.map(offer=><Provider key={offer.name} offer={offer}/>):<p>{film?'No free stream listed for this film in this region.':'We couldn’t verify a free stream for this exact title and year.'}</p>)}
        <a className="watch-source" href={film?.page||search} target="_blank" rel="noreferrer">Check all options on JustWatch <ArrowUpRight size={16}/></a>
        <small>Listings from JustWatch. Provider availability can change and sign-in may be required.</small>
      </>}
      <footer><Link to="/explore?free=1" onClick={()=>{close();onBrowse?.()}}>Browse free films</Link><a href="/watch-online">Open Cinema</a></footer>
    </div>
  </CinemaDialog>
}
export function WatchButton({movie,onBrowse}:{movie:Film;onBrowse?:()=>void}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="button primary stream-watch" onClick={()=>setOpen(true)}><Play size={17} fill="currentColor"/>Watch</button>
    {open&&createPortal(<WatchPanel movie={movie} onBrowse={onBrowse} close={()=>setOpen(false)}/>,document.body)}</>
}
export function FreeFilms({search='',home=false}:{search?:string;home?:boolean}){
  const {region,picker}=useCountry();
  const [genre,setGenre]=useState('act');
  const [limit,setLimit]=useState(12);
  const query=search.trim();
  const {rows,status}=useListings(query,region,genre);
  const direct=licensedFilms.filter(f=>!query||normalize(f.title).includes(normalize(query)));
  return <section className="free-films" id="free-films">
    <div className="shelf-header"><h2><Tv/>{query?'Online results':'Free to Watch'}</h2>
      {home?<Link to="/explore?free=1">View all <ArrowUpRight size={16}/></Link>:<div className="free-filter">
        {!query&&<select aria-label="Free film genre" value={genre} onChange={e=>{setGenre(e.target.value);setLimit(12)}}>{Object.entries(genres).map(([name,value])=><option key={value} value={value}>{name}</option>)}</select>}{picker}</div>}
    </div>
    {!home&&direct.length>0&&<details className="open-direct" open={Boolean(query)}><summary>Play here in Open Cinema · {direct.length} films</summary>
      <div>{direct.map(f=><a key={f.id} href={'/watch-online?film='+f.id}><Play size={13} fill="currentColor"/>{f.title} ({f.year})</a>)}</div></details>}
    {status||(!rows.length?<p>No matching listings. Try another title or country.</p>:<>
      <div className="free-grid">{rows.slice(0,home?6:limit).map(f=><article key={f.page}>
        <a href={f.offers[0]?.url||f.page} target="_blank" rel="noreferrer" className="stream-art" aria-label={(f.offers.length?'Watch ':'Check options for ')+f.title}>
          <span>{f.title}</span>{f.poster&&<img alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true} src={f.poster}/>}
          <b>{f.offers.length?(f.offers[0].ads?'Free with ads':'Free'):'Check options'}</b>
        </a>
        <strong title={f.title}>{f.title}</strong><small>{f.year}</small>
        {f.offers[0]?<Provider offer={f.offers[0]}/>:<a href={f.page} target="_blank" rel="noreferrer" className="watch-source">JustWatch <ArrowUpRight size={15}/></a>}
      </article>)}</div>
      {!home&&rows.length>limit&&<button className="button secondary" onClick={()=>setLimit(n=>n+12)}>Show more films</button>}
    </>)}
    <small>JustWatch · {regions[region as keyof typeof regions]} · Opens on the provider’s website. Some services require sign-in.</small>
  </section>
}
