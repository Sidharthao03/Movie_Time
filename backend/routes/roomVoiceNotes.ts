import {Router,raw,type Request} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {canChat,deleteVoiceNote,getVoiceNote,listVoiceNotes,saveVoiceNote,sessionUser} from '../persistence/store';
import {voiceNoteMaxBytes} from '../../shared/voiceNotes';

const id=z.string().min(1).max(120);
const noteId=z.string().uuid();
const permittedMime=new Set(['audio/webm','audio/ogg']);
function supportedAudio(mime:string,body:Buffer){
  if(body.length<48)return false;
  const head=body.subarray(0,4096);
  if(!head.includes(Buffer.from('OpusHead')))return false;
  return mime==='audio/webm'
    ?head.readUInt32BE(0)===0x1a45dfa3 && head.includes(Buffer.from('webm')) && head.includes(Buffer.from('A_OPUS'))
    :mime==='audio/ogg'&&head.subarray(0,4).toString()==='OggS';
}
export function createVoiceNotesRouter(readCookie:(req:Request)=>string|undefined,onChange:(roomId:string)=>void){
  const router=Router({mergeParams:true});
  router.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    const token=readCookie(req);
    const user=token?sessionUser(token):undefined;
    const room=id.safeParse(req.params.roomId);
    if(!user)return res.status(401).json({error:'Join with a Movie Time browser session first.'});
    if(!room.success||!canChat(user,room.data))return res.status(404).json({error:'This room or recording is unavailable.'});
    res.locals.voiceRoom=room.data;
    res.locals.voiceUser=user;
    next();
  });
  router.get('/',(_req,res)=>res.json({notes:listVoiceNotes(res.locals.voiceRoom,res.locals.voiceUser)}));
  router.get('/:noteId',(req,res)=>{
    const parsed=noteId.safeParse(req.params.noteId);
    const value=parsed.success?getVoiceNote(res.locals.voiceRoom,parsed.data):undefined;
    if(!value)return res.status(404).json({error:'This recording is unavailable.'});
    return res.type(value.mime).set('Content-Disposition','inline').send(Buffer.from(value.audio));
  });
  const limit=rateLimit({windowMs:60_000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many new recordings. Wait a minute.'}});
  router.post('/',limit,raw({type:['audio/webm','audio/ogg'],limit:voiceNoteMaxBytes,inflate:false}),(req,res)=>{
    const mime=(req.get('Content-Type')??'').split(';')[0].trim().toLowerCase();
    if(!permittedMime.has(mime)||!Buffer.isBuffer(req.body)||!supportedAudio(mime,req.body))
      return res.status(415).json({error:'Send an Opus voice note recorded in Movie Time.'});
    const result=saveVoiceNote(res.locals.voiceRoom,res.locals.voiceUser,mime,req.body);
    if(!result)return res.status(409).json({error:'The voice-note limit is full. Delete one of your notes to make room.'});
    onChange(res.locals.voiceRoom);
    return res.status(201).json({note:result});
  });
  router.delete('/:noteId',(req,res)=>{
    const parsed=noteId.safeParse(req.params.noteId);
    if(!parsed.success||!deleteVoiceNote(res.locals.voiceRoom,res.locals.voiceUser,parsed.data))
      return res.status(404).json({error:'This recording is unavailable.'});
    onChange(res.locals.voiceRoom);
    return res.json({deleted:true});
  });
  return router;
}