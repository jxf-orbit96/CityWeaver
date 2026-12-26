// CityWeaver | geometry in local metres. Operations do not mutate their inputs.
(function (global) {
'use strict';
const EPS = 1e-7;
const clamp = x => Math.min(1,Math.max(0,x));
const falloff = x => 1 - clamp(x)**2*(3-2*clamp(x));
const add = (p,x,y)=>[p[0]+x,p[1]+y];
const dist2 = (a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const cross = (a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area = p=>p.reduce((sum,q,i)=>sum+cross(p[0],q,p[(i+1)%p.length]),0)*.5;
const closed = f=>f.type==='building'||(f.type!=='road'&&!!f.closed);
const envelope = (p,pad=0)=>{
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  for(const [x,y] of p){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}
  return [a-pad,b-pad,c+pad,d+pad];
};
const mid = ([l,t,r,b])=>[(l+r)/2,(t+b)/2];
const overlaps = (a,b)=>a[0]<=b[2]&&a[1]<=b[3]&&a[2]>=b[0]&&a[3]>=b[1];
const key = p=>Math.round(p[0]*1000)+','+Math.round(p[1]*1000);
const lerp = (a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const project = (p,a,b)=>clamp(((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/(dist2(a,b)||1));
const segDist = (p,a,b)=>dist2(p,lerp(a,b,project(p,a,b)));
const turn = (p,c,a)=>[
  c[0]+(p[0]-c[0])*Math.cos(a)-(p[1]-c[1])*Math.sin(a),
  c[1]+(p[0]-c[0])*Math.sin(a)+(p[1]-c[1])*Math.cos(a)
];
function edges(f,fn){
  const p=f.points;
  for(let i=0;i<p.length-(closed(f)?0:1);i++) fn(p[i],p[(i+1)%p.length],i,(i+1)%p.length);
}
// A bounded grid avoids exploding memory for imported features spanning many km.
class Grid{
  constructor(){this.bins=new Map();this.large=new Set();this.rows=new Set()}
  cells(box){
    const [l,t,r,b]=box.map(x=>Math.floor(x/48));
    if(![l,t,r,b].every(Number.isSafeInteger)||(r-l+1)*(b-t+1)>1024)return null;
    const keys=[];
    for(let x=l;x<=r;x++)for(let y=t;y<=b;y++)keys.push(x+':'+y);
    return keys
  }
  put(row){
    this.rows.add(row);
    const keys=this.cells(row.box);
    if(!keys)this.large.add(row);
    else for(const k of keys){
      if (!this.bins.has(k))this.bins.set(k,new Set());
      this.bins.get(k).add(row)
    }
    return row
  }
  remove(row){
    this.rows.delete(row); this.large.delete(row);
    for(const k of this.cells(row.box)||[])this.bins.get(k)?.delete(row)
  }
  near(box){
    const keys=this.cells(box), rows=new Set();
    const scan=group=>{for(const row of group)if(overlaps(row.box,box))rows.add(row)};
    if(!keys)scan(this.rows);
    else{scan(this.large);for(const k of keys)if(this.bins.has(k))scan(this.bins.get(k))}
    return rows
  }
}
function groups(fs){
  const byName=new Map(),initial=[],byId=new Map();
  fs.forEach((f,i)=>{
    let unit=f.group?byName.get(f.group):null;
    if(!unit){unit={members:[]};initial.push(unit);if(f.group)byName.set(f.group,unit)}
    unit.members.push(i)
  });
  // Rigid road groups attached at one or more intersections form a rigid
  // assembly for translation. Never bend the second group at the shared node.
  const links=new Map();
  function root(u){
    let r=u;
    while(r.parent)r=r.parent;
    while(u.parent){const next=u.parent;u.parent=r;u=next}
    return r
  }
  for(const u of initial){
    if(u.members.length===1&&!fs[u.members[0]].lockSize)continue;
    for(const i of u.members)if(fs[i].type==='road')for(const p of fs[i].points){
      const k=key(p);
      if(!links.has(k)){links.set(k,u);continue}
      const a=root(u),b=root(links.get(k));
      if(a!==b)a.parent=b
    }
  }
  const units=initial.filter(u=>!u.parent);
  for(const u of initial)if(u.parent){
    const r=root(u);
    for(const i of u.members)r.members.push(i)
  }
  for(const u of units){
    const members=u.members.map(i=>fs[i]);
    for(const f of members)byId.set(f.id,u);
    u.center=mid(envelope(members.flatMap(f=>f.points)));
    u.locked=members.some(f=>f.locked||f.lockPosition);
    u.rigid=members.length>1||members.some(f=>f.lockSize||f.type==='building'||f.type==='marker');
    u.rotate=!members.some(f=>f.lockRotation);
    u.road=members.some(f=>f.type==='road');
    u.water=members.some(f=>f.type==='water');
    u.houses=members.some(f=>f.type==='building')
  }
  return {units,byId}
}
function prepare(features,options={}){
  const o={follow:true,radius:55,rotate:true,water:true,strength:1,...options};
  const {units,byId}=groups(features),roads=new Grid(),rivers=new Grid(),nodes=new Map();
  features.forEach((f,i)=>{
    if(f.type!=='road'&&f.type!=='water')return;
    const grid=f.type==='road'?roads:rivers;
    edges(f,(a,b,j,k)=>{if(dist2(a,b)>EPS)grid.put({i,j,k,a,b,box:envelope([a,b])})});
    if(f.type!=='road')return;
    const u=byId.get(f.id);
    f.points.forEach((p,j)=>{
      const id=key(p);
      if(!nodes.has(id))nodes.set(id,[]);
      nodes.get(id).push({i,j,u})
    })
  });
  const junctions=Array.from(nodes.values()).filter(j=>j.length>1);
  // A rigid group tied to a fixed intersection cannot rotate or translate freely.
  for(const node of junctions)if(node.some(v=>v.u.locked)){
    for(const {u} of node)if(u.rigid)u.locked=true
  }
  function anchor(p,index){
    if(!o.follow||!index.rows.size||!(o.radius>0))return null;
    let result=null,best=o.radius**2;
    for(const s of index.near(envelope([p],o.radius))){
      const t=project(p,s.a,s.b),q=lerp(s.a,s.b,t),d=dist2(p,q);
      if(d<best){
        best=d;
        const weight=clamp(o.strength)*falloff((Math.sqrt(d)/o.radius-.7)/.3);
        result={...s,t,q,weight}
      }
    }
    return result
  }
  for(const u of units)if(!u.locked&&o.follow){
    if(u.houses&&!u.road&&!u.water)u.front=anchor(u.center,roads);
    if(o.water&&!u.water&&(u.houses||u.road)){
      if(u.rigid)u.bank=anchor(u.center,rivers);
      else u.banks=features[u.members[0]].points.map(p=>anchor(p,rivers))
    }
  }
  return {features,o,units,byId,junctions}
}
function displacement(anchor,out,rotate,center){
  if(!anchor)return null;
  const {i,j,k,t,a,b,q,weight}=anchor,p=out[i].points,A=p[j],B=p[k];
  if(!weight||dist2(a,A)+dist2(b,B)<EPS*EPS)return null;
  const v=lerp(A,B,t);
  const delta=Math.atan2(B[1]-A[1],B[0]-A[0])-Math.atan2(b[1]-a[1],b[0]-a[0]);
  const angle=dist2(A,B)>EPS?Math.atan2(Math.sin(delta),Math.cos(delta))*weight:0;
  const rotated=turn(center,q,angle);
  return {dx:(v[0]-q[0])*weight+rotated[0]-center[0],dy:(v[1]-q[1])*weight+rotated[1]-center[1],angle:rotate?angle:0}
}
function transform(ctx,ids,map,vertex,brushMode=false){
  const {features:fs,units,byId,junctions,o}=ctx;
  const out=fs.slice(), selected=new Set(brushMode?units:ids.map(id=>byId.get(id)).filter(Boolean));
  const rewrite=(i,points)=>{
    const f=fs[i];
    if(points.some((p,j)=>dist2(f.points[j],p)>1e-16))out[i]={...f,points};
    else out[i]=f
  };
  const translate=(u,d)=>{
    if(!d)return;
    for(const i of u.members)rewrite(i,fs[i].points.map(p=>add(d.angle?turn(p,u.center,d.angle):p,d.dx,d.dy)))
  };
  for(const u of selected){
    if(u.locked)continue;
    if(vertex!=null){
      if(u.members.length!==1)continue;
      const i=u.members[0],f=fs[i];
      if(f.lockSize||!f.points[vertex])continue;
      rewrite(i,f.points.map((p,j)=>j===vertex?map(p):p));
    }else if(u.rigid){
      const c=u.center,n=map(c);
      translate(u,{dx:n[0]-c[0],dy:n[1]-c[1]})
    }else{
      const i=u.members[0];
      rewrite(i,fs[i].points.map(p=>map(p)))
    }
  }
  if(!brushMode&&o.follow&&o.water){
    for(const u of units)if(u.road&&!u.locked&&!selected.has(u)){
      if(u.rigid)translate(u,displacement(u.bank,out,o.rotate&&u.rotate,u.center));
      else if(u.banks){
        const i=u.members[0];
        rewrite(i,fs[i].points.map((p,j)=>{
          const d=displacement(u.banks[j],out,false,p);
          return d?add(p,d.dx,d.dy):p
        }))
      }
    }
  }
  // Grouped roads and locked roads win at shared intersections.
  for(const node of junctions){
    const fixed=node.find(v=>v.u.locked);
    const moved=v=>dist2(fs[v.i].points[v.j],out[v.i].points[v.j])>1e-16;
    const chosen=fixed||node.find(v=>v.u.rigid)||node.find(v=>selected.has(v.u)&&moved(v))||node.find(moved);
    if(!chosen)continue;
    const target=out[chosen.i].points[chosen.j];
    for(const {i,j,u} of node){
      if(u.locked||dist2(out[i].points[j],target)<1e-16)continue;
      if(out[i]===fs[i])out[i]={...fs[i],points:fs[i].points.slice()};
      out[i].points[j]=target.slice()
    }
  }
  if(!brushMode&&o.follow){
    for(const u of units)if(!u.locked&&!u.road&&!u.water&&u.houses&&!selected.has(u)){
      const d=displacement(u.front,out,o.rotate&&u.rotate,u.center)||displacement(u.bank,out,o.rotate&&u.rotate,u.center);
      translate(u,d)
    }
  }
  return out
}
function move(ctx,ids,dx,dy,vertex=null){
  return transform(ctx,vertex==null?ids:ids.slice(0,1),p=>add(p,dx,dy),vertex)
}
function resize(ctx,ids,sx,sy,center){
  const c=center||mid(envelope(ctx.features.filter(f=>ids.includes(f.id)).flatMap(f=>f.points)));
  return transform(ctx,ids,p=>[c[0]+(p[0]-c[0])*sx,c[1]+(p[1]-c[1])*sy])
}
function brush(ctx,center,dx,dy){
  const {radius,strength}=ctx.o;
  return transform(ctx,[],p=>{
    const weight=radius>0?falloff(Math.sqrt(dist2(center,p))/radius)*clamp(strength):0;
    return add(p,dx*weight,dy*weight)
  },null,true)
}
// Contact at a shared wall is allowed. True interior overlap is not.
function inside(p,ring){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if(segDist(p,a,b)<EPS*EPS)return 0;
    if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit
  }
  return hit?1:-1
}
function cuts(a,b,c,d){
  return cross(a,b,c)*cross(a,b,d)<-EPS*EPS&&cross(c,d,a)*cross(c,d,b)<-EPS*EPS
}
function commonSpan(a,b,c,d){
  if(Math.abs(cross(a,b,c))>EPS||Math.abs(cross(a,b,d))>EPS)return false;
  const k=Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?0:1;
  return Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))>EPS
}
function polyOverlap(P,Q){
  const orientation=area(P)*area(Q);
  for(let i=0;i<P.length;i++){
    const a=P[i],b=P[(i+1)%P.length];
    if(inside(a,Q)>0||inside(lerp(a,b,.5),Q)>0)return true;
    for(let j=0;j<Q.length;j++){
      const c=Q[j],d=Q[(j+1)%Q.length];
      if(cuts(a,b,c,d))return true;
      if(commonSpan(a,b,c,d)&&orientation*((b[0]-a[0])*(d[0]-c[0])+(b[1]-a[1])*(d[1]-c[1]))>0)return true
    }
  }
  return Q.some((p,j)=>inside(p,P)>0||inside(lerp(p,Q[(j+1)%Q.length],.5),P)>0)
}
function roadOverlap(P,{a,b,r}){
  if(inside(a,P)>=0||inside(b,P)>=0)return true;
  const threshold=r*r-EPS;
  for(let i=0;i<P.length;i++){
    const c=P[i],d=P[(i+1)%P.length];
    if(cuts(a,b,c,d)||segDist(c,a,b)<threshold||segDist(a,c,d)<threshold||segDist(b,c,d)<threshold)return true
  }
  return false
}
function invalid(f){
  const p=f.points, polygon=closed(f);
  if(p.length<(polygon?3:f.type==='marker'?1:2)||p.some(q=>!q.every(Number.isFinite)))return '无效几何';
  if(f.type==='marker')return '';
  const segments=[];
  edges(f,(a,b,i,j)=>segments.push({a,b,i,j,box:envelope([a,b])}));
  const grid=segments.length>32?new Grid():null;
  for(const s of segments){
    if(dist2(s.a,s.b)<EPS*EPS)return '零长度边';
    for(const t of grid?grid.near(s.box):segments){
      if(s.i===t.i)break;
      if(!overlaps(s.box,t.box))continue;
      if(commonSpan(s.a,s.b,t.a,t.b))return '线段重叠';
      if(t.j===s.i||s.j===t.i)continue;
      if(cuts(s.a,s.b,t.a,t.b))return '自交';
      if(polygon&&(segDist(s.a,t.a,t.b)<EPS*EPS||segDist(s.b,t.a,t.b)<EPS*EPS||segDist(t.a,s.a,s.b)<EPS*EPS||segDist(t.b,s.a,s.b)<EPS*EPS))return '自交'
    }
    if(grid)grid.put(s)
  }
  return polygon&&Math.abs(area(p))<EPS?'面积为零':''
}
const yes=x=>x!=null&&!['','false','0','no','none'].includes(String(x).toLowerCase());
function atGrade(f){
  const t=f.tags||{};
  return !yes(f.bridge??t.bridge)&&!yes(f.tunnel??t.tunnel)&&!yes(t.covered)&&t.location!=='underground'&&t.location!=='overground'&&!Number(t.layer||f.layer||0)
}
function obstacles(fs,ignore=new Set()){
  const grid=new Grid(),buildings=new Map();
  fs.forEach((f,i)=>{
    if(ignore.has(f.id))return;
    if(f.type==='building'){
      buildings.set(i,grid.put({i,box:envelope(f.points),points:f.points}))
    }else if(f.type==='road'&&atGrade(f)){
      const r=Math.max(.05,(Number(f.width)||6)/2);
      edges(f,(a,b)=>grid.put({i,a,b,r,box:envelope([a,b],r)}))
    }
  });
  return {grid,buildings}
}
const collides=(P,other)=>other.points?polyOverlap(P,other.points):roadOverlap(P,other);
function conflicts(features){
  const list=[],bad=new Set();
  for(const f of features){
    const kind=invalid(f);
    if(kind){bad.add(f.id);list.push({a:f.id,b:f.id,kind})}
  }
  const {grid,buildings}=obstacles(features,bad);
  for(const [i,b] of buildings){
    const seen=new Set();
    for(const row of grid.near(b.box)){
      if((row.points&&row.i<=i)||seen.has(row.i))continue;
      if(collides(b.points,row)){
        seen.add(row.i);
        list.push({a:features[i].id,b:features[row.i].id,kind:row.points?'建筑重叠':'建筑占道'})
      }
    }
  }
  return list
}
// Separation along edge normals gives short useful candidates for both footprints and road buffers.
function candidates(P,row,gap){
  const Q=row.points||[row.a,row.b], shifts=[],radius=(row.r||0)+gap;
  const axes=new Map();
  for(const shape of [P,Q])for(let i=0;i<shape.length;i++){
    const a=shape[i],b=shape[(i+1)%shape.length],d=Math.sqrt(dist2(a,b));
    if(d<EPS)continue;
    const x=(b[1]-a[1])/d,y=(a[0]-b[0])/d;
    axes.set(Math.round(Math.atan2(y,x)*1e4),[x,y])
  }
  const range=(shape,x,y)=>{
    let lo=Infinity,hi=-Infinity;
    for(const [a,b] of shape){const t=a*x+b*y;lo=Math.min(lo,t);hi=Math.max(hi,t)}
    return [lo,hi]
  };
  for(const [x,y] of axes.values()){
    const [l,h]=range(P,x,y),[L,H]=range(Q,x,y);
    for(const d of [H-l+radius,L-h-radius]) shifts.push([d*x,d*y])
  }
  return shifts
}
function resolve(features,ids=[],options={}){
  const {maxDistance=40,gap=.25}=options;
  const {units}=groups(features),selected=new Set(ids),out=features.slice();
  const bad=new Set(features.filter(f=>invalid(f)).map(f=>f.id));
  const {grid,buildings}=obstacles(features,bad);
  for(const u of units){
    const members=new Set(u.members),houses=u.members.filter(i=>buildings.has(i));
    if(!houses.length||u.locked||u.road||u.water||u.members.some(i=>bad.has(features[i].id)))continue;
    if(selected.size&&!u.members.some(i=>selected.has(features[i].id)))continue;
    const offsets=[];
    for(const i of houses){
      const b=buildings.get(i);
      for(const row of grid.near(b.box)){
        if(members.has(row.i)||!collides(b.points,row))continue;
        offsets.push(...candidates(b.points,row,Math.max(0,gap)));
        if(offsets.length>150)break
      }
    }
    if(!offsets.length)continue;
    for(const r of [1,2,3,5,8,12,18,25,32,40])if(r<=maxDistance){
      for(let j=0;j<16;j++)offsets.push([r*Math.cos(j*Math.PI/8),r*Math.sin(j*Math.PI/8)])
    }
    offsets.sort((a,b)=>a[0]**2+a[1]**2-b[0]**2-b[1]**2);
    const valid=([x,y])=>houses.every(i=>{
      const points=out[i].points.map(p=>add(p,x,y));
      for(const row of grid.near(envelope(points)))if(!members.has(row.i)&&collides(points,row))return false;
      return true
    });
    const shift=offsets.find(d=>Math.hypot(...d)<=maxDistance&&valid(d));
    if(!shift)continue;
    for(const i of u.members){
      const f=out[i],points=f.points.map(p=>add(p,...shift));
      out[i]={...f,points};
      if(buildings.has(i)){
        grid.remove(buildings.get(i));
        buildings.set(i,grid.put({i,points,box:envelope(points)}))
      }
    }
  }
  return out
}
global.CWTopo={prepare,move,resize,brush,conflicts,resolve,Grid,polyOverlap,invalid,envelope};
})(typeof window!=='undefined'?window:globalThis);
