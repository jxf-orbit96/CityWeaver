function contains(p,ps){let hit=false;for(let i=0,j=ps.length-1;i<ps.length;j=i++){const a=ps[i],b=ps[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
function pick(p){
 let best=null,score=Infinity;
 for(const f of features()){
  if(!visible(f))continue;
  let value=Infinity;
  if(closed(f)){if(contains(p,f.points))value=(f.type==='building'?15:f.type==='zone'?60:40)+Math.min(10,area(f.points)/5000)}
  else if(f.type==='marker'){if(dist(f.points[0],p)*cam.z<=10)value=0}
  else for(let i=1;i<f.points.length;i++){const d=dist(nearest(p,f.points[i-1],f.points[i]),p);if(d<=f.width/2+4/cam.z)value=Math.min(value,(f.type==='water'?30:5)+Math.min(18,d*cam.z))}
  if(value<=score){score=value;best=f}
 }
 return best
}
function magnet(p,skip=null){
 if(!opts.snap||tool==='ruler')return p;
 let d=8/cam.z,q=p;
 for(let f of features())if(visible(f)&&(tool!=='road'||f.type==='road'))for(let a of f.points){if(skip&&dist(skip,a)<.001)continue;let t=dist(p,a);if(t<d){q=a;d=t}}
 if(tool==='road'&&q===p){
  for(let f of features())if(f.type==='road'&&visible(f)&&!locked(f)&&!f.lockSize&&!f.group)
   for(let i=1;i<f.points.length;i++){const a=nearest(p,f.points[i-1],f.points[i]);if(dist(p,a)<d){d=dist(p,a);q=a}}
 }
 return q.slice()
}
const isPolygon=()=>['building','zone','park'].includes(tool)||tool==='water'&&!opts.waterLine;
const drawing=()=>Object.hasOwn(types,tool)||tool==='ruler';
// Insert shared junctions only where a new road vertex touches an existing segment.
// Geometric crossings without an explicit vertex can represent bridges.
function attachRoad(fs,pts){
 return fs.map(f=>{
  if(f.type!=='road'||!visible(f)||locked(f)||f.lockSize||f.group)return f;
  const p=f.points,points=[p[0]],nodeIds=[f.nodeIds?.[0]??null];
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i];
   const inner=pts.filter(q=>dist(nearest(q,a,b),q)<.001&&dist(q,a)>.001&&dist(q,b)>.001).sort((l,r)=>dist(a,l)-dist(a,r));
   for(const q of inner)if(dist(q,points.at(-1))>.001){points.push(q);nodeIds.push(null)}
   points.push(b);nodeIds.push(f.nodeIds?.[i]??null)
  }
  return points.length===p.length?f:{...f,points,nodeIds}
 })
}
function finishDrawing(){
 if(tool==='ruler'){toast('总长 '+rnd(measure(draft))+' 米',4500);draft=[];updateHint();paint();return}
 if(!drawing())return;
 if(draft.length<(isPolygon()?3:tool==='marker'?1:2)){toast('还需要更多不同的节点');return}
 const f={id:'cw-'+uuid(),name:tool==='marker'?'玩法标记':'新建'+types[tool][3],type:tool,points:draft,closed:isPolygon(),height:tool==='building'?12:0,width:tool==='road'?8:tool==='water'&&!isPolygon()?16:0,custom:true};
 if(isPolygon()&&area(draft)<.1){toast('轮廓面积太小或自交');return}
 if(locks[f.type])return toast('请先解锁当前图层');
 const base=tool==='road'&&opts.snap?attachRoad(features(),draft):features();
 vis[f.type]=true;draft=[];tool='select';tab='props';commit([...base,f],[f.id]);info.scrollTop=0
}
function addPoint(p){
 const a=magnet(p);if(draft.length>=3&&isPolygon()&&dist(a,draft[0])*cam.z<8){finishDrawing();return}
 if(!draft.length||dist(a,draft.at(-1))*cam.z>2)draft.push(a);
 if(tool==='marker')finishDrawing();else{updateHint();paint()}
}
function nodeAt(f,p){
 if(!f||f.type==='marker'||(tool!=='node'&&(tool!=='select'||closed(f))))return -1;
 let n=f.points.findIndex(a=>dist(a,p)*cam.z<7);if(n>=0||tool!=='node')return n;
 if(f.group||f.lockSize||locked(f)||f.lockPosition)return -1;
 for(let i=0;i<f.points.length-(closed(f)?0:1);i++){
  const a=f.points[i],b=f.points[(i+1)%f.points.length],q=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  if(dist(p,q)*cam.z<6&&dist(a,b)*cam.z>23){
    const points=f.points.slice(),nodeIds=f.nodeIds?.slice();points.splice(i+1,0,q);nodeIds?.splice(i+1,0,null);
    editSelected(g=>({...g,points,nodeIds}));return i+1
  }
 }
 return -1
}
function setTool(t){if(drag)cancelDrag();tool=t;draft=[];selectedNode=-1;hover='';if(t==='brush'||drawing())tab='props';refresh()}
function choose(ids,keepTab=false){sel=[...new Set(ids)];selectedNode=-1;if(!keepTab)tab='props';if(mode==='jump')jumpAnalysis();refresh();info.scrollTop=0}
function cancelDrag(){drag=null;paint();updateHint()}
function reportMove(fs){
 const count=fs.filter((f,i)=>f.type==='building'&&f!==features()[i]&&!sel.includes(f.id)).length;
 if(fs.some((f,i)=>f!==features()[i])){commit(fs);if(count)toast('已联动移动 '+count+' 栋建筑')}
 else toast('没有对象移动，请检查锁定或影响范围')
}
canvas.onpointerdown=e=>{
 if(drag||e.button>2)return;
 canvas.setPointerCapture(e.pointerId);
 const a=pointer(e),p=cursor=world(a),base={a,start:p,cam:{...cam},add:e.shiftKey||e.ctrlKey||e.metaKey};
 if(space||tool==='hand'||e.button){drag={...base,kind:'pan'};canvas.style.cursor='grabbing';return}
 if(drawing()){if(locks[tool])return toast('请先解锁当前图层');addPoint(p);return}
 if(tool==='brush'){drag={...base,kind:'brush',prep:prepared()};return}
 if(tool==='box'){drag={...base,kind:'box'};return}
 let vertex=sel.length===1?nodeAt(get(sel[0]),p):-1;
 const f=vertex>=0?get(sel[0]):pick(p);
 if(!f){if(!base.add)choose([]);drag={...base,kind:'box'};return}
 if(base.add){choose(sel.includes(f.id)?sel.filter(id=>id!==f.id):sel.concat(f.id));return}
 const multiple=sel.includes(f.id)&&sel.length>1;
 if(!sel.includes(f.id)||tool==='node'){choose([f.id]);if(vertex<0&&(tool==='node'||!closed(f)&&f.type!=='marker'))vertex=f.points.findIndex(q=>dist(q,p)*cam.z<7)}
 selectedNode=vertex;paint();
 if(mode==='jump')return;
 if(locked(f)||f.lockPosition||(vertex>=0&&(f.lockSize||f.group))){toast('对象已锁定或成组');return}
 drag={...base,kind:'move',vertex:vertex<0?null:vertex,multiple,hit:f.id}
};
canvas.onpointermove=e=>{
 if(!P)return;mouseIn=true;
 const a=pointer(e),p=cursor=world(a);
 const loc=CWGeo.unproject(p,P.origin);$('#cursor').textContent=loc.map(n=>n.toFixed(5)+'°').join('   ')+'　·　'+rnd(cam.z)+' px/m';
 if(!drag){
  const f=['select','node'].includes(tool)?pick(p):null;hover=f?.id||'';
  canvas.style.cursor=space||tool==='hand'?'grab':drawing()||['brush','box','node'].includes(tool)?'crosshair':f?(locked(f)?'pointer':'move'):'default';
  if(draft.length)updateHint();paint();return
 }
 let dx=(a[0]-drag.a[0])/cam.z,dy=(a[1]-drag.a[1])/cam.z;
 if(!drag.moved&&dist(a,drag.a)<2)return;drag.moved=true;
 if(drag.kind==='pan'){cam.x=drag.cam.x-dx;cam.y=drag.cam.y-dy}
 if(drag.kind==='move'||drag.kind==='brush'){
   if(!drag.prep)drag.prep=prepared();
   if(drag.vertex!=null){const orig=get(drag.hit).points[drag.vertex],target=e.altKey?p:magnet(p,orig);dx=target[0]-orig[0];dy=target[1]-orig[1]}
   drag.preview=strip(drag.kind==='brush'?CWTopo.brush(drag.prep,drag.start,dx,dy):CWTopo.move(drag.prep,sel,dx,dy,drag.vertex));
   $('#hint').textContent='东 '+rnd(dx)+' m　南 '+rnd(dy)+' m　·　Esc 取消'
 }
 paint()
};
canvas.onpointerup=e=>{
 if(!drag)return;
 let d=drag;drag=null;
 if(d.kind==='box'&&d.moved){
  let b=world(pointer(e));const ids=features().filter(f=>{if(!visible(f))return false;const p=center(f);return p.every((n,i)=>(n-d.start[i])*(n-b[i])<=0)}).map(f=>f.id);
  choose(d.add?sel.concat(ids):ids);
 }else if(d.preview)reportMove(d.preview);
 else if(d.multiple)choose([d.hit]);
 else if(d.kind==='box'&&!d.add)choose([]);
 canvas.style.cursor='default';updateHint();paint()
};
canvas.onpointercancel=cancelDrag;
canvas.onpointerleave=()=>{if(!drag){mouseIn=false;hover='';paint()}};
canvas.oncontextmenu=e=>{e.preventDefault();if(draft.length){draft=[];updateHint();paint()}};
canvas.ondblclick=()=>{if(drawing()&&draft.length)finishDrawing()};
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!drag)zoom(Math.exp(-clamp(e.deltaY,-200,200)*.0019),pointer(e))},{passive:false});
function removeSelected(){
 const f=sel.length===1&&get(sel[0]);
 if(f&&selectedNode>=0&&tool==='node'){
  if(locked(f)||f.lockSize||f.lockPosition||f.group||f.points.length<=(closed(f)?3:2)){toast('节点已锁定或轮廓需要保留足够的顶点');return}
  const omit=(_,i)=>i!==selectedNode;editSelected(g=>({...g,points:g.points.filter(omit),nodeIds:g.nodeIds?.filter(omit)}));return
 }
 const ids=new Set(chosen().filter(f=>!locked(f)).map(f=>f.id));if(!ids.size)return toast('请先选择未锁定的对象');
 commit(features().filter(f=>!ids.has(f.id)),[]);toast('已移除 '+ids.size+' 个对象，可撤销')
}
window.addEventListener('keydown',e=>{
 if(!P||modal.open)return;
 const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
 if(mod&&k==='s'){e.preventDefault();document.activeElement.blur();save();return}
 if(e.target.matches('input,textarea,select')){if(k==='escape'||k==='enter')e.target.blur();return}
 if(k==='escape'){if(drag)cancelDrag();else if(draft.length||tool!=='select')setTool('select');else choose([]);return}
 if(drag)return;
 if(mod){const action={z:e.shiftKey?'redo':'undo',y:'redo',d:'duplicate',g:e.shiftKey?'ungroup':'group',o:'import',a:'all'}[k];if(action){e.preventDefault();if(k==='z'&&draft.length){draft.pop();updateHint();paint()}else dispatch(action)}return}
 if(k===' '){e.preventDefault();space=true;canvas.style.cursor='grab';return}
 if(k==='enter'&&draft.length){e.preventDefault();finishDrawing();return}
 if(k==='delete'||k==='backspace'){e.preventDefault();if(draft.length){draft.pop();paint();updateHint()}else if(sel.length)removeSelected();return}
 if(k==='/'){e.preventDefault();document.body.classList.remove('noLeft');$('#search').focus();return}
 if(k==='f'){fit(e.shiftKey&&sel.length?chosen():features());return}
 if(k==='?'||k==='f1'){e.preventDefault();dispatch('help');return}
 for(const [name,t] of Object.entries(tools))if(t[2]&&k===t[2].toLowerCase()){setTool(name);return}
});
window.addEventListener('keyup',e=>{if(e.key===' '){space=false;canvas.style.cursor='default'}});
window.addEventListener('blur',()=>{space=false;if(drag)cancelDrag()});
