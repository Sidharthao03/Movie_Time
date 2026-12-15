import {useEffect,useRef,useState} from 'react';
import {movies} from '../cinema/films';
import {socialJson,type Account,type Audience,type Contact,type SocialAction,type SocialProfile} from './socialApi';
import './social.css';

const audienceLabels:Record<Audience,string>={friends:'Friends',followers:'Followers',public:'All signed-in members',private:'Only me'};
const relationText={none:'Not friends',sent:'Request sent',received:'Incoming friend request',friends:'Friends'};
const profilePath=(handle:string)=>'/social/people/'+encodeURIComponent(handle);
const errorText=(error:unknown)=>error instanceof Error?error.message:'Could not complete that request.';

export default function SocialPage({onSessionChanged}:{onSessionChanged:(kind:'login'|'register'|'logout',next:Account|null)=>void}){
  const [account,setAccount]=useState<Account|null>();
  const [profile,setProfile]=useState<SocialProfile|null>(null);
  const [contacts,setContacts]=useState<Contact[]>([]);
  const [mode,setMode]=useState<'login'|'register'>('login');
  const [handle,setHandle]=useState('');
  const [password,setPassword]=useState('');
  const [search,setSearch]=useState('');
  const [post,setPost]=useState('');
  const [audience,setAudience]=useState<Audience>('friends');
  const [busy,setBusy]=useState(false);
  const active=useRef(false);
  const [problem,setProblem]=useState('');
  const [status,setStatus]=useState('');

  useEffect(()=>{
    const controller=new AbortController();
    socialJson<{account:Account|null}>('/accounts','GET',undefined,controller.signal)
      .then(async({account})=>{
        if(controller.signal.aborted)return;
        setAccount(account);
        if(account){
          const dashboard=await socialJson<{profile:SocialProfile;contacts:Contact[]}>('/social/dashboard','GET',undefined,controller.signal);
          if(!controller.signal.aborted){setProfile(dashboard.profile);setContacts(dashboard.contacts);}
        }
      }).catch(error=>{if(!controller.signal.aborted){setAccount(null);setProblem(errorText(error));}});
    return ()=>controller.abort();
  },[]);

  function perform(task:()=>Promise<void>){
    if(active.current)return;
    active.current=true;setBusy(true);setProblem('');setStatus('');
    void task().catch(error=>setProblem(errorText(error))).finally(()=>{active.current=false;setBusy(false);});
  }
  async function show(handle:string){
    setProfile(null);
    const result=await socialJson<SocialProfile>(profilePath(handle));
    setProfile(result);
  }
  async function updateSelected(again:string){
    const [result,people]=await Promise.all([
      socialJson<SocialProfile>(profilePath(again)),
      socialJson<{contacts:Contact[]}>('/social/contacts'),
    ]);
    setProfile(result);setContacts(people.contacts);
  }
  function act(action:SocialAction,name:string){
    perform(async()=>{
      const result=await socialJson<{changed:boolean;profile:SocialProfile;contacts:Contact[]}>(profilePath(name)+'/action','POST',{action});
      setProfile(result.profile);setContacts(result.contacts);
      if(result.changed)setStatus(action==='shareWatchlist'?'Watchlist shared only with @'+name+'.':action==='unshareWatchlist'?'Watchlist access revoked.':'Updated.');
      else setStatus('There was nothing to change.');
    });
  }
  return <div className="page mt-social">
    <h1>Movie Time social</h1>
    <p>Find friends, swap movie picks, and decide who can see your watchlist.</p>
    {problem&&<p role="alert">{problem}</p>}
    {status&&<p role="status">{status}</p>}
    {account===undefined?<p>Checking your account…</p>:!account?
      <section className="mt-social-card">
        <div className="mt-social-actions">
          <button type="button" onClick={()=>{setMode('login');setProblem('');}} aria-pressed={mode==='login'}>Sign in</button>
          <button type="button" onClick={()=>{setMode('register');setProblem('');}} aria-pressed={mode==='register'}>Create an account</button>
        </div>
        <form onSubmit={event=>{
          event.preventDefault();
          perform(async()=>{
            const {account:next}=await socialJson<{account:Account}>('/accounts/'+mode,'POST',{handle,password});
            setPassword('');onSessionChanged(mode,next);
          });
        }}>
          <label>Username<input autoComplete="username" value={handle} onChange={event=>setHandle(event.target.value)} minLength={3} maxLength={24} required /></label>
          <label>Password<input type="password" autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={event=>setPassword(event.target.value)} minLength={12} maxLength={128} required /></label>
          {mode==='register'&&<p>Start your username with a letter. Use letters, numbers or underscores. Use at least 12 characters for your password. Creating an account keeps your current guest watchlist and rooms.</p>}
          <button type="submit" disabled={busy}>{mode==='login'?'Sign in to Movie Time':'Create Movie Time account'}</button>
        </form>
      </section>:
      <div className="mt-social-columns">
        <aside className="mt-social-card">
          <p>Signed in as <b>@{account.handle}</b></p>
          <div className="mt-social-actions">
            <button disabled={busy} onClick={()=>perform(()=>show(account.handle))}>My profile</button>
            <button disabled={busy} onClick={()=>perform(async()=>{
              await socialJson('/accounts/logout','POST',{});setProfile(null);setContacts([]);onSessionChanged('logout',null);
            })}>Sign out</button>
          </div>
          <form onSubmit={event=>{
            event.preventDefault();
            const value=search.trim().replace(/^@/,'').toLowerCase();
            if(value)perform(()=>show(value));
          }}>
            <label>Find by username<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="@username" maxLength={25} required/></label>
            <button type="submit" disabled={busy}>Find person</button>
          </form>
          <h2>Connections</h2>
          {contacts.length===0&&<p>No connections yet.</p>}
          <ul className="mt-social-contacts">{contacts.map(person=><li key={person.handle}><button disabled={busy} onClick={()=>perform(()=>show(person.handle))}>@{person.handle} · {person.relation.blocking?'Blocked':relationText[person.relation.friend]}</button></li>)}</ul>
          <button disabled={busy} onClick={()=>perform(async()=>{
            const result=await socialJson<{contacts:Contact[]}>('/social/contacts');
            setContacts(result.contacts);
          })}>Refresh connections</button>
        </aside>
        {profile&&<section className="mt-social-card">
          <h2>{profile.name||'@'+profile.handle}</h2>
          {profile.name&&<p>@{profile.handle}</p>}
          {profile.bio&&<p>{profile.bio}</p>}
          {profile.relation.blocking?
            <button disabled={busy} onClick={()=>act('unblock',profile.handle)}>Unblock @{profile.handle}</button>:
            <>
              {!profile.own&&<div className="mt-social-actions">
                <button disabled={busy} onClick={()=>act(profile.relation.following?'unfollow':'follow',profile.handle)}>{profile.relation.following?'Unfollow':'Follow'}</button>
                {profile.relation.friend==='none'&&<button disabled={busy} onClick={()=>act('friendRequest',profile.handle)}>Send friend request</button>}
                {profile.relation.friend==='received'&&<button disabled={busy} onClick={()=>act('acceptFriend',profile.handle)}>Accept friend request</button>}
                {profile.relation.friend!=='none'&&<button disabled={busy} onClick={()=>act('removeFriend',profile.handle)}>{profile.relation.friend==='friends'?'Remove friend':profile.relation.friend==='sent'?'Cancel request':'Decline request'}</button>}
                <button disabled={busy} onClick={()=>act(profile.relation.sharedWith?'unshareWatchlist':'shareWatchlist',profile.handle)}>{profile.relation.sharedWith?'Revoke watchlist access':'Share my watchlist'}</button>
                <button disabled={busy} onClick={()=>act('block',profile.handle)}>Block</button>
              </div>}
              <h3>Watchlist</h3>
              {profile.own&&<p>Private by default. To share it, open a person’s profile and select “Share my watchlist”.</p>}
              {profile.watchlist===null?<p>This person hasn’t shared their watchlist with you.</p>:profile.watchlist.length===0?<p>No movies on this watchlist yet.</p>:
                <ul>{profile.watchlist.map(id=><li key={id}>{movies.find(movie=>movie.id===id)?.title||'Movie '+id}</li>)}</ul>}
              <h3>Posts</h3>
              {profile.own&&<form onSubmit={event=>{
                event.preventDefault();
                perform(async()=>{
                  await socialJson('/social/posts','POST',{body:post,audience});
                  setPost('');await updateSelected(profile.handle);
                });
              }}>
                <label>Write a post<textarea rows={3} maxLength={1000} value={post} onChange={event=>setPost(event.target.value)} required/></label>
                <label>Who can see it?<select value={audience} onChange={event=>setAudience(event.target.value as Audience)}>
                  {Object.entries(audienceLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
                </select></label>
                <button disabled={busy||!post.trim()} type="submit">Publish post</button>
              </form>}
              {profile.posts.length===0&&<p>No visible posts yet.</p>}
              {profile.posts.map(item=><article key={item.id} className="mt-social-post">
                <p>{item.body}</p><small>{audienceLabels[item.audience]} · {new Date(item.created_at).toLocaleDateString()}</small>
                {profile.own&&<button disabled={busy} onClick={()=>perform(async()=>{
                  await socialJson('/social/posts/'+item.id,'DELETE');await updateSelected(profile.handle);
                })}>Delete post</button>}
              </article>)}
              <button disabled={busy} onClick={()=>perform(()=>show(profile.handle))}>Refresh profile</button>
            </>}
        </section>}
      </div>}
  </div>;
}