// Flat-roof planning hints in local metres. This is not a character physics simulation.
(function(global){
'use strict';
const eps=1e-7;
const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
const dot=(p,a,b)=>(p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]);
const sq=(p,q)=>(p[0]-q[0])**2+(p[1]-q[1])**2;
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const along=(p,a,b)=>dot(p,a,b)/(sq(a,b)||1);
const foot=(p,a,b)=>lerp(a,b,Math.max(0,Math.min(1,along(p,a,b))));
const limit=(v,d)=>Number.isFinite(+v)?Math.max(0,+v):d;
const apart=(a,b)=>a[0]>b[2]||b[0]>a[2]||a[1]>b[3]||b[1]>a[3];
function within(p,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1]))inside=!inside;
  }
  return inside;
}
function intersects(p,q,ring){
  if(within(p,ring)||within(q,ring))return true;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const c=ring[j],d=ring[i];
    if(Math.max(p[0],q[0])<Math.min(c[0],d[0])||Math.min(p[0],q[0])>Math.max(c[0],d[0])||
       Math.max(p[1],q[1])<Math.min(c[1],d[1])||Math.min(p[1],q[1])>Math.max(c[1],d[1]))continue;
    if(cross(p,q,c)*cross(p,q,d)<=eps*eps&&cross(c,d,p)*cross(c,d,q)<=eps*eps)return true;
  }
  return false;
}
// Compare a blocker with the straight segment's local height, not just the higher endpoint.
function blocked(p,q,a,b,nearby){
  for(const r of nearby){
    if(r===a||r===b||r.h<=Math.min(a.h,b.h)+eps)continue;
    const [l,t,right,bottom]=r.box;
    if(Math.max(p[0],q[0])<l||Math.min(p[0],q[0])>right||Math.max(p[1],q[1])<t||Math.min(p[1],q[1])>bottom)continue;
    let from=p,to=q;
    if(r.h<Math.max(a.h,b.h)){
      const edge=lerp(p,q,(r.h-a.h)/(b.h-a.h));
      if(b.h>a.h)to=edge;else from=edge;
    }
    if(intersects(from,to,r.points))return true;
  }
  return false;
}
// For disjoint footprints a shortest segment joins a vertex and an edge.
// Parallel facades also have interior choices; prefer a central landing over a corner.
function closest(a,b,jump,nearby){
  const A=a.points,B=b.points;
  let best=jump*jump,options=[];
  function offer(p,q,span=0){
    const d=sq(p,q);
    if(d>best+eps)return;
    if(d<best-eps){best=d;options=[]}
    options.push({p,q,span});
  }
  for(let i=0;i<A.length;i++){
    const p=A[i],r=A[(i+1)%A.length];
    for(let j=0;j<B.length;j++){
      const q=B[j],s=B[(j+1)%B.length];
      offer(p,foot(p,q,s));offer(foot(q,p,r),q);
      if(Math.abs(cross(p,r,s)-cross(p,r,q))>eps)continue;
      const t=along(q,p,r),u=along(s,p,r);
      const low=Math.max(0,Math.min(t,u)),high=Math.min(1,Math.max(t,u));
      if(high<=low+eps)continue;
      const m=lerp(p,r,(low+high)/2);
      offer(m,foot(m,q,s),(high-low)*Math.sqrt(sq(p,r)));
    }
  }
  options.sort((a,b)=>b.span-a.span);
  for(const {p,q,span} of options){
    const distance=Math.sqrt(sq(p,q));
    // A shared wall can be crossed; two buildings meeting only at one corner cannot.
    if(distance>jump+eps||(distance<eps&&span<eps))continue;
    if(!blocked(p,q,a,b,nearby))return {p:p.slice(),q:q.slice(),distance};
  }
  return null;
}
function analyze(features,options={}){
  const {Grid,polyOverlap,invalid,envelope}=global.CWTopo;
  const jump=limit(options.jump,5),climb=limit(options.climb,1.6),drop=limit(options.drop,5);
  const grid=new Grid(),remaining=new Set(),links=[];
  for(const f of features){
    if(f.type!=='building')continue;
    remaining.add(f.id);
    if(invalid(f))continue;
    grid.put({i:grid.rows.size,id:f.id,h:limit(f.height,9.6),points:f.points,box:envelope(f.points)});
  }
  for(const a of grid.rows){
    const [l,t,r,bottom]=a.box;
    const nearby=grid.near([l-jump,t-jump,r+jump,bottom+jump]);
    for(const b of nearby){
      if(b.i<=a.i||b.id===a.id)continue;
      const dh=b.h-a.h,ab=dh<=climb+eps&&dh>=-drop-eps,ba=-dh<=climb+eps&&dh<=drop+eps;
      if(!ab&&!ba)continue;
      if(!apart(a.box,b.box)&&polyOverlap(a.points,b.points))continue;
      const segment=closest(a,b,jump,nearby);
      if(!segment)continue;
      links.push({a:a.id,b:b.id,...segment,ab,ba});
      remaining.delete(a.id);remaining.delete(b.id);
    }
  }
  return {links,isolated:[...remaining]};
}
function route(result,startId,endId){
  const ad=new Map();
  for(const id of result.isolated||[])ad.set(id,[]);
  for(const {a,b,ab,ba} of result.links){
    if(!ad.has(a))ad.set(a,[]);
    if(!ad.has(b))ad.set(b,[]);
    if(ab)ad.get(a).push(b);
    if(ba)ad.get(b).push(a);
  }
  if(!ad.has(startId)||!ad.has(endId))return [];
  const parents=new Map([[startId,null]]),queue=[startId];
  for(let i=0;i<queue.length;i++){
    const here=queue[i];
    if(here===endId){
      const path=[];
      for(let id=here;id!=null;id=parents.get(id))path.push(id);
      return path.reverse();
    }
    for(const next of ad.get(here))if(!parents.has(next)){
      parents.set(next,here);queue.push(next);
    }
  }
  return [];
}
global.CWJump={analyze,route};
})(typeof window!=='undefined'?window:globalThis);
