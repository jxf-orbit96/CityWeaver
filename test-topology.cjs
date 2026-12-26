'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('./topology.js');
const {prepare,move,resize,brush,conflicts,resolve}=global.CWTopo;
const road=(id,points,opt={})=>({id,type:'road',width:6,points,...opt});
const home=(id,x,y,opt={})=>({id,type:'building',points:[[x-4,y-3],[x+4,y-3],[x+4,y+3],[x-4,y+3]],...opt});
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' is not '+y);
const point=(p,q)=>p.forEach((v,i)=>close(v,q[i]));
const length=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const shape=(a,b)=>a.points.forEach((p,i)=>a.points.forEach((q,j)=>close(length(p,q),length(b.points[i],b.points[j]))));
const street=road('street',[[0,0],[100,0]]);
const corner=road('corner',[[100,0],[100,60]]);
const home1=home('a',50,10);
test('whole road translates its frontage, not distant buildings. Repeated move is absolute and pure',()=>{
 const fs=[street,home1,home('b',10,70),corner],snap=structuredClone(fs),ctx=prepare(fs);
 const a=move(ctx,['street'],8,9),b=move(ctx,['street'],7,15);
 point(a[1].points[0],[54,16]);point(b[1].points[0],[53,22]);
 point(a[3].points[0],[108,9]);assert.deepEqual(a[2],fs[2]);assert.deepEqual(fs,snap)
});
test('dragging intersection rotates and repositions the building without stretching it',()=>{
 const fs=[street,corner,home1],a=move(prepare(fs),['street'],0,50,1);
 point(a[0].points[0],[0,0]);point(a[0].points[1],[100,50]);point(a[1].points[0],[100,50]);
 shape(a[2],home1);close((a[2].points[1][1]-a[2].points[0][1])/(a[2].points[1][0]-a[2].points[0][0]),.5);
 const b=move(prepare([street,{...home1,lockRotation:true}]),['street'],0,50,1);
 close(b[1].points[1][1],b[1].points[0][1]);
});
test('locks, radius, follow and strength',()=>{
 const fs=[street,{...home1,locked:true},{...corner,locked:true}];
 const a=move(prepare(fs),['street'],7,7);
 point(a[0].points[1],[100,0]); point(a[0].points[0],[7,7]);assert.deepEqual(a.slice(1),fs.slice(1));
 for(const opts of [{radius:4},{strength:0},{follow:false}])assert.deepEqual(move(prepare([street,home1],opts),['street'],1,2)[1],home1);
 point(move(prepare([street,home1],{strength:.5}),['street'],2,2)[1].points[0],[47,8]);
});
test('grouped buildings stay rigid during translations, rotations, resize and brush',()=>{
 const fs=[street,{...home1,group:'x'},home('b',75,20,{group:'x'})],ctx=prepare(fs);
 const results=[move(ctx,['street'],14,-19,0),move(ctx,['a'],3,4),resize(ctx,['street','a'],.5,.8,[0,0]),brush(ctx,[40,10],20,8)];
 for(const a of results){
   shape(a[1],fs[1]);shape(a[2],fs[2]);close(length(a[1].points[0],a[2].points[1]),length(fs[1].points[0],fs[2].points[1]))
 }
 point(results[1][2].points[0],[74,21]);point(results[2][0].points[1],[50,0]);
});
test('water moves nearby roads and houses only once',()=>{
 const fs=[road('river',[[0,-5],[100,-5]],{type:'water'}),street,home1];
 const a=move(prepare(fs),['river'],0,10);
 point(a[1].points[0],[0,10]);point(a[2].points[0],[46,17]);
 assert.deepEqual(move(prepare(fs,{water:false}),['river'],0,10).slice(1),fs.slice(1))
});
test('conflicts include shared interior, identical footprint, reversal, exclusion of party walls',()=>{
 const b=home('b',58,10);
 assert.deepEqual(conflicts([home1,b]),[]);
 for(const [x,y] of [[50,10],[57.5,10],[56,13],[50,14.5]]){
   const b=home('b',x,y);assert.equal(conflicts([home1,b]).length,1);
   b.points.reverse();assert.equal(conflicts([home1,b]).length,1)
 }
 const L={...home1,points:[[0,0],[20,0],[20,5],[5,5],[5,20],[0,20]]};
 assert.deepEqual(conflicts([L,home('b',12,12)]),[]);
 assert.equal(conflicts([L,home('b',8,12)]).length,1)
});
test('road buffers, junctions, bridges, tunnels, invalid polygons',()=>{
 const b=home('b',25,5.99);
 assert.equal(conflicts([street,b]).length,1);
 assert.equal(conflicts([street,home('b',25,6)]).length,0);
 for(const tags of [{bridge:'yes'},{tunnel:'yes'},{layer:'-1'}])assert.deepEqual(conflicts([{...street,tags},b]),[]);
 const x={...home1,points:[[0,0],[2,2],[0,2],[2,0]]};
 assert.deepEqual(conflicts([x]),[{a:'a',b:'a',kind:'自交'}])
});
test('resolution only moves eligible buildings, respects maxDistance, avoids new clashes, never shrinks',()=>{
 const a=home('a',30,4),b=home('b',32,4,{locked:true}),fs=[street,a,b];
 const result=resolve(fs,['a']);
 assert.deepEqual(result[0],street);assert.deepEqual(result[2],b);shape(result[1],a);
 assert.deepEqual(conflicts(result),[{a:'b',b:'street',kind:'建筑占道'}]);
 assert.deepEqual(resolve(fs,['b']),fs);assert.deepEqual(resolve(fs,[],{maxDistance:1}),fs)
});
test('district scale stress: 2,000 buildings, 100 road segments, repeated drags',()=>{
 const fs=[];
 for(let i=0;i<50;i++){
   fs.push(road('lane'+i,[[0,30*i],[300,30*i],[600,30*i]]));
   for(let j=0;j<40;j++)fs.push(home(i+'-'+j,10+j*14,30*i+10))
 }
 let t=performance.now();
 const ctx=prepare(fs),start=performance.now();
 for(let i=0;i<60;i++)shape(move(ctx,['lane5'],0,i*.2,1)[210],fs[210]);
 const end=performance.now();assert.deepEqual(conflicts(fs),[]);
 console.log('prepare',Math.round(start-t),'ms, drag',((end-start)/60).toFixed(2),'ms, conflicts',Math.round(performance.now()-end),'ms')
});
test('connected rigid roads and their buildings translate as one, even with brush or region resize',()=>{
 const fs=[{...street,group:'A'},{...corner,group:'B'},home('a',20,20,{group:'A'}),home('b',110,40,{group:'B'})];
 const ctx=prepare(fs);
 for(const result of [brush(ctx,[40,20],6,1),resize(ctx,['street','corner'],.1,.2,[0,0]),move(ctx,['street'],8,-3)]){
   point(result[0].points[1],result[1].points[0]);
   const shift=result[0].points[0];
   for(let i=0;i<fs.length;i++)fs[i].points.forEach((p,j)=>point(result[i].points[j],[p[0]+shift[0],p[1]+shift[1]]))
 }
});
test('real sample preserves every building shape and clearances improve after a resolution pass',{skip:!require('node:fs').existsSync(__dirname+'/./guilin.js')},()=>{
 global.window={};require('./guilin.js');
 const fs=global.window.CWGuilin.features,ctx=prepare(fs);
 const frontage=ctx.units.find(u=>u.front);assert.ok(frontage);
 const lane=fs[frontage.front.i],a=move(ctx,[lane.id],5,-3),b=resolve(a);
 assert.notDeepEqual(a[frontage.members[0]].points,fs[frontage.members[0]].points);
 fs.forEach((f,i)=>{if(f.type==='building'){shape(a[i],f);shape(b[i],f)}});
 const n1=conflicts(a).length,n2=conflicts(b).length;
 console.log('Guilin moved',lane.id,'conflicts',n1,'->',n2);assert.ok(n1>=n2)
});
