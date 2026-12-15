import assert from 'node:assert/strict';
import { browseCatalog, catalogQuery, movieWatchProviders, CatalogUnavailable } from '../backend/integrations/tmdbCatalog.ts';

delete process.env.TMDB_API_KEY;
await assert.rejects(browseCatalog(catalogQuery.parse({})), CatalogUnavailable);
process.env.TMDB_API_KEY='fixture-only';
const film={id:129,title:'Spirited Away',original_language:'ja',genre_ids:[16],poster_path:'/abc.jpg'};
const send=async (url,init)=>{
  assert.equal(new URL(url).hostname,'api.themoviedb.org');
  assert.equal(init.headers.Authorization,'Bearer fixture-only');
  const u=new URL(url);
  if (u.pathname.endsWith('/watch/providers')) return Response.json({results:{IN:{
    link:'https://www.themoviedb.org/movie/129/watch?locale=IN',
    flatrate:[{provider_id:1,provider_name:'Fixture Cinema'}],
  }}});
  if (u.pathname.endsWith('/discover/movie')) {
    assert.equal(u.searchParams.get('with_original_language'),'ja');
    assert.equal(u.searchParams.get('with_genres'),'16');
  } else {
    assert.equal(u.pathname,'/3/search/movie');
    assert.equal(u.searchParams.get('query'),'Spirited Away');
  }
  return Response.json({page:1,total_pages:2,results:[film,{...film,id:100,title:'Unrelated',original_language:'en'}]});
};
for(const query of ['', 'Spirited Away']) {
  const page=await browseCatalog(catalogQuery.parse({anime:'true',query}),send);
  assert.equal(page.films.length,1);
  assert.equal(page.films[0].sourceId,'tmdb:129');
  assert.equal(page.hasMore,true);
}
const where=await movieWatchProviders(129,'in',send);
assert.equal(where.country,'IN');
assert.equal(where.providers.subscription[0].provider_name,'Fixture Cinema');
assert.equal((await movieWatchProviders(129,'JP',send)).providers,null);
console.log('PASS TMDB fixture tests: missing token, anime browse/search, pagination, and region-specific provider links');


const express=(await import('express')).default;
const { once }=await import('node:events');
const { createCatalogRouter }=await import('../backend/routes/catalog.ts');
const app=express();
app.use('/api/catalog',createCatalogRouter(send));
const server=app.listen(0,'127.0.0.1');
try {
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/catalog';
  const get=async(path,status)=>{
    const response=await fetch(base+path,{signal:AbortSignal.timeout(3000)});
    assert.equal(response.status,status,path);
    return response.json();
  };
  assert.equal((await get('/movies?anime=true',200)).films[0].title,'Spirited Away');
  assert.equal((await get('/movies/129/providers?region=in',200)).watchPage,where.watchPage);
  assert.equal((await get('/movies/129/providers?region=JP',200)).providers,null);
  await get('/movies?page=0',400);
  await get('/movies/129/providers?region=IND',400);
  delete process.env.TMDB_API_KEY;
  assert.match((await get('/movies?anime=true',503)).error,/not configured/i);
  console.log('PASS TMDB HTTP catalog routes and honest no-key response');
} finally {
  await new Promise(resolve=>server.close(resolve));
}
