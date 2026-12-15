import 'dotenv/config';
import { resolve } from 'node:path';
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Server as SocketServer } from 'socket.io';
import { z } from 'zod';
import { createAccountsRouter } from './routes/accounts';
import { createSocialRouter } from './routes/social';
import { createCatalogRouter } from './routes/catalog';
import { createTrendingRouter } from './routes/trending';
import { createMoviePalRouter } from './routes/moviepal';
import { installRoomCallSignaling } from './realtime/roomCallSignaling';
import { installRoomScreenings } from './realtime/roomScreening';
import { installRoomReactions, reactionChannel } from './realtime/roomReactions';
import { createVoiceNotesRouter } from './routes/roomVoiceNotes';
import { isCatalogConfigured } from './integrations/tmdbCatalog';
import { accountSummary, hashSession, addMessage, addRoomSuggestion, canChat, createRoom, createSessionUser, createWatchSession, getGenreInterestSince, getLeaderboard, getRoom, getState, getUser, initializeStore, isRoomOwner, joinRoom, leaveRoom, resetUserData, sessionUser, setRoomMovie, toggleCommunity, toggleRoomSuggestionVote, toggleVote, updatePreferences, updateProfile } from './persistence/store';

const app = express();
let io: SocketServer;
const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === 'production';
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', isProduction ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ credentials: true, origin(origin, done) {
  if (!origin || allowedOrigins.includes(origin)) return done(null, true);
  return done(new Error('Origin is not allowed'));
} }));
app.use(express.json({ limit: '24kb', strict: true }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'MoviePal is getting a lot of requests. Try again in a minute.' } }));

const cookieName = process.env.MOVIE_TIME_DESKTOP === '1' ? 'mt_desktop_sid' : 'mt_sid';
function cookieValue(header: string | undefined, name: string): string | undefined {
  return header?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}
const cookieOptions={httpOnly:true,sameSite:isProduction?'none' as const:'lax' as const,secure:isProduction,path:'/'};
const setCookie=(res:express.Response,token:string)=>res.cookie(cookieName,token,{...cookieOptions,maxAge:30*86400000});
const readCookie=(req:express.Request)=>cookieValue(req.headers.cookie,cookieName);
app.use('/api/accounts',createAccountsRouter({
  read:readCookie,set:setCookie,clear:res=>res.clearCookie(cookieName,cookieOptions),
  disconnect:token=>io.in('session:'+hashSession(token)).disconnectSockets(true),
}));
app.use('/api', (req,res,next)=>{
  const expected=req.get('X-Movie-Time-User');
  if(expected&&req.method!=='GET'&&req.method!=='HEAD'){
    const token=readCookie(req);
    if(!token||sessionUser(token)!==expected)return res.status(409).json({error:'Your account changed. Reload the page before editing.'});
  }
  next();
});
app.use('/api/social',createSocialRouter(readCookie));
function identify(req: express.Request, res: express.Response): string {
  const token = cookieValue(req.headers.cookie, cookieName);
  const existing = token && sessionUser(token);
  if (existing && token) return existing;
  const fresh = randomBytes(32).toString('base64url');
  const userId = createSessionUser(fresh);
  setCookie(res,fresh);
  return userId;
}
const idSchema = z.string().min(1).max(100);
const movieIdSchema = z.coerce.number().int().min(1).max(20);
const roomInputSchema = z.object({ name: z.string().trim().min(3).max(70), description: z.string().trim().min(1).max(260), genre: z.string().trim().min(1).max(40), privacy: z.enum(['Public', 'Private']), memberLimit: z.number().int().min(2).max(500).default(100), movie: z.string().trim().max(120).optional() });
const profileSchema = z.object({ name: z.string().trim().min(1).max(40), country: z.string().trim().max(60).optional(), bio: z.string().trim().max(240).optional(), genres: z.array(z.string().trim().min(1).max(30)).max(10) });
const preferencesSchema = z.object({ favs: z.array(z.number().int().min(1).max(1000000)).max(200), watchlist: z.array(z.number().int().min(1).max(1000000)).max(200), communitiesJoined: z.array(z.string().max(80)).max(50) });
function badRequest(res: express.Response, message = 'Please check the submitted information.') { return res.status(400).json({ error: message }); }

