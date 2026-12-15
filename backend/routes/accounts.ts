import {Router,type Request,type Response} from 'express';
import {rateLimit} from 'express-rate-limit';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {accountCredentials,accountSummary,claimAccount,issueAccountSession,revokeSession,sessionUser} from '../persistence/store';
import {hashPassword,PasswordQueueBusy,verifyPassword} from '../services/accountPasswords';

const handle=z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{2,23}$/);
const credentials=z.object({handle,password:z.string().min(12).max(128)}).strict();
type SessionIO={
  read:(req:Request)=>string|undefined;
  set:(res:Response,token:string)=>void;
  clear:(res:Response)=>void;
  disconnect:(token:string)=>void;
};
export function createAccountsRouter(cookies:SessionIO) {
  const router=Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  router.get('/',(req,res)=>{
    const token=cookies.read(req);
    const userId=token&&sessionUser(token);
    return res.json({account:userId?accountSummary(userId):null});
  });
  router.use((req,res,next)=>{
    if(req.method==='POST'&&!req.is('application/json')) return res.status(415).json({error:'Send JSON for account changes.'});
    next();
  });
  router.use(rateLimit({windowMs:60e3,limit:8,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many sign-in attempts. Wait a minute.'}}));
  const unavailable=(res:Response)=>res.status(503).json({error:'Sign-in is busy. Try again in a moment.'});
  router.post('/register',async(req,res,next)=>{
    const form=credentials.safeParse(req.body);
    if(!form.success)return res.status(400).json({error:'Use 3–24 letters, digits or underscores for the username (start with a letter), and a 12–128 character password.'});
    try{
      const old=cookies.read(req);
      if(old&&accountSummary(sessionUser(old)||'')) return res.status(409).json({error:'Sign out before creating another account.'});
      const passwordHash=await hashPassword(form.data.password);
      const token=randomBytes(32).toString('base64url');
      const account=claimAccount(form.data.handle,passwordHash,token,old);
      if(!account)return res.status(409).json({error:'That username is unavailable or your session changed.'});
      if(old)cookies.disconnect(old);
      cookies.set(res,token);
      return res.status(201).json({account});
    }catch(error){if(error instanceof PasswordQueueBusy)return unavailable(res);next(error);}
  });
  router.post('/login',async(req,res,next)=>{
    const form=credentials.safeParse(req.body);
    if(!form.success)return res.status(401).json({error:'Incorrect username or password.'});
    try{
      const match=accountCredentials(form.data.handle);
      const valid=await verifyPassword(form.data.password,match?.passwordHash);
      if(!match||!valid)return res.status(401).json({error:'Incorrect username or password.'});
      const old=cookies.read(req);
      const token=randomBytes(32).toString('base64url');
      issueAccountSession(match.userId,token,old);
      if(old)cookies.disconnect(old);
      cookies.set(res,token);
      return res.json({account:accountSummary(match.userId)});
    }catch(error){if(error instanceof PasswordQueueBusy)return unavailable(res);next(error);}
  });
  router.post('/logout',(req,res)=>{
    const token=cookies.read(req);
    if(token){revokeSession(token);cookies.disconnect(token);}
    cookies.clear(res);
    return res.json({account:null});
  });
  return router;
}