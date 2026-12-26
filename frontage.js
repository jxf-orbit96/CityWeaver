// One row per side of a directed street. Local axes are east, south, in metres.
(function (global){
'use strict';
const EPS=1e-6;
function pathSampler(points){
  const steps=[];
  let length=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(d>EPS){
      steps.push({start:length,end:length+d,a,tx:(b[0]-a[0])/d,ty:(b[1]-a[1])/d});
      length+=d
    }
  }
  function point(t){
    let l=0,r=steps.length-1;
    while(l<r){
      const m=(l+r)>>1;
      if(steps[m].end<t)l=m+1;else r=m
    }
    const {a,start,tx,ty}=steps[l];
    return [a[0]+(t-start)*tx,a[1]+(t-start)*ty]
  }
  return {length,point}
}
function radius(f){return Math.max(.05,(Number(f.width)||6)/2)}
function indexFeatures(fs){
  const {Grid,envelope}=global.CWTopo,grid=new Grid();
  for(const f of fs){
    if(f.type==='building'||f.type==='park'||(f.type==='water'&&f.closed)){
      if(f.points.length>=3)grid.put({f,box:envelope(f.points)});
    }else if(f.type==='road'||f.type==='water'){
      const r=radius(f);
      for(let i=1;i<f.points.length;i++){
        const a=f.points[i-1],b=f.points[i];
        grid.put({a,b,r,f,box:envelope([a,b],r)})
      }
    }
  }
  return grid
}
// Clip a buffered road or channel segment against a rectangle in lot coordinates.
// The square buffer is deliberately conservative near junction corners.
function blockedSegment(row,local,xHalf,yMin,yMax){
  const p=local(row.a),q=local(row.b);
  const lo=[-xHalf-row.r+EPS,yMin-row.r+EPS],hi=[xHalf+row.r-EPS,yMax+row.r-EPS];
  let enter=0,exit=1;
  for(let k=0;k<2;k++){
    const d=q[k]-p[k];
    if(Math.abs(d)<1e-10){
      if(p[k]<lo[k]||p[k]>hi[k])return false
    }else{
      const a=(lo[k]-p[k])/d,b=(hi[k]-p[k])/d;
      enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
      if(enter>exit)return false
    }
  }
  return true
}
function generate(features,ids,options={}){
  const {polyOverlap,envelope}=global.CWTopo;
  const {width,depth,gap,setback,height,side,limit}={
    width:12,depth:14,gap:3,setback:3,height:10,side:'both',limit:300,...options
  };
  if(![width,depth,gap,setback,height,limit].every(Number.isFinite)||
     Math.min(width,depth,height)<=0||Math.min(gap,setback)<0||
     !['left','right','both'].includes(side))return [];
  const cap=Math.min(1000,Math.floor(limit));
  if(cap<1)return [];
  const roads=new Map(features.filter(f=>f.type==='road').map(f=>[f.id,f]));
  const grid=indexFeatures(features),out=[];
  const sides=side==='both'?[-1,1]:[side==='left'?-1:1];
  const half=width/2,pitch=width+gap;
  let attempts=0;
  for(const id of new Set(ids)){
    const road=roads.get(id);
    if(!road)continue;
    const {length,point}=pathSampler(road.points);
    const count=Math.floor((length+gap+EPS)/pitch);
    if(!Number.isSafeInteger(count)||count<1||length<=EPS)continue;
    const start=(length-pitch*(count-1))/2;
    for(let i=0;i<count;i++){
      if(++attempts>30000)return out;
      const t=start+i*pitch;
      const a=point(t-half),b=point(t+half),[x,y]=point(t);
      const chord=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(chord<width*.94||chord<EPS)continue; // leave tight corners open
      const ux=(b[0]-a[0])/chord,uy=(b[1]-a[1])/chord;
      for(const sign of sides){
        const nx=-sign*uy,ny=sign*ux;
        const local=([px,py])=>[(px-x)*ux+(py-y)*uy,(px-x)*nx+(py-y)*ny];
        const world=(u,v)=>[x+u*ux+v*nx,y+u*uy+v*ny];
        const edge=radius(road)+Math.max(0,local(a)[1],local(b)[1]);
        const front=edge+setback,back=front+depth;
        const rect=(w,lo,hi)=>[world(-w,lo),world(w,lo),world(w,hi),world(-w,hi)];
        const footprint=rect(half,front,back);
        const parcel=rect(half,edge,back); // include the strip leading to the street
        const buffer=Math.max(0,gap-EPS),clearance=rect(half+buffer,front-buffer,back+buffer);
        const search=envelope(parcel,buffer);
        let blocked=false;
        for(const row of grid.near(search)){
          if(row.a){
            if(blockedSegment(row,local,half,row.f===road?front:edge,back)){blocked=true;break}
          }else if(polyOverlap(parcel,row.f.points)||
              (row.f.type==='building'&&buffer>0&&polyOverlap(clearance,row.f.points))){
            blocked=true;break
          }
        }
        if(blocked)continue;
        const building={
          id:'cw-'+crypto.randomUUID(),type:'building',name:'建筑 '+String(out.length+1).padStart(3,'0'),
          points:footprint,closed:true,width:0,height,custom:true,
          frontage:{road:id,side:sign===-1?'left':'right',station:t}
        };
        grid.put({f:building,box:envelope(footprint)});
        out.push(building);
        if(out.length>=cap)return out
      }
    }
  }
  return out
}
global.CWFront={generate};
})(typeof window!=='undefined'?window:globalThis);
