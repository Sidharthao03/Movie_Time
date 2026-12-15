import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const url='http://127.0.0.1:5185';
const isReady=async()=> {
  try {
    const result=await fetch(url+'/api/health',{signal:AbortSignal.timeout(800)});
    const health=await result.json();
    return health.ok && 'tmdbConfigured' in health;
  } catch { return false; }
};
if(!await isReady()){
  Object.assign(process.env,{
    PORT:'5185',CORS_ORIGIN:url,MOVIE_TIME_DESKTOP:'1',
    DATA_DIR:join(process.env.LOCALAPPDATA,'Movie Time','data')
  });
  await import('../backend/index.ts');
  for(let n=0;n<45&&!await isReady();n++) await wait(230);
  if(!await isReady())throw new Error('Movie Time could not start. Check port 5185.');
}
console.log('Movie Time is ready at '+url+'  Keep this window open while using the app.');
if(!process.argv.includes('--no-open')) spawn('explorer.exe',[url],{detached:true,stdio:'ignore'}).unref();
