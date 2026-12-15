import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const layouts=['../backend/services/genreMomentum.ts','../backend/src/services/genreMomentum.ts','../server/services/genreMomentum.ts'];
const entry=layouts.find(path=>existsSync(new URL(path,import.meta.url)));
assert(entry,'Genre ranking module not found');
const { rankGenre }=await import(entry);

const now=Date.UTC(2026,11,14,10);
const HOUR=3_600_000;
const films=[
  { id:'a', genres:['Horror'], externalRating:{average:6,votes:3000,source:'Fixture rating'} },
  { id:'b', genres:['horror'], externalRating:{average:10,votes:1,source:'Fixture rating'} },
  { id:'c', genres:['Comedy'], externalRating:{average:9,votes:500,source:'Fixture rating'} },
  { id:'d', genres:['Horror'] },
];
const vote=(filmId,memberKey,time=now,kind='vote')=>({filmId,memberKey,time,kind});
const baseline=rankGenre(films,[vote('a','guest-1')],'horror',now);
const duplicated=rankGenre(films,[
  vote('a','guest-1'),vote('a','guest-1',now,'public-room-pick'),
  vote('d','guest-3',now-7*24*HOUR),vote('d','guest-4',now+HOUR),
],'HORROR',now);
assert.deepEqual(duplicated,baseline);
assert.equal(baseline[0].filmId,'a','a current community vote outweighs a one-vote perfect external rating');
assert(baseline.every(result=>result.filmId!=='c'));
assert.equal(baseline.find(row=>row.filmId==='d').externalSource,null);
const newer=rankGenre(films,[vote('a','yesterday',now-120*HOUR),vote('b','now')],'horror',now);
assert.equal(newer[0].filmId,'b','fresh interest outranks older interest');
assert.equal(rankGenre(films,[vote('a','guest-1'),vote('a','guest-2')],'horror',now)[0].uniqueMembers,2);
const seriousRating=[...films,{id:'e',genres:['Horror'],externalRating:{average:8,votes:800,source:'Fixture rating'}}];
assert.equal(rankGenre(seriousRating,[],'horror',now)[0].filmId,'e','larger external samples help cold-start titles');
console.log('PASS genre momentum: unique-member weighting, time decay, cold-start ratings, and genre separation');