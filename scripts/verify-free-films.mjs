import assert from 'node:assert/strict';
import { parseListings } from '../backend/integrations/freeFilms.ts';
const page=(kind='ADS',url='https://www.hotstar.com/in/movies/test',country='IN')=>{
  const values=[
    {objectId:2,objectType:2,content:1,offers:6}, {title:2,originalReleaseYear:3,fullPath:4,posterUrl:5},
    'Test',2024,'/in/movie/test','/poster/123/{profile}/test.{format}',[7],
    {country:8,monetizationType:9,standardWebURL:10,package:11},country,kind,url,{clearName:12},'Test Provider',
    {country:8,monetizationType:9,standardWebURL:14,package:11},'https://www.hotstar.com/unrelated'
  ];
  return '<script id="__NUXT_DATA__">'+JSON.stringify(values)+'</script>';
};
assert.equal(parseListings(page(),'IN')[0].offers.length,1);
assert.equal(parseListings(page('FREE'),'IN')[0].offers[0].ads,false);
for(const html of [page('FLATRATE'),page('BUY'),page('RENT'),page('ADS','https://hotstar.com.invalid/watch'),
  page('FREE','javascript:alert(1)'),page('FREE',undefined,'US')]){
  assert.deepEqual(parseListings(html,'IN')[0].offers,[]);
}
assert.throws(()=>parseListings('<html></html>','IN'));
console.log('PASS free listings match the film, country, free tier and provider host.');
