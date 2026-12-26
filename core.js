'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const icon=n=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||icons.info}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,i,t='',cls='',tip='')=>`<button data-a="${esc(a)}" class="${cls}" title="${esc(tip||t)}" aria-label="${esc(tip||t)}">${i?icon(i):''}${t}</button>`;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)), rnd=n=>Math.round(n*100)/100;
const uuid=()=>crypto.randomUUID(), copy=o=>structuredClone(o);
const types={road:['道路网络','route','#997341','道路'],building:['建筑轮廓','building-2','#6b7891','建筑'],water:['河流湖泊','waves','#2d91be','水系'],park:['公园绿地','trees','#488863','绿地'],zone:['区域地块','shapes','#ad7a50','区域'],marker:['地标与玩法','map-pin','#ab5d98','标记']};
const tools={select:['mouse-pointer-2','选择与移动','V'],box:['square-dashed','框选区域','B'],hand:['hand','平移视图','H'],node:['pen-tool','编辑轮廓与节点','N'],brush:['brush','柔性推移','W'],road:['route','绘制道路','R'],building:['building-2','绘制建筑','A'],water:['waves','绘制水域',''],park:['trees','绘制绿地',''],zone:['shapes','绘制区域',''],marker:['map-pin','放置玩法标记','M'],ruler:['ruler','测距','D']};
const modes={edit:['map','布局'],compare:['columns-2','原图对照'],height:['building-2','高度'],jump:['footprints','跑酷']};
const defaultOpts={follow:true,rotate:true,radius:55,strength:1,water:true,grid:false,labels:true,snap:true,jump:5,climb:1.6,drop:5,compare:50,waterLine:false};
let P,opts,tool='select',mode='edit',tab='props',sel=[],vis={},locks={},cam={x:0,y:0,z:1},cursor=[0,0],hover='',W=0,H=0,drag=null,space=false,draft=[],undo=[],redo=[],issues=[],originalKeys=new Set(),links=[],selectedNode=-1,overlay=false,queryType='',oldRef,osMap;
let tickTimer,saveTimer,db,dirty=false,change=0,noticeTimer,epoch=0;
const info=$('#info'),canvas=$('#map'),ctx=canvas.getContext('2d'),mini=$('#mini'),modal=$('#modal');
const features=()=>P.features,closed=f=>f.type==='building'||!!f.closed;
const get=id=>features().find(f=>f.id===id);
const locked=f=>!!(f.locked||locks[f.type]),visible=f=>vis[f.type]!==false;
const chosen=()=>{const s=new Set(sel);return features().filter(f=>s.has(f.id))};
function bounds(fs){let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;for(const f of fs)for(const [x,y] of f.points){l=Math.min(x,l);r=Math.max(x,r);t=Math.min(t,y);b=Math.max(b,y)}if(!Number.isFinite(l))return {x:0,y:0,w:600,h:600};return {x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t}}
const center=f=>{let {x,y}=bounds([f]);return [x,y]};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function nearest(p,a,b){let x=b[0]-a[0],y=b[1]-a[1],t=clamp(((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1),0,1);return [a[0]+x*t,a[1]+y*t]}
function measure(ps,loop=false){let d=0;for(let i=1;i<ps.length;i++)d+=dist(ps[i-1],ps[i]);return d+(loop&&ps.length?dist(ps[0],ps.at(-1)):0)}
function area(ps){let a=0;ps.forEach(([x,y],i)=>{let b=ps[(i+1)%ps.length];a+=x*b[1]-y*b[0]});return Math.abs(a/2)}
function fit(list=features(),max=15){const {x,y,w,h}=bounds(list);cam={x,y,z:clamp(Math.min((W-64)/(w||1),(H-64)/(h||1)),.001,max)};paint()}
function focus(ids){sel=ids.filter(get);selectedNode=-1;for(let f of chosen())vis[f.type]=true;fit(chosen(),4);refresh()}
function toast(msg,ms=2700){$('#toast').textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#toast').textContent='',ms)}
function project(name,data){return {format:'cityweaver-1',id:uuid(),name,origin:data.origin,source:data.source,features:copy(data.features),original:copy(data.features),snapshots:[],options:{...defaultOpts}}}
function validate(p){
 const numPair=a=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8);
 if(p?.format!=='cityweaver-1'||typeof p.name!=='string'||typeof p.id!=='string'||!p.id||!numPair(p.origin)||!Array.isArray(p.snapshots)) throw Error('无效的城织工程文件');
 for(let fs of [p.features,p.original,...p.snapshots.map(s=>s.features)]){
   if(!Array.isArray(fs))throw Error('缺少要素数据');
   const seen=new Set();
   for(let f of fs){
    if(!Object.hasOwn(types,f.type)||typeof f.id!=='string'||!f.id||seen.has(f.id)||!Array.isArray(f.points)||f.points.length<(closed(f)?3:f.type==='marker'?1:2)||!f.points.every(numPair)||typeof f.name!=='string'||!Number.isFinite(f.width)||f.width<0||f.width>1e5||!Number.isFinite(f.height)||f.height<0||f.height>1e5)throw Error('无效或重复的要素 ID、尺寸或坐标');
    seen.add(f.id);
   }
 }
 if(Math.abs(p.origin[0])>180||Math.abs(p.origin[1])>=90)throw Error('地图原点超出有效范围');
 const opts={...defaultOpts};for(const k in opts)if(typeof p.options?.[k]===typeof opts[k])opts[k]=p.options[k];
 p.options=opts;
 if(p.selection&&!Array.isArray(p.selection))p.selection=[];
 return p;
}
function start(p,sample=false){
 P=validate(p);opts=P.options={...defaultOpts,...p.options};sel=[];tool='select';mode='edit';tab='props';vis={...p.visibility};locks={...p.layerLocks};draft=[];undo=[];redo=[];queryType='';$('#search').value='';hover='';drag=null;selectedNode=-1;oldRef=null;epoch++;
 if(sample){sel=['osm-w221349757'].filter(get);cam={x:-210,y:-52,z:Math.min(W/840,H/640)}}
 else if(p.view && [p.view.x,p.view.y,p.view.z].every(Number.isFinite)&&p.view.z>0){cam={x:p.view.x,y:p.view.y,z:clamp(p.view.z,.001,120)};sel=(p.selection||[]).filter(get)}
 else fit();
 dirty=false;clearTimeout(saveTimer);status('');audit();refresh();info.scrollTop=0;$('#cursor').textContent='';
}
function status(msg){$('#status').innerHTML=msg?(msg==='已存本机'?icon('check-check'):'')+esc(msg):''}
function snapshot(){return {features:P.features,original:P.original,source:P.source,sel:[...sel]}}
function commit(fs,ids=sel,original=P.original,source=P.source){
 undo.push(snapshot());if(undo.length>55)undo.shift();redo=[];P.features=fs;P.original=original;P.source=source;sel=ids.filter(get);selectedNode=-1;hover='';audit();refresh();schedule();
}
function historyMove(from,to){if(!from.length)return;to.push(snapshot());const {sel:ids,...data}=from.pop();Object.assign(P,data);sel=ids;selectedNode=-1;audit();refresh();schedule()}
function prepared(){return CWTopo.prepare(features().map(f=>locks[f.type]?{...f,locked:true}:f),opts)}
function strip(fs){return fs.map((f,i)=>locks[f.type]?features()[i]:f)}
function editSelected(fn){const ids=new Set(sel);commit(features().map(f=>ids.has(f.id)&&!locked(f)?fn(f):f))}
function issueId(i){return JSON.stringify([i.a,i.b].sort().concat(i.kind))}
function audit(){
 if(P.original!==oldRef){originalKeys=new Set(CWTopo.conflicts(P.original).map(issueId));oldRef=P.original;osMap=new Map(P.original.map(f=>[f.id,f]))}
 issues=CWTopo.conflicts(features()).map(i=>({...i,fresh:!originalKeys.has(issueId(i))})).sort((a,b)=>b.fresh-a.fresh);if(mode==='jump')jumpAnalysis()
}
function objectData(){return {...P,selection:sel,view:cam,layerLocks:locks,visibility:vis}}
function schedule(){dirty=true;change++;status('正在保存…');clearTimeout(saveTimer);saveTimer=setTimeout(cache,300)}
function cache(){
 if(!db){status('请手动保存');return}
 const rev=change,cur=P.id;
 try{const tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects');store.put({...objectData(),updated:Date.now()},cur);store.put(cur,'active');tx.oncomplete=()=>{if(P.id===cur&&change===rev){dirty=false;status('已存本机')}};tx.onabort=()=>status('请手动保存')}catch{status('请手动保存')}
}
function readDb(key){return new Promise((resolve,reject)=>{if(!db)return resolve(null);const st=db.transaction('projects').objectStore('projects'),q=key?st.get(key):st.getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function boot(){
 try{db=await new Promise((resolve,reject)=>{const q=indexedDB.open('cityweaver-local-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('projects');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
 const id=await readDb('active');if(id){start(await readDb(id));status('已存本机');return}}catch(e){console.warn(e)}
 // The initial Guilin map intentionally shares the bundled level's persistent import ID.
 start({...project('桂林 · 王城与漓江',CWGuilin),id:'realTest'},true);
}
window.addEventListener('pagehide',()=>{if(dirty)cache()});
window.addEventListener('beforeunload',e=>{if(dirty){cache();e.preventDefault();e.returnValue=true}});
function download(name,data,mime='application/json'){let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:mime}));a.download=name.replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000)}
function save(){download(P.name+'.cwmap',JSON.stringify(objectData()));cache();dirty=false;toast('已导出工程文件，包含原图和版本快照')}
function popup(title,html){$('#modalBody').innerHTML=`<div class="row modalTitle"><h2>${title}</h2><div class="sp"></div>${btn('close','x','','icon','关闭')}</div><div class="modalContent">${html}</div>`;if(!modal.open)modal.showModal()}
function done(){modal.close()}
function refresh(){if(!P)return;renderUI();paint()}
