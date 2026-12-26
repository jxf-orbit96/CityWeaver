// Local coordinates in metres. Keep the same 1 mm identity as CWTopo.prepare.
(function(global){
'use strict';
const key=p=>Math.round(p[0]*1000)+','+Math.round(p[1]*1000);
const yes=x=>x!=null&&!['','no','none','0','false'].includes(String(x).trim().toLowerCase());
function level(v){
 const s=String(v??'').trim();
 return Number.isFinite(Number(s))?String(Number(s)):s;
}
function grade(f){
 const t=f.tags||{},place=f.location??t.location;
 const kind=yes(f.bridge??t.bridge)||place==='overground'?'bridge':
            yes(f.tunnel??t.tunnel)||place==='underground'?'tunnel':
            yes(f.covered??t.covered)?'covered':'surface';
 return JSON.stringify([kind,level(f.layer??t.layer),level(f.level??t.level)]);
}
function shared(fs){
 const all=new Map(),out=[];
 for(const f of fs){
  if(f.type!=='road')continue;
  let last=null;
  f.points.forEach((p,i)=>{
   const k=key(p),prev=last;last=k;
   if(prev===k||i===f.points.length-1&&i>0&&k===key(f.points[0]))return;
   const v=all.get(k);
   if(v){
    if(!v.joined){v.joined=true;out.push({p:v.p,ids:v.ids})}
    if(!v.ids.includes(f.id))v.ids.push(f.id)
   }else all.set(k,{p,ids:[f.id]});
  });
 }
 return out
}
function intersection(s,t){
 const x=t.a[0]-s.a[0],y=t.a[1]-s.a[1];
 const det=s.dx*t.dy-s.dy*t.dx;
 if(Math.abs(det)<=1e-13*s.len*t.len)return null;  // Parallel / coincident
 const u=(x*t.dy-y*t.dx)/det,v=(x*s.dy-y*s.dx)/det;
 if(u< -1e-11||u>1+1e-11||v< -1e-11||v>1+1e-11)return null;
 const p=[s.a[0]+u*s.dx,s.a[1]+u*s.dy];
 // Prefer exact original endpoints (T junctions, shared OSM nodes).
 for(const q of [s.a,s.b,t.a,t.b])if(Math.abs(p[0]-q[0])<1e-8&&Math.abs(p[1]-q[1])<1e-8)return q;
 return p;
}
function blocked(f){
 return !!(f.locked||f.lockPosition||f.lockSize||f.group);
}
function plan(fs,ids=null,options={}){
 const {Grid,envelope}=global.CWTopo;
 const active=ids==null?null:new Set(ids);
 const features=fs.slice(),added=[],skipped=[],result={features,added,skipped};
 if(active&&!active.size)return result;
 const grid=new Grid(),scan=[],sites=new Map(),changes=new Map();
 let order=0;
 fs.forEach((f,i)=>{
  if(f.type!=='road')return;
  const g=grade(f),chosen=!active||active.has(f.id);
  for(let j=1;j<f.points.length;j++){
   const a=f.points[j-1],b=f.points[j],ka=key(a),kb=key(b);
   if(ka===kb)continue;
   const dx=b[0]-a[0],dy=b[1]-a[1];
   const s={i,j,order:order++,f,a,b,ka,kb,g,chosen,dx,dy,len:Math.hypot(dx,dy),box:envelope([a,b])};
   grid.put(s);
   if(chosen)scan.push(s)
  }
 });
 for(const s of scan)for(const t of grid.near(s.box)){
  if(t.chosen&&t.order<=s.order||s.i===t.i&&Math.abs(s.j-t.j)<=1)continue;
  const p=intersection(s,t);if(!p)continue;
  const k=key(p),a=s.ka===k?s.a:s.kb===k?s.b:null,b=t.ka===k?t.a:t.kb===k?t.b:null;
  if(a&&b)continue;
  let site=sites.get(k);
  if(!site){site={p,parts:new Map(),existing:new Set(),candidates:new Set(),ids:new Set(),reasons:new Set()};sites.set(k,site)}
  site.ids.add(s.f.id);site.ids.add(t.f.id);
  if(a||b){site.p=a||b;site.existing.add(a?s.g:t.g)}
  if(s.g!==t.g){site.reasons.add('桥隧或层级不同');continue}
  if(options.lockRoads||blocked(s.f)||blocked(t.f)){
   site.reasons.add(options.lockRoads?'道路图层锁定':s.f.group||t.f.group?'刚性组':'道路锁定');continue
  }
  site.candidates.add(s.g);
  site.parts.set(s,!!a);site.parts.set(t,!!b)
 }
 for(const [k,site] of sites){
  const {p,parts,candidates,existing,ids,reasons}=site;
  // Multiple layers at exactly the same XY cannot be represented as separate
  // junctions by the current topology engine. Do not accidentally merge them.
  if(candidates.size>1||existing.size&&[...existing].some(g=>!candidates.has(g))){
   if(parts.size)reasons.add('多层路口重合');
   parts.clear()
  }
  if(!parts.size){
   skipped.push({p,ids:[...ids],reason:[...reasons].join('、')});
   continue
  }
  const participants=new Set();
  for(const [s,exists] of parts){
   participants.add(s.f.id);
   if(exists)continue;
   if(!changes.has(s.i))changes.set(s.i,new Map());
   const cuts=changes.get(s.i);
   if(!cuts.has(s.j))cuts.set(s.j,[]);
   cuts.get(s.j).push({p,k,along:(p[0]-s.a[0])*s.dx+(p[1]-s.a[1])*s.dy})
  }
  added.push({p,ids:[...participants]});
 }
 for(const [i,cuts] of changes){
  const f=fs[i],points=[],nodeIds=[];
  for(let j=0;j<f.points.length;j++){
   const insert=cuts.get(j);
   if(insert)for(const q of insert.sort((a,b)=>a.along-b.along)){
    points.push(q.p.slice());nodeIds.push(null)
   }
   points.push(f.points[j]);nodeIds.push(f.nodeIds?.[j]??null)
  }
  features[i]={...f,points,nodeIds}
 }
 return result;
}
global.CWJunctions={plan,shared,grade};
})(typeof window!=='undefined'?window:globalThis);
