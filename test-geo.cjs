'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('./geo.js');
require('./guilin.js');
const {parse,project,unproject,toGeoJSON,crop}=CWGeo;
const c=CWGuilin;
assert.deepEqual(c.origin,[110.299,25.284]);
assert.equal(c.features.length,390);
assert.equal(new Set(c.features.map(f=>f.id)).size,c.features.length);
assert.equal(c.features.filter(f=>f.type==='road').length,169);
assert.equal(c.features.filter(f=>f.type==='building'&&f.estimatedHeight).length,182);
for(const f of c.features){
  assert.ok(f.points.every(p=>p.length===2&&p.every(Number.isFinite)));
  assert.ok(f.points.length>=(f.closed?3:f.type==='marker'?1:2));
  if(f.closed)assert.equal(new Set(f.points.map(String)).size,f.points.length);
  if(f.type==='road')assert.equal(f.nodeIds.length,f.points.length);
}
const shared=new Map();
for(const f of c.features.filter(f=>f.type==='road'))f.nodeIds.forEach((id,i)=>{
  if(id&&shared.has(id))assert.deepEqual(shared.get(id),f.points[i]);
  if(id)shared.set(id,f.points[i]);
});
const g=toGeoJSON(c),d=parse(JSON.stringify(g),c.origin);
for(const [i,f] of c.features.entries()){
  assert.equal(f.id,d.features[i].id);
  assert.equal(f.type,d.features[i].type);
  assert.deepEqual(f.points,d.features[i].points);
}
const fixture={elements:[
  {type:'node',id:6,lat:20,lon:120},
  {type:'node',id:7,lat:20.02,lon:120.01},
  {type:'way',id:19,tags:{highway:'secondary',lanes:2},nodes:[6,7]},
  {type:'way',id:20,tags:{building:'yes','building:levels':4},geometry:[{lon:120,lat:20},{lon:120,lat:20.001},{lon:120.001,lat:20.001},{lon:120,lat:20}]}
]};
const m=parse(fixture);
assert.equal(m.features[0].width,6.5);
assert.equal(m.features[1].height,12.8);
assert.equal(m.features[1].points.length,3);
assert.equal(crop(m,[119.99,19.99,120.001,20.001]).features[0].nodeIds[1],null);
assert.throws(()=>parse('{"wrong":1}'));
assert.throws(()=>parse({type:'Point',coordinates:[800000,0]}));
assert.throws(()=>parse({type:'LineString',coordinates:[[1,0],[1,0]]}));
assert.throws(()=>parse('<!DOCTYPE html>'));
assert.deepEqual(unproject(project([115.3,20.231],c.origin),c.origin),[115.3,20.231]);
console.log('PASS · 390 feature roundtrips, OSM refs and inline geometry, crop, shared nodes, projections, invalid input');
