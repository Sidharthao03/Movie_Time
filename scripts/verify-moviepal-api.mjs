import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { createMoviePalRouter } from '../backend/routes/moviepal.ts';
import { rememberMoviePal } from '../shared/moviepalContext.ts';

process.env.OPENAI_API_KEY='fixture-not-a-real-key';
const seen=[];
const app=express();
app.use(express.json());
app.use('/api/moviepal',createMoviePalRouter(async (query) => {
  seen.push(query);
  return [{ title:'Film reference', url:'https://en.wikipedia.org/wiki/Film', snippet:'Fixture excerpt.' }];
}));
const server=app.listen(0,'127.0.0.1');
try {
  await once(server,'listening');
  const post=async(body)=>{
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/moviepal',{
      method:'POST',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.timeout(3000),body:JSON.stringify(body),
    });
    assert.equal(response.status,200);
    return response.json();
  };
  const history=[{role:'user',content:'I want Hindi horror movies.'},...Array.from(
    {length:16},()=>({role:'assistant',content:'A response much later in the chat.'})
  )];
  const memory=rememberMoviePal(history,[]);
  const next=await post({message:'show me more',memory});
  assert.equal(next.aiConfigured,false);
  assert.equal(next.sources[0].title,'Film reference');
  assert.deepEqual(seen,['Hindi horror films']);
  assert.match((await post({message:'start over',memory})).answer,/preferences cleared/i);
  assert.equal(seen.length,1);
  const catalog=[
    {title:'First fright',genre:'Horror',year:2015,rating:9,description:'A scary sample.'},
    {title:'Second fright',genre:'Horror',year:2016,rating:8,description:'Another scary sample.'},
  ];
  const local=await post({message:'show me more',memory:{genre:'horror'},recentPicks:['First fright'],catalog});
  assert.deepEqual(local.recommendations.map(film=>film.title),['Second fright']);
  assert.equal(seen.length,1,'local picks do not make an outbound search');
  await post({message:'tell me more about it',memory:{title:'Spirited Away'}});
  assert.equal(seen.at(-1),'Spirited Away film');
  console.log('PASS MoviePal HTTP: no paid mode, long-thread memory, reset, fresh picks, and safe lookup terms');
} finally {
  await new Promise(resolve=>server.close(resolve));
}