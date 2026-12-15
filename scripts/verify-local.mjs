import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const files = [
  'verify-home.mjs',
  'verify-free-films.mjs',
  'verify-catalog.mjs',
  'verify-moviepal-context.mjs',
  'verify-moviepal-api.mjs',
  'verify-genre-momentum.mjs',
  'verify-watch-timeline.mjs',
  'verify-room-calls.mjs',
  'verify-room-call-signaling.mjs',
  'verify-social-profiles.mjs',
  'verify-social-api.mjs',
  'verify-room-screening.mjs',
  'verify-core.mjs',
];
const tasks = [
  ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json', '--noEmit'],
  ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.server.json'],
  ...files.map(path=>['--import','tsx','scripts/'+path]),
];
for(const args of tasks){
  const task=spawn(process.execPath,args,{cwd:root,stdio:'inherit',windowsHide:true});
  const [code,signal]=await once(task,'exit');
  if(code!==0){console.error('Verification stopped at '+args.join(' ')+' ('+(signal??code)+')');process.exit(code||1);}
}
console.log('Movie Time local verification passed. No live catalog, production relay, or public deployment was exercised.');
