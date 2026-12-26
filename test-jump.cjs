'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('./topology');
require('./jump');
require('./guilin');
const {analyze,route}=CWJump;
const roof=(id,x,y=0,h=10,w=10,d=10)=>({id,type:'building',height:h,points:[[x,y],[x+w,y],[x+w,y+d],[x,y+d]]});
const a=roof('a',0),b=roof('b',15,0,13),c=roof('c',30,0,13),d=roof('d',80),road={type:'road',id:'e',points:[[1,2],[3,4]]};
const fs=[a,b,c,d,road],before=structuredClone(fs);
const g=analyze(fs);
assert.deepEqual(fs,before);
assert.deepEqual(g.isolated,['d']);
assert.equal(g.links.length,2);
assert.deepEqual(g.links[0],{a:'a',b:'b',p:[10,5],q:[15,5],distance:5,ab:false,ba:true});
assert.deepEqual(route(g,'a','c'),[]);
assert.deepEqual(route(g,'c','a'),['c','b','a']);
assert.deepEqual(route(g,'c','d'),[]);
assert.deepEqual(route(g,'d','d'),['d']);
assert.deepEqual(route(g,'x','x'),[]);
assert.deepEqual(route(analyze(fs,{climb:3}),'a','c'),['a','b','c']);
assert.equal(analyze(fs,{jump:4.999}).links.length,0);
assert.equal(analyze([a,b],{drop:2}).links.length,0);
assert.equal(analyze([a,roof('b',10)],{jump:0}).links.length,1); // shared wall
assert.equal(analyze([a,roof('b',10,10)]).links.length,0); // corner only
assert.equal(analyze([a,roof('b',9)]).links.length,0);
assert.equal(analyze([a,roof('b',2,2,10,2,2)]).links.length,0);
assert.equal(analyze([a,roof('b',0)]).links.length,0);
assert.equal(analyze([a,roof('b',13,14)]).links[0].distance,5); // diagonal
const blocker=(x,h)=>analyze([a,b,roof('wall',x,-1,h,1,12)]).links.some(s=>s.a==='a'&&s.b==='b');
assert.equal(blocker(12,20),false);
assert.equal(blocker(12,8),true);
assert.equal(blocker(11,11),false); // early segment reaches only 10.6 m
assert.equal(blocker(13,11),true);
const concave={id:'L',type:'building',height:10,points:[[0,0],[20,0],[20,5],[5,5],[5,20],[0,20]]};
assert.equal(analyze([concave,roof('b',7,7)]).links[0].distance,2);
const map=analyze(CWGuilin.features);
assert.ok(map.links.length>0&&map.isolated.length>0);
const many=Array.from({length:2500},(_,i)=>roof(i,14*(i%50),14*Math.floor(i/50)));
console.time('2500 buildings');
const grid=analyze(many);
console.timeEnd('2500 buildings');
assert.equal(grid.links.length,4900);
assert.equal(route(grid,0,2499).length,99);
console.log('PASS · distance, vertical constraints, direction, blockers, overlaps, concave walls, isolation, BFS, scale, Guilin '+map.links.length+' links / '+map.isolated.length+' isolated');
