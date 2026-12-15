import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createSocialProfiles } from '../services/socialProfiles';
import type { VoiceNote } from '../../shared/voiceNotes';
let socialProfiles:ReturnType<typeof createSocialProfiles>;

export type RoomRow = { id:string; name:string; genre:string; description:string; privacy:'Public'|'Private'; inviteCode?:string; members:number; memberLimit:number; movie?:string; ownerId:string; isOwner?:boolean; people?:Array<{id:string;name:string}>; suggestions?:SuggestionRow[] };
export type SuggestionRow = {id:string;movieId:number;votes:number;voted:boolean;suggestedBy:string};
export type ChatRow = { id:string; name:string; text:string; time:string; roomId:string; sample?:boolean };
export type AppState = { profile:{name:string;country:string;bio:string;genres:string[]}; rooms:RoomRow[]; joined:string[]; votes:number[]; favs:number[]; watchlist:number[]; communitiesJoined:string[]; messages:Record<string,ChatRow[]>; sessions:any[] };
let db:Database; let SQL:SqlJsStatic; let filename='';
const samples = [
 {id:'dune-night',name:'Dune: Part Two rewatch',genre:'Sci-Fi',members:23,description:'Spice up your Friday night. All Fremen welcome.',movie:'Dune: Part Two'},
 {id:'horror-hour',name:'Horror Hour 👻',genre:'Horror',members:18,description:'We pick a scary movie every week. Lights off.',movie:'Get Out'},
 {id:'romcom-club',name:'Soft Hours',genre:'Romance',members:11,description:'A cozy corner for big feelings and great films.',movie:'Past Lives'},
 {id:'sunday-classics',name:'Sunday Classics',genre:'Drama',members:31,description:'Revisiting the films that made us fall in love with cinema.'},
 {id:'animation-lounge',name:'Animation Appreciation',genre:'Animation',members:9,description:'Every frame is a work of art.',movie:'Spider-Man: Across the Spider-Verse'},
];
const sampleCommunities=['Sci-Fi Universe','Horror After Dark','Action Station','Romance & Roses','The Comedy Club','Animation Nation','Thriller Society','Cinema Paradiso','Classic Film Club'];

