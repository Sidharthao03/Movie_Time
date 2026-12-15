import {parseListings, type Listing} from './freeFilms';

type Collection = Pick<Listing, 'title'|'year'|'page'|'poster'|'score'|'overview'>[];
type Feed = {upcoming:Collection; famous:Collection};

async function directory(filters:string){
  const response=await fetch('https://www.justwatch.com/in/movies?'+filters,{
    signal:AbortSignal.timeout(8500), redirect:'error',headers:{'User-Agent':'MovieTime/1.0 (movie discovery)'}
  });
  if(!response.ok)throw Error('Movie directory unavailable');
  return parseListings(await response.text(),'IN',true);
}

export function selectFilms(rows:Listing[],year:number):Feed{
  const unique=[...new Map(rows.filter(f=>f.poster).map(f=>[f.title.toLowerCase()+'|'+f.year,f])).values()];
  const metadata=({title,year,page,poster,score,overview}:Listing)=>({title,year,page,poster,score,overview});
  const upcoming=unique.filter(f=>f.released===false&&f.year>=year).sort((a,b)=>a.year-b.year).map(metadata);
  const famous=unique.filter(f=>f.released===true&&f.year<=year&&(f.votes||0)>=100000&&
    (f.score||0)>=7).sort((a,b)=>(b.votes||0)-(a.votes||0)).map(metadata);
  return {upcoming,famous};
}
async function load(day:string){
  const year=Number(day.slice(0,4));
  const parts=await Promise.allSettled([
    directory('release_year_from='+(year+1)),
    directory('release_year_from='+year+'&release_year_until='+year),
    directory('rating_imdb=8-10'),
    directory('rating_imdb=7-10&release_year_until='+(year-6))
  ]);
  const rows=parts.flatMap(p=>p.status==='fulfilled'?p.value:[]);
  if(!rows.length)throw Error('Empty directory');
  return selectFilms(rows,year);
}
let snapshot:{day:string;data:Promise<Feed>;expires:number}|undefined;
export function homeFilms(){
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  if(snapshot?.day===day&&snapshot.expires>Date.now())return snapshot.data;
  const data=load(day);
  const entry={day,data,expires:Date.now()+86400000};
  snapshot=entry;
  const retry=()=>{entry.expires=Date.now()+300000};
  data.then(feed=>{if(feed.upcoming.length<12||feed.famous.length<12)retry()},retry);
  return data;
}
