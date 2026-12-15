import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';

const work={N:32768,r:8,p:3,maxmem:64*1024*1024};
const dummySalt=randomBytes(16);
let pending=0;
export class PasswordQueueBusy extends Error {}
function derive(password:string,salt:Buffer) {
  if(pending>=4)throw new PasswordQueueBusy();
  pending++;
  return new Promise<Buffer>((resolve,reject)=>{
    scrypt(password,salt,32,work,(error,key)=>{
      pending--;
      if(error)reject(error);
      else resolve(key);
    });
  });
}
export async function hashPassword(password:string) {
  const salt=randomBytes(16);
  const key=await derive(password,salt);
  return 's1:'+salt.toString('hex')+':'+key.toString('hex');
}
export async function verifyPassword(password:string,stored?:string) {
  const parts=stored?.match(/^s1:([0-9a-f]{32}):([0-9a-f]{64})$/);
  const key=await derive(password,parts?Buffer.from(parts[1],'hex'):dummySalt);
  return timingSafeEqual(key,parts?Buffer.from(parts[2],'hex'):Buffer.alloc(32))&&!!parts;
}