export async function initializeStore(){
  const directory=resolve(process.env.DATA_DIR||'data');filename=resolve(directory,'movie-time.sqlite');mkdirSync(dirname(filename),{recursive:true});
  SQL=await initSqlJs({locateFile:(file)=>resolve('node_modules/sql.js/dist',file)});
  db=existsSync(filename)?new SQL.Database(readFileSync(filename)):new SQL.Database();
  db.run('PRAGMA foreign_keys = ON');
  db.run(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,country TEXT NOT NULL DEFAULT 'Earth',bio TEXT NOT NULL DEFAULT '',genres TEXT NOT NULL DEFAULT '["Sci-Fi","Drama"]',created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL,genre TEXT NOT NULL,privacy TEXT NOT NULL CHECK(privacy IN ('Public','Private')),invite_code TEXT NOT NULL UNIQUE,owner_id TEXT NOT NULL REFERENCES users(id),selected_movie TEXT,base_members INTEGER NOT NULL DEFAULT 0,member_limit INTEGER NOT NULL DEFAULT 100,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS room_members(room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,joined_at TEXT NOT NULL,PRIMARY KEY(room_id,user_id));
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id),sender_name TEXT NOT NULL,content TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS messages_room_time ON messages(room_id,created_at);
    CREATE TABLE IF NOT EXISTS votes(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,movie_id INTEGER NOT NULL,period TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,movie_id,period));
    CREATE TABLE IF NOT EXISTS room_suggestions(id TEXT PRIMARY KEY,room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,movie_id INTEGER NOT NULL,suggested_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,UNIQUE(room_id,movie_id));
    CREATE TABLE IF NOT EXISTS room_suggestion_votes(suggestion_id TEXT NOT NULL REFERENCES room_suggestions(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(suggestion_id,user_id));
    CREATE TABLE IF NOT EXISTS user_movies(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,movie_id INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('favorite','watchlist')),PRIMARY KEY(user_id,movie_id,kind));
    CREATE TABLE IF NOT EXISTS community_members(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,community TEXT NOT NULL,joined_at TEXT NOT NULL,PRIMARY KEY(user_id,community));
    CREATE TABLE IF NOT EXISTS watch_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,movie_id INTEGER NOT NULL,date_text TEXT NOT NULL,created_at TEXT NOT NULL);`);
  if(!all<any>('PRAGMA table_info(rooms)').some(column=>column.name==='member_limit'))db.run('ALTER TABLE rooms ADD COLUMN member_limit INTEGER NOT NULL DEFAULT 100');
  db.run('CREATE TABLE IF NOT EXISTS accounts(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, handle TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL)');
  socialProfiles=createSocialProfiles(db,id=>Boolean(accountSummary(id)),persist);
  db.run('CREATE TABLE IF NOT EXISTS voice_notes(id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, sender_name TEXT NOT NULL, mime TEXT NOT NULL, audio BLOB NOT NULL, created_at TEXT NOT NULL); CREATE INDEX IF NOT EXISTS notes_room_time ON voice_notes(room_id,created_at);');
  for(const [id,name] of [['sample-user','Movie Time Sample Member'],['sample-0','Jamie Lee'],['sample-1','Riley Kim'],['sample-2','Sam Rivera']]){
    if(!one('SELECT id FROM users WHERE id=?',[id]))run('INSERT INTO users(id,name,created_at) VALUES(?,?,?)',[id,name,now()]);
  }
  for(const room of samples){
    const found=one('SELECT id FROM rooms WHERE id=?',[room.id]);
    if(!found)run('INSERT INTO rooms(id,name,description,genre,privacy,invite_code,owner_id,selected_movie,base_members,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',[room.id,room.name,room.description,room.genre,'Public',randomBytes(12).toString('hex'),'sample-user',room.movie||null,room.members,new Date().toISOString()]);
    const sampleMessages=[['Jamie Lee','Okay, who else thinks the score deserves its own Oscar?'],['Riley Kim','The way it builds that atmosphere… unreal.'],['Sam Rivera','Just joined — catching up on the conversation 👀']];
    for(const [i,[name,text]] of sampleMessages.entries()){
      const id=`sample-${room.id}-${i+1}`;if(!one('SELECT id FROM messages WHERE id=?',[id]))run('INSERT INTO messages(id,room_id,user_id,sender_name,content,created_at) VALUES(?,?,?,?,?,?)',[id,room.id,`sample-${i}`,name,text,new Date(Date.now()-(3-i)*60_000).toISOString()]);
    }
  }
  persist();
}
function persist(){writeFileSync(filename,Buffer.from(db.export()));}
function run(sql:string,params:any[]=[]){db.run(sql,params)}
function all<T=any>(sql:string,params:any[]=[]):T[]{const statement=db.prepare(sql);statement.bind(params);const rows:T[]=[];while(statement.step())rows.push(statement.getAsObject() as T);statement.free();return rows}
function one<T=any>(sql:string,params:any[]=[]):T|undefined{return all<T>(sql,params)[0]}
function transaction<T>(fn:()=>T):T{db.run('BEGIN');try{const result=fn();db.run('COMMIT');persist();return result}catch(error){db.run('ROLLBACK');throw error}}
const now=()=>new Date().toISOString();
function roomSuggestions(roomId:string,userId:string):SuggestionRow[]{return all<any>(`SELECT s.id,s.movie_id movieId,u.name suggestedBy,(SELECT COUNT(*) FROM room_suggestion_votes sv WHERE sv.suggestion_id=s.id) votes,EXISTS(SELECT 1 FROM room_suggestion_votes mine WHERE mine.suggestion_id=s.id AND mine.user_id=?) voted FROM room_suggestions s JOIN users u ON u.id=s.suggested_by WHERE s.room_id=? ORDER BY votes DESC,s.created_at DESC`,[userId,roomId]).map(s=>({...s,voted:Boolean(s.voted)}))}
function periodKey(period:'day'|'week'|'month',date=new Date()){const day=date.toISOString().slice(0,10);if(period==='day')return 'day:'+day;if(period==='month')return 'month:'+day.slice(0,7);const monday=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()));monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));return 'week:'+monday.toISOString().slice(0,10)}
export const hashSession=(token:string)=>createHash('sha256').update(token).digest('hex');
export function createSessionUser(token:string){const userId=randomUUID();return transaction(()=>{run('INSERT INTO users(id,name,created_at) VALUES(?,?,?)',[userId,'Movie Lover',now()]);run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[hashSession(token),userId,new Date(Date.now()+30*24*60*60*1000).toISOString()]);return userId})}
export function sessionUser(token:string){return one<{user_id:string}>('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?',[hashSession(token),now()])?.user_id}
type Account = {userId:string;handle:string};
export function accountSummary(userId:string) {
  return one<Account>('SELECT user_id userId,handle FROM accounts WHERE user_id=?',[userId])??null;
}
export function accountCredentials(handle:string) {
  return one<Account&{passwordHash:string}>('SELECT user_id userId,handle,password_hash passwordHash FROM accounts WHERE handle=?',[handle]);
}
export function getSocialProfiles(){return socialProfiles;}
export function accountHandle(handle:string){return one<Account>('SELECT user_id userId,handle FROM accounts WHERE handle=?',[handle])??null;}
export function claimAccount(handle:string,passwordHash:string,newToken:string,oldToken?:string) {
  if(accountHandle(handle))return null;
  const previous=oldToken?sessionUser(oldToken):undefined;
  if(previous&&accountSummary(previous))return null;
  return transaction(()=>{
    const userId=previous??randomUUID();
    if(!previous)run('INSERT INTO users(id,name,created_at) VALUES(?,?,?)',[userId,handle,now()]);
    run('INSERT INTO accounts(user_id,handle,password_hash) VALUES(?,?,?)',[userId,handle,passwordHash]);
    // Retiring all existing guest tokens prevents another tab with stale state claiming this account.
    run('DELETE FROM sessions WHERE user_id=?',[userId]);
    addUserToken(userId,newToken);
    return {userId,handle};
  });
}
function addUserToken(userId:string,token:string){
  run('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',[hashSession(token),userId,new Date(Date.now()+30*86400000).toISOString()]);
}
export function issueAccountSession(userId:string,token:string,previous?:string){
  transaction(()=>{
    if(previous)run('DELETE FROM sessions WHERE token_hash=?',[hashSession(previous)]);
    addUserToken(userId,token);
  });
}
export function revokeSession(token:string){
  run('DELETE FROM sessions WHERE token_hash=?',[hashSession(token)]);
  if(db.getRowsModified()>0)persist();
}
export function getUser(userId:string){const user=one<any>('SELECT id,name,country,bio,genres FROM users WHERE id=?',[userId]);if(!user)return null;return{id:user.id,name:user.name,country:user.country,bio:user.bio,genres:JSON.parse(user.genres)}}
export function getState(userId:string):AppState{
 const rooms=all<any>(`SELECT r.*,r.base_members+(SELECT COUNT(*) FROM room_members rm WHERE rm.room_id=r.id) members FROM rooms r WHERE r.privacy='Public' OR r.owner_id=? OR EXISTS(SELECT 1 FROM room_members mine WHERE mine.room_id=r.id AND mine.user_id=?) ORDER BY r.created_at DESC`,[userId,userId]).map(r=>({id:r.id,name:r.name,genre:r.genre,description:r.description,privacy:r.privacy,inviteCode:r.privacy==='Private'&&(r.owner_id===userId||one('SELECT 1 ok FROM room_members WHERE room_id=? AND user_id=?',[r.id,userId]))?r.invite_code:undefined,members:r.members,memberLimit:r.member_limit,movie:r.selected_movie||undefined,ownerId:r.owner_id,isOwner:r.owner_id===userId,people:all<any>('SELECT u.id,u.name FROM room_members rm JOIN users u ON u.id=rm.user_id WHERE rm.room_id=? ORDER BY rm.joined_at LIMIT 12',[r.id]),suggestions:roomSuggestions(r.id,userId)}));
 const allowed=rooms.map(r=>r.id);const messages:Record<string,ChatRow[]>={};for(const id of allowed){messages[id]=all<any>('SELECT id,sender_name name,content text,created_at time,room_id roomId FROM messages WHERE room_id=? ORDER BY created_at DESC LIMIT 80',[id]).reverse().map(m=>({...m,sample:m.id.startsWith('sample-'),time:new Date(m.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}))}
 const user=getUser(userId)!;const row=one<any>('SELECT country,bio,genres FROM users WHERE id=?',[userId]);
 return {profile:{name:user.name,country:row.country,bio:row.bio,genres:JSON.parse(row.genres)},rooms,joined:all<any>('SELECT room_id FROM room_members WHERE user_id=?',[userId]).map(r=>r.room_id),votes:all<any>('SELECT movie_id FROM votes WHERE user_id=? AND period=?',[userId,periodKey('day')]).map(v=>v.movie_id),favs:all<any>("SELECT movie_id FROM user_movies WHERE user_id=? AND kind='favorite'",[userId]).map(x=>x.movie_id),watchlist:all<any>("SELECT movie_id FROM user_movies WHERE user_id=? AND kind='watchlist'",[userId]).map(x=>x.movie_id),communitiesJoined:all<any>('SELECT community FROM community_members WHERE user_id=?',[userId]).map(x=>x.community),messages,sessions:all<any>(`SELECT ws.id,ws.room_id roomId,ws.movie_id movieId,ws.date_text date,r.name roomName,u.name organizer FROM watch_sessions ws JOIN rooms r ON r.id=ws.room_id JOIN users u ON u.id=ws.user_id WHERE r.privacy='Public' OR r.owner_id=? OR EXISTS(SELECT 1 FROM room_members rm WHERE rm.room_id=r.id AND rm.user_id=?) ORDER BY ws.created_at DESC`,[userId,userId]).map(s=>({...s,people:1}))};
}
export function updateProfile(userId:string,profile:any){transaction(()=>run('UPDATE users SET name=?,country=?,bio=?,genres=? WHERE id=?',[profile.name,profile.country||'Earth',profile.bio||'',JSON.stringify(profile.genres||[]),userId]));return getUser(userId)}
export function updatePreferences(userId:string,prefs:{favs:number[];watchlist:number[];communitiesJoined:string[]}){transaction(()=>{for(const kind of ['favorite','watchlist']){run('DELETE FROM user_movies WHERE user_id=? AND kind=?',[userId,kind]);for(const id of kind==='favorite'?prefs.favs:prefs.watchlist)run('INSERT OR IGNORE INTO user_movies(user_id,movie_id,kind) VALUES(?,?,?)',[userId,id,kind])}run('DELETE FROM community_members WHERE user_id=?',[userId]);for(const c of prefs.communitiesJoined)if(sampleCommunities.includes(c))run('INSERT OR IGNORE INTO community_members(user_id,community,joined_at) VALUES(?,?,?)',[userId,c,now()])});return getState(userId)}
export function createRoom(userId:string,input:{name:string;description:string;genre:string;privacy:'Public'|'Private';memberLimit:number;movie?:string}){const id=randomUUID();const inviteCode=randomBytes(18).toString('base64url');return transaction(()=>{run('INSERT INTO rooms(id,name,description,genre,privacy,invite_code,owner_id,selected_movie,base_members,member_limit,created_at) VALUES(?,?,?,?,?,?,?,?,0,?,?)',[id,input.name,input.description,input.genre,input.privacy,inviteCode,userId,input.movie||null,input.memberLimit,now()]);run('INSERT INTO room_members(room_id,user_id,joined_at) VALUES(?,?,?)',[id,userId,now()]);return getState(userId).rooms.find(r=>r.id===id)!})}
export function getRoom(userId:string,roomId:string,invite?:string){const row=one<any>('SELECT r.*,r.base_members+(SELECT COUNT(*) FROM room_members rm WHERE rm.room_id=r.id) members FROM rooms r WHERE r.id=?',[roomId]);if(!row)return undefined;let member=Boolean(one('SELECT 1 ok FROM room_members WHERE room_id=? AND user_id=?',[roomId,userId]));if(row.privacy==='Private'&&row.owner_id!==userId&&!member){if(!invite||invite!==row.invite_code)return undefined;if(row.members>=row.member_limit)return 'full';run('INSERT OR IGNORE INTO room_members(room_id,user_id,joined_at) VALUES(?,?,?)',[roomId,userId,now()]);persist();row.members+=1;member=true}return{id:row.id,name:row.name,genre:row.genre,description:row.description,privacy:row.privacy,inviteCode:row.owner_id===userId||member?row.invite_code:undefined,members:row.members,memberLimit:row.member_limit,movie:row.selected_movie||undefined,ownerId:row.owner_id,isOwner:row.owner_id===userId,people:all<any>('SELECT u.id,u.name FROM room_members rm JOIN users u ON u.id=rm.user_id WHERE rm.room_id=? ORDER BY rm.joined_at LIMIT 12',[roomId]),suggestions:roomSuggestions(roomId,userId)}}
export function joinRoom(userId:string,roomId:string):true|'not-found'|'invite-required'|'full'{const room=one<any>('SELECT id,privacy,member_limit,base_members+(SELECT COUNT(*) FROM room_members rm WHERE rm.room_id=rooms.id) members FROM rooms WHERE id=?',[roomId]);if(!room)return 'not-found';if(room.privacy==='Private'&&!one('SELECT 1 ok FROM room_members WHERE room_id=? AND user_id=?',[roomId,userId]))return 'invite-required';if(!one('SELECT 1 ok FROM room_members WHERE room_id=? AND user_id=?',[roomId,userId])&&room.members>=room.member_limit)return 'full';run('INSERT OR IGNORE INTO room_members(room_id,user_id,joined_at) VALUES(?,?,?)',[roomId,userId,now()]);persist();return true}
export function leaveRoom(userId:string,roomId:string){run('DELETE FROM room_members WHERE room_id=? AND user_id=? AND room_id IN(SELECT id FROM rooms WHERE owner_id<>?)',[roomId,userId,userId]);persist()}
export function isRoomOwner(userId:string,roomId:string){return Boolean(one('SELECT 1 ok FROM rooms WHERE id=? AND owner_id=?',[roomId,userId]))}
export function canChat(userId:string,roomId:string){return Boolean(one('SELECT 1 ok FROM rooms WHERE id=? AND (owner_id=? OR EXISTS(SELECT 1 FROM room_members WHERE room_id=? AND user_id=?))',[roomId,userId,roomId,userId]))}
export function addMessage(userId:string,roomId:string,content:string){if(!canChat(userId,roomId))return undefined;const user=getUser(userId)!;const message={id:randomUUID(),roomId,name:user.name,text:content,time:now()};run('INSERT INTO messages(id,room_id,user_id,sender_name,content,created_at) VALUES(?,?,?,?,?,?)',[message.id,roomId,userId,message.name,content,message.time]);persist();return{...message,time:new Date(message.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}}
export function toggleVote(userId:string,movieId:number,period:'day'|'week'|'month'='day'){const key=periodKey(period);const found=one('SELECT 1 ok FROM votes WHERE user_id=? AND movie_id=? AND period=?',[userId,movieId,key]);if(found)run('DELETE FROM votes WHERE user_id=? AND movie_id=? AND period=?',[userId,movieId,key]);else run('INSERT INTO votes(user_id,movie_id,period,created_at) VALUES(?,?,?,?)',[userId,movieId,key,now()]);persist();return !found}
export function getGenreInterestSince(since: string) {
  const rows=all<{film_id:number; member_key:string; time:string; kind:'vote'|'watch-interest'|'public-room-pick'}>(
    "SELECT movie_id AS film_id,user_id AS member_key,created_at AS time,'vote' AS kind FROM votes WHERE created_at>=? " +
    "UNION ALL SELECT w.movie_id,w.user_id,w.created_at,'watch-interest' FROM watch_sessions w JOIN rooms r ON r.id=w.room_id AND r.privacy='Public' WHERE w.created_at>=? " +
    "UNION ALL SELECT s.movie_id,s.suggested_by,s.created_at,'public-room-pick' FROM room_suggestions s JOIN rooms r ON r.id=s.room_id AND r.privacy='Public' WHERE s.created_at>=?",
    [since,since,since],
  );
  return rows.map(row=>({filmId:String(row.film_id),memberKey:row.member_key,time:Date.parse(row.time),kind:row.kind}));
}
export function getLeaderboard(userId:string,period:'day'|'week'|'month'='day'){const key=periodKey(period);const counts=all<any>('SELECT movie_id,COUNT(DISTINCT user_id) votes FROM votes WHERE period=? GROUP BY movie_id',[key]).reduce((result,row)=>({...result,[row.movie_id]:row.votes}),{} as Record<number,number>);const myVotes=all<any>('SELECT movie_id FROM votes WHERE user_id=? AND period=?',[userId,key]).map(row=>row.movie_id);return{period,counts,myVotes,total:Object.values(counts).map(Number).reduce((sum,count)=>sum+count,0)}}
export function toggleCommunity(userId:string,community:string):boolean|undefined{if(!sampleCommunities.includes(community))return undefined;const found=one('SELECT 1 ok FROM community_members WHERE user_id=? AND community=?',[userId,community]);if(found)run('DELETE FROM community_members WHERE user_id=? AND community=?',[userId,community]);else run('INSERT INTO community_members(user_id,community,joined_at) VALUES(?,?,?)',[userId,community,now()]);persist();return !found}
export function setRoomMovie(userId:string,roomId:string,movie:string){if(!one('SELECT 1 ok FROM rooms WHERE id=? AND (owner_id=? OR EXISTS(SELECT 1 FROM room_members WHERE room_id=? AND user_id=?))',[roomId,userId,roomId,userId]))return false;run('UPDATE rooms SET selected_movie=? WHERE id=?',[movie,roomId]);persist();return true}
export function addRoomSuggestion(userId:string,roomId:string,movieId:number){if(!canChat(userId,roomId))return undefined;const existing=one<any>('SELECT id FROM room_suggestions WHERE room_id=? AND movie_id=?',[roomId,movieId]);const id=existing?.id||randomUUID();if(!existing){run('INSERT INTO room_suggestions(id,room_id,movie_id,suggested_by,created_at) VALUES(?,?,?,?,?)',[id,roomId,movieId,userId,now()]);persist()}return roomSuggestions(roomId,userId).find(s=>s.id===id)}
export function toggleRoomSuggestionVote(userId:string,roomId:string,suggestionId:string){if(!canChat(userId,roomId))return undefined;const suggestion=one('SELECT 1 ok FROM room_suggestions WHERE id=? AND room_id=?',[suggestionId,roomId]);if(!suggestion)return undefined;const found=one('SELECT 1 ok FROM room_suggestion_votes WHERE suggestion_id=? AND user_id=?',[suggestionId,userId]);if(found)run('DELETE FROM room_suggestion_votes WHERE suggestion_id=? AND user_id=?',[suggestionId,userId]);else run('INSERT INTO room_suggestion_votes(suggestion_id,user_id,created_at) VALUES(?,?,?)',[suggestionId,userId,now()]);persist();return !found}
export function createWatchSession(userId:string,input:{roomId:string;movieId:number;date:string}){if(!one('SELECT 1 ok FROM room_members WHERE room_id=? AND user_id=?',[input.roomId,userId]))return undefined;const id=randomUUID();run('INSERT INTO watch_sessions(id,user_id,room_id,movie_id,date_text,created_at) VALUES(?,?,?,?,?,?)',[id,userId,input.roomId,input.movieId,input.date,now()]);persist();return{id,roomId:input.roomId,movieId:input.movieId,date:input.date,people:1}}
export function listVoiceNotes(roomId:string,userId:string){
  return all<VoiceNote>('SELECT id,sender_name name,created_at createdAt,mime,(sender_id=?) own FROM voice_notes WHERE room_id=? ORDER BY created_at DESC,id DESC LIMIT 30',[userId,roomId]).map(note=>({...note,own:Boolean(note.own)}));
}
export function getVoiceNote(roomId:string,id:string){
  return one<{audio:Uint8Array;mime:string}>('SELECT audio,mime FROM voice_notes WHERE room_id=? AND id=?',[roomId,id]);
}
export function saveVoiceNote(roomId:string,userId:string,mime:string,audio:Uint8Array){
  const total=one<{used:number}>('SELECT coalesce(sum(length(audio)),0) used FROM voice_notes')?.used??0;
  const roomTotal=one<{count:number}>('SELECT COUNT(*) count FROM voice_notes WHERE room_id=?',[roomId])?.count??0;
  const memberTotal=one<{count:number}>('SELECT COUNT(*) count FROM voice_notes WHERE room_id=? AND sender_id=?',[roomId,userId])?.count??0;
  if(total+audio.byteLength>8*1024*1024||roomTotal>=30||memberTotal>=10)return null;
  const author=getUser(userId);
  if(!author)return null;
  const note:VoiceNote={id:randomUUID(),name:author.name,createdAt:now(),own:true,mime};
  run('INSERT INTO voice_notes(id,room_id,sender_id,sender_name,mime,audio,created_at) VALUES(?,?,?,?,?,?,?)',[note.id,roomId,userId,note.name,mime,audio,note.createdAt]);
  persist();
  return note;
}
export function deleteVoiceNote(roomId:string,userId:string,id:string){
  run('DELETE FROM voice_notes WHERE room_id=? AND sender_id=? AND id=?',[roomId,userId,id]);
  if(!db.getRowsModified())return false;
  persist();
  return true;
}
export function resetUserData(userId:string){transaction(()=>{run('DELETE FROM rooms WHERE owner_id=?',[userId]);run('DELETE FROM room_members WHERE user_id=?',[userId]);run('DELETE FROM messages WHERE user_id=?',[userId]);run('DELETE FROM voice_notes WHERE sender_id=?',[userId]);run('DELETE FROM votes WHERE user_id=?',[userId]);run('DELETE FROM user_movies WHERE user_id=?',[userId]);run('DELETE FROM community_members WHERE user_id=?',[userId]);run('DELETE FROM watch_sessions WHERE user_id=?',[userId]);run("UPDATE users SET name='Movie Lover',country='Earth',bio='',genres='[\"Sci-Fi\",\"Drama\"]' WHERE id=?",[userId])})}