app.get('/api/state', (req, res) => {
  const userId = identify(req, res);
  return res.set('Cache-Control','no-store').json({ ...getState(userId), user: getUser(userId), sessionType: accountSummary(userId)?'account':'anonymous' });
});
app.post('/api/profile', (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res);
  return res.json({ profile: updateProfile(identify(req, res), parsed.data) });
});
app.post('/api/preferences', (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res);
  return res.json(updatePreferences(identify(req, res), parsed.data));
});
app.post('/api/rooms', (req, res) => {
  const parsed = roomInputSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, 'Room details are invalid. Check the title, genre and description.');
  const userId = identify(req, res);
  const room = createRoom(userId, parsed.data);
  io.emit('room:updated', { roomId: room.id });
  return res.status(201).json({ room, state: getState(userId) });
});
app.get('/api/rooms/:id', (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(404).json({ error: 'Room not found.' });
  const userId = identify(req, res);
  const room = getRoom(userId, req.params.id, typeof req.query.invite === 'string' ? req.query.invite : undefined);
  if (room === 'full') return res.status(409).json({ error: 'This room has reached its member limit.' });
  if (!room) return res.status(404).json({ error: 'Room not found, or its invite link is invalid.' });
  io.emit('room:updated', { roomId: room.id });
  return res.json({ room, state: getState(userId) });
});
app.post('/api/rooms/:id/join', (req, res) => {
  const userId = identify(req, res);
  const joined = joinRoom(userId, req.params.id);
  if (joined !== true) {
    if (joined === 'full') return res.status(409).json({ error: 'This room has reached its member limit.' });
    if (joined === 'not-found') return res.status(404).json({ error: 'Room not found.' });
    return res.status(403).json({ error: 'This room needs a valid invite before you can join.' });
  }
  io.emit('room:updated', { roomId: req.params.id });
  return res.json({ state: getState(userId) });
});
app.delete('/api/rooms/:id/join', (req, res) => {
  const userId = identify(req, res);
  leaveRoom(userId, req.params.id);
  io.emit('room:updated', { roomId: req.params.id });
  return res.json({ state: getState(userId) });
});
app.post('/api/rooms/:id/messages', (req, res) => {
  const parsed = z.object({ message: z.string().trim().min(1).max(1200) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, 'Messages must be between 1 and 1,200 characters.');
  const userId = identify(req, res);
  const message = addMessage(userId, req.params.id, parsed.data.message);
  if (!message) return res.status(403).json({ error: 'Join this room before sending a message.' });
  io.to(`room:${req.params.id}`).emit('room:message', message);
  return res.status(201).json({ message });
});
app.post('/api/rooms/:id/movie', (req, res) => {
  const parsed = z.object({ movie: z.string().trim().min(1).max(120) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res);
  const userId = identify(req, res);
  if (!setRoomMovie(userId, req.params.id, parsed.data.movie)) return res.status(403).json({ error: 'Join the room before choosing its movie.' });
  io.emit('room:updated', { roomId: req.params.id });
  return res.json({ state: getState(userId) });
});
app.post('/api/rooms/:id/suggestions', (req, res) => {
  const parsed = z.object({ movieId: movieIdSchema }).safeParse(req.body);
  if (!parsed.success) return badRequest(res);
  const userId = identify(req, res);
  if (!canChat(userId, req.params.id)) return res.status(403).json({ error: 'Join this room before recommending a movie.' });
  const suggestion = addRoomSuggestion(userId, req.params.id, parsed.data.movieId);
  if (!suggestion) return res.status(404).json({ error: 'Room not found.' });
  io.emit('room:updated', { roomId: req.params.id });
  return res.status(201).json({ suggestion, state: getState(userId) });
});
app.post('/api/rooms/:id/suggestions/:suggestionId/toggle', (req, res) => {
  const userId = identify(req, res);
  if (!canChat(userId, req.params.id)) return res.status(403).json({ error: 'Join this room before voting on suggestions.' });
  const voted = toggleRoomSuggestionVote(userId, req.params.id, req.params.suggestionId);
  if (voted === undefined) return res.status(404).json({ error: 'Suggestion not found.' });
  io.emit('room:updated', { roomId: req.params.id });
  return res.json({ voted, state: getState(userId) });
});
app.get('/api/leaderboards', (req, res) => {
  const period = z.enum(['day', 'week', 'month']).safeParse(req.query.period || 'day');
  if (!period.success) return badRequest(res, 'Choose day, week or month.');
  return res.json(getLeaderboard(identify(req, res), period.data));
});
app.post('/api/votes/:movieId/toggle', (req, res) => {
  const movieId = movieIdSchema.safeParse(req.params.movieId);
  if (!movieId.success) return badRequest(res);
  const period = z.enum(['day', 'week', 'month']).safeParse(req.query.period || 'day');
  if (!period.success) return badRequest(res, 'Choose day, week or month.');
  const voted = toggleVote(identify(req, res), movieId.data, period.data);
  io.emit('leaderboard:updated', { period: period.data });
  return res.json({ voted });
});
app.post('/api/communities/:name/toggle', (req, res) => {
  const name = decodeURIComponent(req.params.name);
  const joined = toggleCommunity(identify(req, res), name);
  if (joined === undefined) return res.status(404).json({ error: 'Community not found.' });
  return res.json({ joined });
});
app.post('/api/watch-sessions', (req, res) => {
  const parsed = z.object({ roomId: z.string().min(1).max(100), movieId: movieIdSchema, date: z.string().trim().min(1).max(80) }).safeParse(req.body);
  if (!parsed.success) return badRequest(res);
  const session = createWatchSession(identify(req, res), parsed.data);
  if (!session) return res.status(403).json({ error: 'Join the selected room before creating a watch session.' });
  io.emit('room:updated', { roomId: parsed.data.roomId });
  return res.status(201).json({ session });
});
app.post('/api/reset-demo', (req, res) => {
  const userId = identify(req, res);
  if(accountSummary(userId))return res.status(403).json({error:'Reset demo data is only available to guests.'});
  resetUserData(userId);
  return res.set('Cache-Control','no-store').json({ ...getState(userId), user: getUser(userId), sessionType: accountSummary(userId)?'account':'anonymous' });
});

app.use('/api/rooms/:roomId/voice-notes',createVoiceNotesRouter(readCookie,roomId=>{
  for(const id of io.sockets.adapter.rooms.get(reactionChannel(roomId))??[]){
    const socket=io.sockets.sockets.get(id);
    const userId=socket?.data.userId;
    if(socket&&typeof userId==='string'&&canChat(userId,roomId))socket.emit('voice-notes:changed',{roomId});
  }
}));
app.get('/api/health', (_req, res) => res.json({ ok: true, aiConfigured: false, tmdbConfigured: isCatalogConfigured() }));
app.use('/api/moviepal', createMoviePalRouter());
app.use('/api/catalog', createCatalogRouter());
app.use('/api/trending', createTrendingRouter(getGenreInterestSince));

if (process.env.MOVIE_TIME_DESKTOP === '1') {
  const webRoot = resolve('dist');
  app.use(express.static(webRoot));
  app.get(/^\/(?!api(?:\/|$)).*/, (req,res,next) => {
    if (!req.accepts('html')) return next();
    res.sendFile(resolve(webRoot,'index.html'));
  });
}

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const type = typeof error === 'object' && error !== null && 'type' in error ? String((error as { type: unknown }).type) : '';
  if (type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
  if (error instanceof SyntaxError || type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
  if (error instanceof Error && error.message === 'Origin is not allowed') return res.status(403).json({ error: 'This app origin is not allowed.' });
  console.error('MoviePal API error:', error instanceof Error ? error.message : 'unknown');
  return res.status(500).json({ error: 'MoviePal hit a server error. Please try again.' });
});

async function start() {
  await initializeStore();
  const server = createServer(app);
  io = new SocketServer(server, { cors: { credentials: true, origin: allowedOrigins }, path: '/socket.io', allowRequest:(req,cb)=>cb(null,!req.headers.origin||allowedOrigins.includes(req.headers.origin)) });
  io.use((socket, next) => {
    const token = cookieValue(socket.handshake.headers.cookie, cookieName);
    const userId = token ? sessionUser(token) : undefined;
    if (!userId || !token) return next(new Error('A Movie Time browser session is required.'));
    socket.data.sessionKey=hashSession(token);
    socket.data.userId = userId;
    return next();
  });
  installRoomCallSignaling(io, (roomId, userId) => canChat(userId, roomId));
  installRoomScreenings(io, (roomId, userId) => canChat(userId, roomId), (roomId, userId) => isRoomOwner(userId, roomId));
  installRoomReactions(io, (roomId,userId)=>canChat(userId,roomId), userId=>getUser(userId)?.name);
  io.on('connection', (socket) => {
    void socket.join('session:'+socket.data.sessionKey);
    socket.on('room:join', (roomId: unknown, acknowledge?: (result: { ok: boolean; error?: string }) => void) => {
      if (typeof roomId !== 'string' || !canChat(socket.data.userId as string, roomId)) {
        acknowledge?.({ ok: false, error: 'Join this room before opening its live chat.' });
        return;
      }
      socket.join(`room:${roomId}`);
      acknowledge?.({ ok: true });
    });
  });
  server.listen(port, process.env.MOVIE_TIME_DESKTOP === '1' ? '127.0.0.1' : undefined, () => console.log(`Movie Time API listening on http://localhost:${port}${isProduction ? ' (production)' : ''}`));
}
start().catch((error) => {
  console.error('Movie Time could not start:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
