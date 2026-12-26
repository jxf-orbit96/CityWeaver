'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
require('./topology.js');
require('./frontage.js');
const {generate}=global.CWFront;
const {conflicts,polyOverlap}=global.CWTopo;
const road=(id,points,width=8)=>({id,type:'road',name:id,points,width,height:0,closed:false});
const street=road('main',[[0,0],[100,0]]);
const build=(features=[street],opts={})=>generate(features,['main'],opts);
const center=({points})=>[0,1].map(k=>points.reduce((s,p)=>s+p[k],0)/points.length);
const rectangle=(id,type,l,t,r,b)=>({id,type,name:id,closed:true,width:0,height:10,points:[[l,t],[r,t],[r,b],[l,b]]});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' vs '+b);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
test('symmetric rows, pitch, dimensions, setbacks and stable input',()=>{
 const snap=structuredClone(street),out=build();
 assert.equal(out.length,12);
 assert.equal(new Set(out.map(f=>f.id)).size,12);
 assert.deepEqual(street,snap);
 for(const [i,f] of out.entries()){
   assert.equal(f.type,'building');assert.equal(f.closed,true);assert.equal(f.height,10);
   assert.equal(f.custom,true);assert.equal(f.width,0);assert.equal(f.frontage.road,street.id);
   assert.ok(f.points.flat().every(Number.isFinite));assert.ok(f.id.startsWith('cw-'));
   const [x,y]=center(f);
   near(x,12.5+15*Math.floor(i/2));near(y,i%2?14:-14);
   near(distance(f.points[0],f.points[1]),12);near(distance(f.points[1],f.points[2]),14)
 }
 assert.deepEqual(conflicts([street,...out]),[]);
 assert.deepEqual(build([street,...out]),[])
});
test('road orientation and reversed direction determine left and right',()=>{
 for(const [dx,dy] of [[100,0],[0,100],[-100,0],[0,-100],[64,-82]]){
   for(const side of ['left','right']){
     const r=road('main',[[0,0],[dx,dy]]);
     const out=build([r],{side,width:8,depth:5,gap:1,height:26,setback:2,limit:3});
     assert.equal(out.length,3);assert.equal(out[0].height,26);
     for(const f of out){
       const [x,y]=center(f);
       near((dx*y-dy*x)/Math.hypot(dx,dy),side==='left'?-8.5:8.5)
     }
     assert.deepEqual(conflicts([r,...out]),[])
   }
 }
});
test('water, parks, existing buildings, side streets, new footprints and access strips stay clear',()=>{
 const others=[
   rectangle('park','park',1,-12,20,-8),rectangle('lake','water',25,-12,30,-8),
   rectangle('house','building',40,-12,45,-8),road('cross',[[58,-45],[58,45]]),
   {...road('canal',[[72,-24],[72,-9]],2),type:'water'},
   rectangle('tiny','building',88,-6,90,-5)
 ];
 const out=build([street,...others]);assert.equal(out.length,5);
 for(const f of out){
   assert.equal(f.frontage.side,'right');
   for(const row of others.filter(el=>el.closed))assert.equal(polyOverlap(f.points,row.points),false)
 }
 assert.deepEqual(conflicts([street,...others,...out]).filter(c=>out.some(f=>[c.a,c.b].includes(f.id))),[])
});
test('segmentation-independent spacing, sharp bends and crossed roads',()=>{
 const r=road('main',[[0,0],[3,0],[4,0],[18,0],[18,0],[100,0]]);
 assert.deepEqual(build([r]).map(center),build().map(center));
 const a=road('a',[[0,0],[90,0],[90,96],[15,106]]);
 const b=road('b',[[30,-50],[30,120]]);
 const out=generate([a,b],['a','b','a']);
 assert.ok(out.length>10);assert.deepEqual(conflicts([a,b,...out]),[])
});
test('limit, missing IDs, invalid settings, short streets, exact fit and zero gaps',()=>{
 assert.equal(build([street],{limit:3}).length,3);
 assert.deepEqual(generate([street],['else']),[]);
 for(const bad of [{gap:-1},{width:0},{depth:NaN},{setback:-2},{limit:0},{height:-1}])assert.deepEqual(build([street],bad),[]);
 assert.deepEqual(build([road('main',[[0,0],[4,2]])]),[]);
 const exact=road('main',[[0,0],[12,0]]);assert.equal(build([exact]).length,2);
 const out=build([street],{width:10,gap:0,setback:0});assert.equal(out.length,20);
 assert.deepEqual(conflicts([street,...out]),[])
});
test('real Guilin streets do not introduce fresh building/road conflicts',{skip:!fs.existsSync(path.resolve(__dirname,'./guilin.js'))},()=>{
 const env=global.window;global.window={};
 require('./guilin.js');
 const features=global.window.CWGuilin.features;
 global.window=env;
 const out=generate(features,features.filter(f=>f.type==='road').map(f=>f.id));
 console.log('Guilin road fill',out.length);
 assert.ok(out.length>0&&out.length<=300);
 const ids=new Set(out.map(f=>f.id));
 assert.deepEqual(conflicts([...features,...out]).filter(v=>ids.has(v.a)||ids.has(v.b)),[]);
 for(const f of features.filter(f=>f.closed&&['park','water'].includes(f.type))){
   for(const b of out)assert.equal(polyOverlap(f.points,b.points),false)
 }
});
test('new buildings round trip through the editor project validator',()=>{
 const script=fs.readFileSync(path.resolve(__dirname,'./core.js'),'utf8');
 const env={addEventListener(){},querySelector(){return {getContext(){return {}}}}};
 const {project,validate}=new Function('window','document',script+'\nreturn {project,validate}')(env,env);
 const p=project('沿街布局',{origin:[110,25],source:'test',features:[street]});
 p.features.push(...build());
 const loaded=validate(JSON.parse(JSON.stringify(p)));
 assert.deepEqual(loaded.features,p.features)
});
