import {Router,type Request} from 'express';
import {z} from 'zod';
import {accountHandle,accountSummary,getSocialProfiles,getUser,sessionUser} from '../persistence/store';

const handle=z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{2,23}$/);
const action=z.enum(['follow','unfollow','friendRequest','acceptFriend','removeFriend','shareWatchlist','unshareWatchlist','block','unblock']);
const post=z.object({body:z.string().trim().min(1).max(1000),audience:z.enum(['friends','followers','private','public']).default('friends')}).strict();
function publicProfile(viewer:string,account:{userId:string;handle:string}){
  const social=getSocialProfiles();
  const relation=social.relation(viewer,account.userId);
  if(!relation||relation.hidden)return null;
  if(relation.blocking)return {handle:account.handle,own:false,relation,posts:[],watchlist:null};
  const person=getUser(account.userId);
  return {
    handle:account.handle,name:person?.name||account.handle,bio:person?.bio||'',own:account.userId===viewer,
    relation,posts:social.visiblePosts(viewer,account.userId),watchlist:social.readWatchlist(viewer,account.userId),
  };
}
export function createSocialRouter(readCookie:(request:Request)=>string|undefined){
  const router=Router();
  router.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.method==='POST'&&!req.is('application/json'))return res.status(415).json({error:'Send JSON for social changes.'});
    const token=readCookie(req);
    const account=token?accountSummary(sessionUser(token)||''):null;
    if(!account)return res.status(401).json({error:'Sign in to use Movie Time’s social features.'});
    res.locals.account=account;
    next();
  });
  router.get('/dashboard',(_req,res)=>{
    const account=res.locals.account as {userId:string;handle:string};
    return res.json({profile:publicProfile(account.userId,account),contacts:getSocialProfiles().contacts(account.userId)});
  });
  router.get('/contacts',(_req,res)=>{
    const me=res.locals.account.userId as string;
    const social=getSocialProfiles();
    return res.json({contacts:social.contacts(me)});
  });
  router.get('/people/:handle',(req,res)=>{
    const me=res.locals.account.userId as string;
    const parsed=handle.safeParse(req.params.handle);
    const account=parsed.success?accountHandle(parsed.data):null;
    const social=getSocialProfiles();
    const relation=account&&social.relation(me,account.userId);
    if(!account||!relation||relation.hidden)return res.status(404).json({error:'No profile found for that username.'});
    if(relation.blocking)return res.json({handle:account.handle,own:false,relation,posts:[],watchlist:null});
    const person=getUser(account.userId);
    return res.json({
      handle:account.handle,name:person?.name||account.handle,bio:person?.bio||'',own:account.userId===me,
      relation,posts:social.visiblePosts(me,account.userId),watchlist:social.readWatchlist(me,account.userId),
    });
  });
  router.post('/people/:handle/action',(req,res)=>{
    const me=res.locals.account.userId as string;
    const parsed=handle.safeParse(req.params.handle);
    const approvedAction=z.object({action}).strict().safeParse(req.body);
    if(!approvedAction.success)return res.status(400).json({error:'Choose a valid action.'});
    const account=parsed.success?accountHandle(parsed.data):null;
    if(!account||account.userId===me)return res.status(404).json({error:'No profile found for that username.'});
    const social=getSocialProfiles();
    const relation=social.relation(me,account.userId);
    if(!relation||relation.hidden)return res.status(404).json({error:'No profile found for that username.'});
    if(relation.blocking&&approvedAction.data.action!=='unblock')return res.status(409).json({error:'Unblock this account before changing the connection.'});
    const changed=social[approvedAction.data.action](me,account.userId);
    return res.json({changed, profile:publicProfile(me,account),contacts:social.contacts(me)});
  });
  router.post('/posts',(req,res)=>{
    const parsed=post.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Posts need 1 to 1,000 characters and a valid audience.'});
    const id=getSocialProfiles().publish(res.locals.account.userId,parsed.data.body,parsed.data.audience);
    if(!id)return res.status(400).json({error:'The post was not saved.'});
    return res.status(201).json({id});
  });
  router.delete('/posts/:id',(req,res)=>{
    if(!z.string().uuid().safeParse(req.params.id).success||!getSocialProfiles().deletePost(res.locals.account.userId,req.params.id))
      return res.status(404).json({error:'Post not found.'});
    return res.json({deleted:true});
  });
  return router;
}