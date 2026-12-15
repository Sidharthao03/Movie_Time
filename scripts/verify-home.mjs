import assert from 'node:assert/strict';
import {selectFilms} from '../backend/integrations/homeFilms.ts';
const row=(title,year,extra={})=>({title,year,poster:'https://images.justwatch.com/poster/example',page:'movie',offers:[],...extra});
const pool=[
  row('Future',2028,{released:false}),row('Soon',2027,{released:false}),
  row('Soon',2027,{released:false}),row('Old',2022,{released:false}),
  row('No poster',2028,{released:false,poster:''}),row('Uncertain',2028),
  row('Hit',2019,{released:true,score:8.5,votes:240000}),
  row('Niche',2025,{released:true,score:9.5,votes:50}),
  row('Unreleased',2027,{released:true,score:8,votes:270000})
];
const {upcoming,famous}=selectFilms(pool,2026);
assert.deepEqual(upcoming.map(m=>m.title),['Soon','Future']);
assert.deepEqual(famous.map(m=>m.title),['Hit']);
console.log('PASS home collections filter unreleased, dated, duplicated and low-sample titles.');
