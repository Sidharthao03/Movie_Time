// Read the public movie cards on JustWatch. Each card owns its own offer references.
// Page-wide links can include unrelated recommendations, promotions and paid trials.
export type Offer = { name:string; url:string; ads:boolean };
export type Listing = { title:string; year:number; poster:string; page:string; offers:Offer[];
  released?:boolean; votes?:number; score?:number; overview?:string };
const origin = 'https://www.justwatch.com';
const hosts = ['hotstar.com','mxplayer.in','sonyliv.com','shemaroome.com','zee5.com','watch.plex.tv',
  'primevideo.com','epicon.in','youtube.com','tubitv.com','pluto.tv','channel4.com','itv.com','bbc.co.uk',
  'therokuchannel.roku.com','amazon.com','filmzie.com','crunchyroll.com','justwatch.com','jiocinema.com',
  'aha.video','amazon.in','kanopy.com','hoopladigital.com','sbs.com.au','ctv.ca','rakuten.tv','lionsgateplay.com'];
const safeProvider=(raw:unknown)=>{
  if(typeof raw!=='string') return;
  try {
    const url=new URL(raw);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
      hosts.some(host=>url.hostname===host||url.hostname.endsWith('.'+host)))return url.href;
  }catch { return; }
};
export function parseListings(html:string,region:string,details=false) {
  const block=html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([^]*?)<\/script>/)?.[1];
  if(!block) throw Error('Listings unavailable');
  const values=JSON.parse(block);
  if(!Array.isArray(values))throw Error('Invalid listings');
  const records=values.filter(x=>x?.objectId && x?.objectType);
  const cache=values.find(x=>x && typeof x==='object' && !Array.isArray(x) && Object.keys(x).some(k=>k.startsWith('Offer:')))||{};
  const get=(index:number)=>{
    const row=values[index];
    return row?.__ref!==undefined ? values[cache[values[row.__ref]]] : row;
  };
  const films=new Map<string,Listing>();
  for(const obj of records){
    const field=(key:string)=>obj[Object.keys(obj).find(k=>k.startsWith(key+'('))||key];
    const content=get(field('content'));
    if(!content) continue;
    const title=get(content.title),year=get(content.originalReleaseYear),path=get(content.fullPath);
    if(typeof title!=='string'||!Number.isInteger(year)||typeof path!=='string'||
      !path.startsWith('/'+region.toLowerCase()+'/movie/'))continue;
    const image=get(content.posterUrl);
    const poster=typeof image==='string'&&image.startsWith('/poster/')?
      'https://images.justwatch.com'+image.replace('{profile}','s332').replace('{format}','jpg'):'';
    const offers:Offer[]=films.get(path)?.offers || [];
    const refs=get(field('offers'));
    for(const ref of [...(Array.isArray(refs)?refs:[]),field('watchNowOffer')]){
      const offer=get(ref);
      if(!offer||get(offer.country)!==region) continue;
      const kind=get(offer.monetizationType);
      if(kind!=='FREE'&&kind!=='ADS')continue;
      const url=safeProvider(get(offer.standardWebURL));
      const name=get(get(offer.package)?.clearName);
      if(url && typeof name==='string'&&!offers.some(x=>x.name===name))offers.push({name,url,ads:kind==='ADS'});
    }
    const item:Listing={title,year,poster,page:origin+path,offers};
    if(details){
      const scoring=get(content.scoring);
      item.released=get(content['isReleasedV2('+JSON.stringify({country:region})+')']);
      item.votes=get(scoring?.imdbVotes);
      item.score=get(scoring?.imdbScore);
      const overview=get(content.shortDescription);
      if(typeof overview==='string')item.overview=overview.slice(0,550);
    }
    films.set(path,item);
  }
  return [...films.values()];
}
const cache=new Map<string,{expires:number;data:Promise<Listing[]>}>();
export async function getListings(region:string,query:string,genre:string){
  const url=new URL('/'+region.toLowerCase()+(query?'/search':'/movies'),origin);
  if(query)url.searchParams.set('q',query);
  else url.search='monetization_types=ads,free&genres='+encodeURIComponent(genre);
  const key=url.href;
  const old=cache.get(key);
  if(old && old.expires>Date.now())return old.data;
  const data=(async()=>{
    const r=await fetch(url,{signal:AbortSignal.timeout(8500),redirect:'error',headers:{'User-Agent':'MovieTime/1.0 (movie discovery)'}});
    if(!r.ok) throw Error('Directory unavailable');
    const rows=parseListings(await r.text(),region);
    return query?rows:rows.filter(row=>row.offers.length);
  })();
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(key,{expires:Date.now()+900000,data});
  try{return await data;}catch(e){cache.delete(key);throw e;}
}
