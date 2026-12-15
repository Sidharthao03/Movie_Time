export type Account={userId:string;handle:string};
export type Audience='friends'|'followers'|'public'|'private';
export type SocialAction='follow'|'unfollow'|'friendRequest'|'acceptFriend'|'removeFriend'|'shareWatchlist'|'unshareWatchlist'|'block'|'unblock';
export type Relation={following:boolean;friend:'none'|'sent'|'received'|'friends';sharedWith:boolean;blocking:boolean};
export type Contact={handle:string;relation:Relation};
export type Post={id:string;body:string;audience:Audience;created_at:string};
export type SocialProfile={handle:string;name?:string;bio?:string;own:boolean;relation:Relation;posts:Post[];watchlist:number[]|null};

const base=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
export async function socialJson<T>(path:string,method='GET',data?:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch(base+'/api'+path,{method,credentials:'include',cache:'no-store',signal,
    headers:data===undefined?undefined:{'Content-Type':'application/json'},
    body:data===undefined?undefined:JSON.stringify(data),
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||'Movie Time could not load this information.');
  return result as T;
}