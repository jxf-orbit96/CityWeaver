/* CityWeaver | WGS84 -> local metres. Offline except explicit fetchBox. */
(function(global){
'use strict';
const credit='© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright';
const ok=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
function scale(o){
  if(!ok(o)||Math.abs(o[1])>=90)throw Error('请输入有效的 WGS84 经纬度，原点不能在极点。');
  const r=Math.PI/180, a=o[1]*r,e=0.00669437999014,f=1-e*Math.sin(a)**2;
  return [6378137*r*Math.cos(a)/Math.sqrt(f),6378137*r*(1-e)/f**1.5];
}
function project(p,o){const [x,y]=scale(o);return [(p[0]-o[0])*x,(o[1]-p[1])*y]}
function unproject(p,o){const [x,y]=scale(o);return [o[0]+p[0]/x,o[1]-p[1]/y]}
const eq=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
const pos=g=>g&&[g.lon,g.lat];
const number=v=>{const n=parseFloat(v);return n>0&&n<2000?n:0};
const length=v=>number(v)*(/ft|feet|'/i.test(String(v))?.3048:1);
const widths={motorway:13,trunk:11,primary:10,secondary:8,tertiary:7,unclassified:6,residential:6,living_street:4.5,service:4,footway:2,steps:2,path:1.5,pedestrian:5,cycleway:2,track:3};
const labels={road:'道路',building:'建筑',park:'绿地',water:'水域',zone:'区域',marker:'地点'};
function kind(t){
  if((t.building&&t.building!=='no')||t['building:part'])return 'building';
  if(t.highway&&t.area!=='yes')return 'road';
  if(t.waterway||t.water||t.natural==='water'||t.landuse==='reservoir')return 'water';
  if(['park','garden','nature_reserve','recreation_ground'].includes(t.leisure)||['forest','grass','meadow'].includes(t.landuse)||['wood','grassland'].includes(t.natural))return 'park';
  if(t.landuse||t.leisure||t.tourism==='attraction'||t.amenity==='school'||t.amenity==='university')return 'zone';
  return null;
}
function xml(s){
  if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('不支持含外部声明的 XML。');
  const doc=new DOMParser().parseFromString(s,'application/xml');
  if(doc.documentElement.nodeName!=='osm'||doc.querySelector('parsererror'))throw Error('文件不是有效的 OSM XML。');
  const elements=[];
  for(const e of doc.documentElement.children){
    const type=e.tagName;
    if(!['node','way','relation'].includes(type)||e.getAttribute('action')==='delete')continue;
    const row={type,id:e.getAttribute('id'),tags:Object.create(null)};
    if(type==='node'){row.lon=parseFloat(e.getAttribute('lon'));row.lat=parseFloat(e.getAttribute('lat'))}
    if(type==='way')row.nodes=[];
    if(type==='relation')row.members=[];
    for(const t of e.children){
      if(t.tagName==='tag')row.tags[t.getAttribute('k')]=t.getAttribute('v');
      if(t.tagName==='nd'){
        row.nodes?.push(t.getAttribute('ref'));
        if(t.hasAttribute('lon')&&t.hasAttribute('lat')){
          if(!row.geometry)row.geometry=[];
          row.geometry.push({lon:parseFloat(t.getAttribute('lon')),lat:parseFloat(t.getAttribute('lat'))});
        }
      }
      if(t.tagName==='member')row.members?.push({type:t.getAttribute('type'),role:t.getAttribute('role'),ref:t.getAttribute('ref')});
    }
    if(row.geometry&&row.geometry.length!==row.nodes.length)delete row.geometry;
    elements.push(row);
  }
  return {elements};
}
// Assemble only closed outer rings. Courtyards remain filled in the whitebox.
function rings(parts){
  const result=[];
  while(parts.length){
    let path=parts.pop();
    while(!eq(path[0],path.at(-1))){
      const i=parts.findIndex(p=>eq(path.at(-1),p[0])||eq(path.at(-1),p.at(-1)));
      if(i<0)break;
      let next=parts.splice(i,1)[0];
      if(!eq(path.at(-1),next[0]))next=next.slice().reverse();
      path=path.concat(next.slice(1));
    }
    if(eq(path[0],path.at(-1)))result.push(path);
  }
  return result;
}
function fromOSM(rows,add){
  const nodes=new Map(),ways=new Map(),used=new Set();
  for(const e of rows)if(e.type==='node'){
    const p=pos(e), t=e.tags||{};
    nodes.set(String(e.id),p);
    if(t.name&&(t.natural==='peak'||t.historic||t.tourism==='attraction'||t.place==='neighbourhood'))add('osm-n'+e.id,'marker',[p],t,false);
  }
  for(const e of rows)if(e.type==='way')ways.set(String(e.id),e.geometry?.map(pos)||e.nodes?.map(id=>nodes.get(String(id))));
  for(const r of rows)if(r.type==='relation'&&r.tags?.type==='multipolygon'){
    const k=kind(r.tags); if(!k||k==='road')continue;
    const outer=(r.members||[]).filter(m=>m.type==='way'&&(!m.role||m.role==='outer'));
    const paths=rings(outer.map(m=>m.geometry?.map(pos)||ways.get(String(m.ref))).filter(p=>p?.length>1&&p.every(ok)));
    paths.forEach((p,i)=>add('osm-r'+r.id+(i?'-'+i:''),k,p,r.tags,true));
    if(paths.length&&paths.length===outer.length)for(const m of outer)used.add(String(m.ref)+k);
  }
  for(const e of rows)if(e.type==='way'){
    const t=e.tags||{}, k=kind(t), p=ways.get(String(e.id));
    if(!k||used.has(String(e.id)+k)||!p?.length||!p.every(ok))continue;
    const closed=k!=='road'&&eq(p[0],p.at(-1));
    if(!closed&&k!=='water'&&k!=='road')continue;
    add('osm-w'+e.id,k,p,t,closed,e.nodes?.map(String));
  }
}
function fromGeoJSON(data,add){
  if(data.crs&&!/4326|CRS84/i.test(data.crs?.properties?.name||''))throw Error('请先将 GeoJSON 转换为 WGS84 经纬度坐标。');
  const all=data.type==='FeatureCollection'?data.features:[data];
  all.forEach((f,i)=>{
    const t={...f.properties?.tags,...f.properties};
    delete t.tags;
    const id=typeof t.cw_id==='string'&&t.cw_id?t.cw_id:'geo-'+String(f.id??t.id??t['@id']??i);
    function visit(g,uid){
      if(!g)return;
      const a=g.coordinates;
      if(g.type==='GeometryCollection')return g.geometries.forEach((h,j)=>visit(h,uid+'-'+j));
      if(g.type.startsWith('Multi'))return a.forEach((c,j)=>visit({type:g.type.slice(5),coordinates:c},uid+'-'+j));
      const k=[t.type,t.kind,t.layer].find(v=>Object.hasOwn(labels,v))||kind(t);
      if(g.type==='Point')add(uid,'marker',[a],t,false);
      if(g.type==='LineString')add(uid,k==='water'?'water':'road',a,t,false);
      if(g.type==='Polygon'&&a.length)add(uid,['water','zone','park','building'].includes(k)?k:'building',a[0],t,true);
    }
    visit(f.type==='Feature'?f.geometry:f,id);
  });
}
function parse(text,origin){
  let d=text;
  if(typeof text==='string'){
    const s=text.trim();
    if(s.startsWith('<'))d=xml(s);
    else try{d=JSON.parse(s)}catch{throw Error('无法解析文件。请选择 OSM XML、Overpass JSON 或 GeoJSON。')}
  }
  const records=[], ids=new Set(), osm=Array.isArray(d?.elements);
  let west=180,south=90,east=-180,north=-90;
  function add(id,type,path,t,closed,refs){
    if(!Array.isArray(path)||path.length<(closed?3:type==='marker'?1:2))return;
    for(const p of path){
      if(!ok(p))throw Error('发现无效坐标，请检查数据是否为 WGS84 经度、纬度。');
      west=Math.min(west,p[0]);east=Math.max(east,p[0]);south=Math.min(south,p[1]);north=Math.max(north,p[1]);
    }
    let key=id,n=1;
    while(ids.has(key))key=id+'-'+n++;
    ids.add(key);records.push({id:key,type,path,t,closed,refs});
  }
  if(osm)fromOSM(d.elements,add);
  else if(typeof d?.type==='string')fromGeoJSON(d,add);
  else throw Error('不支持的数据格式。');
  if(!records.length)throw Error('没有可编辑要素。请检查范围或确保 OSM 文件包含节点坐标。');
  if(!origin)origin=[(west+east)/2,(north+south)/2];
  const [sx,sy]=scale(origin),features=[];
  const round=n=>Math.round(n*1000)/1000;
  for(const {id,type,path,t,closed,refs} of records){
    const points=[],nodeIds=[];
    path.forEach(([x,y],i)=>{
      const p=[round((x-origin[0])*sx),round((origin[1]-y)*sy)];
      if(eq(p,points.at(-1)))return;
      points.push(p);nodeIds.push(refs?.[i]??null);
    });
    if(closed&&eq(points[0],points.at(-1))){points.pop();nodeIds.pop()}
    if(points.length<(closed?3:type==='marker'?1:2))continue;
    const levels=number(t['building:levels']??t.levels??t.floors);
    const h=length(t.height??t['building:height']);
    const height=type==='building'?(h||levels*3.2||9.6):0;
    const width=length(t.width)||(type==='road'?(number(t.lanes)*3.25||(Object.hasOwn(widths,t.highway)?widths[t.highway]:6)):type==='water'?(t.waterway==='river'?32:5):0);
    const f={id,type,name:String(t.name||t['name:zh']||t.ref||labels[type]+' '+id.slice(-5)),points,closed,height:round(height),width:round(width),tags:t};
    if(type==='road')f.nodeIds=nodeIds;
    if(type==='building')f.estimatedHeight=!h||t.estimatedHeight===true;
    features.push(f);
  }
  if(!features.length)throw Error('未找到有效几何图形。');
  return {origin,features,source:osm?credit:String(d.cw_source||'GeoJSON · WGS84')};
}
function toGeoJSON(city){
  const origin=city.origin;
  scale(origin);
  const features=city.features.map(f=>{
    const coords=f.points.map(p=>unproject(p,origin).map(n=>Number(n.toFixed(9))));
    const point=f.type==='marker', closed=f.type==='building'||(f.type!=='road'&&f.closed);
    const properties={...f.tags,cw_id:f.id,type:f.type,name:f.name,height:f.height,width:f.width,estimatedHeight:f.estimatedHeight};
    const geometry=point?{type:'Point',coordinates:coords[0]}:closed?{type:'Polygon',coordinates:[[...coords,coords[0]]]}:{type:'LineString',coordinates:coords};
    return {type:'Feature',id:f.id,properties,geometry};
  });
  return {type:'FeatureCollection',cw_source:city.source,features};
}
// Clip open lines to the request bounds. Keep whole buildings at the boundary.
function crop(city,[west,south,east,north]){
  const a=project([west,north],city.origin), b=project([east,south],city.origin), out=[];
  const edges=[[0,a[0],1],[0,b[0],-1],[1,a[1],1],[1,b[1],-1]];
  const inside=p=>edges.every(([axis,v,d])=>(p[axis]-v)*d>=0);
  const lerp=(p,q,t)=>p.map((c,k)=>Math.round((c+(q[k]-c)*t)*1000)/1000);
  for(const f of city.features){
    let P=f.points;
    if(P.every(inside)){out.push(f);continue}
    if(f.type==='marker')continue;
    if(f.type==='building'){if(P.some(inside))out.push(f);continue}
    if(f.closed){
      for(const [k,v,d] of edges){
        const Q=[];
        for(let i=0;i<P.length;i++){
          const p=P[(i+P.length-1)%P.length],q=P[i];
          if(((p[k]-v)*d>=0)!==((q[k]-v)*d>=0))Q.push(lerp(p,q,(v-p[k])/(q[k]-p[k])));
          if((q[k]-v)*d>=0)Q.push(q);
        }
        P=Q;
      }
      // Eliminate repeated corners and collinear backtracks created by clipping.
      P=P.filter((p,i)=>!eq(p,P[(i+1)%P.length]));
      if(P.length>=3)P=P.filter(([x,y],i)=>{
        const u=P[(i+P.length-1)%P.length],v=P[(i+1)%P.length];
        return (x-u[0])*(y-v[1])!==(x-v[0])*(y-u[1]);
      });
      if(P.length>=3)out.push({...f,points:P});
      continue;
    }
    let last=null,part=0;
    for(let i=1;i<P.length;i++){
      const p=P[i-1],q=P[i];let t0=0,t1=1;
      for(const [k,v,d] of edges){
        const step=q[k]-p[k];
        if(step*d>0)t0=Math.max(t0,(v-p[k])/step);
        else if(step*d<0)t1=Math.min(t1,(v-p[k])/step);
        else if((p[k]-v)*d<0)t0=2;
      }
      if(t0>=t1)continue;
      const u=lerp(p,q,t0),v=lerp(p,q,t1);
      if(eq(u,v))continue;
      if(!last||!eq(last.points.at(-1),u)){
        last={...f,id:f.id+(part?'-part'+part:''),points:[u]};
        part++; if(f.nodeIds)last.nodeIds=[t0===0?f.nodeIds[i-1]:null];out.push(last);
      }
      last.points.push(v);if(f.nodeIds)last.nodeIds.push(t1===1?f.nodeIds[i]:null);
    }
  }
  if(!out.length)throw Error('所选范围内没有可编辑要素。');
  return {...city,features:out};
}
async function fetchBox(w,s,e,n,origin){
  if(!ok([w,s])||!ok([e,n])||e<=w||n<=s)throw Error('请按西、南、东、北顺序输入 WGS84 经纬度。');
  if(e-w>.051||n-s>.051)throw Error('在线导入限小街区，请将经纬度跨度缩小至 0.05° 内。更大范围请导入本地文件。');
  const q='[out:json][timeout:25][bbox:'+ [s,w,n,e].join(',')+'];(way["building"];way["highway"];way["waterway"];way["natural"="water"];way["leisure"];way["tourism"="attraction"];way["landuse"~"^(grass|forest|meadow)$"];relation["water"="river"];relation["building"]["type"="multipolygon"];node["natural"="peak"];);out body geom;';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),38000);
  let data;
  try{
    const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:q}),signal:controller.signal,credentials:'omit'});
    if(!res.ok)throw Error('HTTP '+res.status);
    data=await res.json();
    if(data.remark)throw Error(data.remark);
  }catch(e){throw Error('Overpass 服务连接失败或请求超限，请稍后重试，或导入本地文件。'+e.message)}
  finally{clearTimeout(timer)}
  return crop(parse(data,origin||[(w+e)/2,(s+n)/2]),[w,s,e,n]);
}
global.CWGeo={parse,fetchBox,project,unproject,crop,toGeoJSON};
})(window);
