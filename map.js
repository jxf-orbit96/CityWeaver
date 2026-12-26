const screen=([x,y])=>[(x-cam.x)*cam.z+W/2,(y-cam.y)*cam.z+H/2],world=([x,y])=>[(x-W/2)/cam.z+cam.x,(y-H/2)/cam.z+cam.y];
const pointer=e=>{let r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
const order=['zone','park','water','road','building','marker'];
let miniCam,jumps={links:[],isolated:[]},pathIds=[],highlight=new Set(),jumpSet=new Set(),raf,mouseIn=false;
function jumpAnalysis(){jumps=CWJump.analyze(features(),opts);jumpSet=new Set(jumps.isolated);pathIds=sel.length===2&&sel.every(id=>get(id)?.type==='building')?CWJump.route(jumps,...sel):[]}
function resizeCanvas(el){const r=el.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);el.width=Math.round(r.width*d);el.height=Math.round(r.height*d);el.getContext('2d').setTransform(d,0,0,d,0,0);return [r.width,r.height]}
function size(){[W,H]=resizeCanvas(canvas);resizeCanvas(mini);paint()}
function zoom(k,p=[W/2,H/2]){const a=world(p);cam.z=clamp(cam.z*k,.001,120);const b=world(p);cam.x+=a[0]-b[0];cam.y+=a[1]-b[1];paint()}
function paint(){if(!raf)raf=requestAnimationFrame(()=>{raf=null;if(P)draw()})}
function drawMini(){
 const w=mini.clientWidth,h=mini.clientHeight;if(!w||!h)return;
 const c=mini.getContext('2d'),b=bounds(features()),z=Math.min((w-6)/(b.w||1),(h-6)/(b.h||1));
 miniCam={...b,z};c.fillStyle='#edf0ed';c.fillRect(0,0,w,h);c.save();c.translate(w/2,h/2);c.scale(z,z);c.translate(-b.x,-b.y);
 const palette={water:'#91cddd',park:'#b5d8bf',road:'#fff',building:'#a9b3b3'};
 for(const t of ['park','water','road','building'])for(const f of features())if(f.type===t&&visible(f)){
  c.beginPath();for(let p of f.points)c.lineTo(...p);c.strokeStyle=c.fillStyle=palette[t];c.lineWidth=Math.max(f.width||1,1/z);if(closed(f))c.fill();else c.stroke()
 }
 c.fillStyle='#107d7513';c.strokeStyle='#107d75';c.lineWidth=1.6/z;let r=[cam.x-W/(2*cam.z),cam.y-H/(2*cam.z),W/cam.z,H/cam.z];c.fillRect(...r);c.strokeRect(...r);c.restore()
}
mini.onpointerdown=e=>{if(!miniCam)return;cam.x=miniCam.x+(e.offsetX-mini.clientWidth/2)/miniCam.z;cam.y=miniCam.y+(e.offsetY-mini.clientHeight/2)/miniCam.z;paint()};
function trace(ps,loop){ctx.beginPath();for(const p of ps)ctx.lineTo(...p);if(loop)ctx.closePath()}
function stroke(c,w=1,d=[]){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.setLineDash(d);ctx.stroke();ctx.setLineDash([])}
function fill(c){ctx.fillStyle=c;ctx.fill()}
function dot(p,r,c,s='',w=1){ctx.beginPath();ctx.arc(p[0],p[1],r,0,Math.PI*2);fill(c);if(s)stroke(s,w)}
function line(a,b,c,w=1,d=[]){trace([a,b]);stroke(c,w,d)}
function label(p,name,color,size=12,angle=0,bold=500,halo='#fffc'){ctx.save();ctx.translate(...p);ctx.rotate(angle);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=bold+' '+size+'px "Microsoft YaHei",sans-serif';ctx.strokeStyle=halo;ctx.lineWidth=3;ctx.strokeText(name,0,0);ctx.fillStyle=color;ctx.fillText(name,0,0);ctx.restore()}
function heightColor(h){return h<=6?'#c2e4d8':h<=12?'#83c3b3':h<=24?'#388f92':h<=50?'#3c6488':'#514374'}
function draw(){
 const z=cam.z,c=ctx,fs=drag?.preview||features(),selected=new Set(sel),warnings=new Set(issues.filter(i=>tab==='audit'||i.fresh).flatMap(i=>[i.a,i.b]));
 c.lineJoin=c.lineCap='round';c.fillStyle='#efeee7';c.fillRect(0,0,W,H);
 if(opts.grid){
  const step=10**Math.ceil(Math.log10(30/z)),dz=step*z,[x,y]=screen([0,0]);
  for(let i=x%dz;i<W;i+=dz)line([i,0],[i,H],'#334b571a');
  for(let i=y%dz;i<H;i+=dz)line([0,i],[W,i],'#334b571a')
 }
 if(P.raster&&P.raster.visible!==false)drawRaster();
 const list=Object.fromEntries(order.map(k=>[k,[]])),all=[];
 for(let i=0;i<fs.length;i++){
  const f=fs[i];if(!visible(f))continue;
  const ps=f.points.map(screen),w=f.width*z;
  if(ps.every(p=>p[0]<-w-50)||ps.every(p=>p[0]>W+w+50)||ps.every(p=>p[1]<-w-50)||ps.every(p=>p[1]>H+w+50))continue;
  const item={f,ps,w,i};list[f.type].push(item);all.push(item)
 }
 c.save();if(P.raster?.visible)c.globalAlpha=.77;
 for(let {ps,f} of list.zone){trace(ps,true);fill(f.custom?'#d39c6d3b':'#e6e2d654');stroke('#b5ac936e',1,[4,4])}
 for(let {ps,f} of list.park){trace(ps,true);fill('#c7dfc1');stroke('#a8c8a4');c.save();c.clip();let b=bounds([{points:ps}]);for(let y=b.y-b.h/2;y<b.y+b.h/2&&y<H;y+=13){if(y<0){y=0;continue}for(let x=Math.max(0,b.x-b.w/2);x<b.x+b.w/2&&x<W;x+=13)dot([x+Math.sin(y)*4,y+Math.sin(x)*3],1.45,'#91bb913f')}c.restore()}
 for(let {ps,f,w} of list.water){trace(ps,closed(f));if(closed(f)){fill('#a9d9e7');stroke('#7bbccd',1.2);c.save();c.clip();stroke('#85c7d8',7);stroke('#c5e8ef',4);c.restore()}else stroke('#a9d9e7',Math.max(2,w))}
 for(let layer=0;layer<2;layer++)for(let {ps,f,w} of list.road){trace(ps,false);stroke(layer?(w<3?'#fffc':'#fffefb'):'#c9c8bb',Math.max(1.8,w)+(layer?0:1.7))}
 for(let {ps,w} of list.road)if(w>=14){trace(ps);stroke('#c4b899ab',1,[7,6])}
 for(let {ps,f} of list.building){
  const d=clamp(f.height*z*.19,1.5,6);trace(ps.map(([x,y])=>[x+d*.65,y+d]),true);fill('#53636a35');
  trace(ps,true);fill(mode==='height'?heightColor(f.height):mode==='jump'?(jumpSet.has(f.id)?'#dac7b9':'#95cabd'):'#d5d8d8');stroke('#98a4a8',.95);
  if(z>1.4){c.save();c.clip();trace(ps.map(([x,y])=>[x+1,y+1]),true);stroke('#ffffff72');c.restore()}
 }
 c.restore();
 if(mode==='compare'){
  const alpha=opts.compare/100;
  c.save();c.globalAlpha=alpha;
  for(const f of P.original)if(visible(f)){let ps=f.points.map(screen);trace(ps,closed(f));if(f.type==='marker')dot(ps[0],4,'#c77d45');else stroke('#c77d45',f.type==='road'?2:1.4,[4,3])}
  c.restore();
  for(const {f,ps} of all)if(JSON.stringify(osMap.get(f.id)?.points)!==JSON.stringify(f.points)){trace(ps,closed(f));if(f.type==='marker')dot(ps[0],6,'#0c8974');else stroke('#0c8974',2)}
 }
 if(mode==='jump'&&vis.building!==false){
  for(const l of jumps.links){const a=screen(l.p),b=screen(l.q);line(a,b,'#006e65',2);dot(a,2,'#fff','#006e65');dot(b,2,'#fff','#006e65')}
  if(pathIds.length>1){trace(pathIds.map(id=>screen(center(get(id)))));stroke('#fff',5);stroke('#6751c2',3)}
 }
 for(const {f,ps,w,i} of all){
  if(f.type==='marker')continue;
  const s=selected.has(f.id),moving=drag?.preview&&features()[i]!==f,hot=f.id===hover&&!drag,highlighted=highlight.has(f.id)&&!drag;
  if(!(s||moving||hot||warnings.has(f.id)||highlighted))continue;
  const color=s?'#1768ed':moving||highlighted?'#008673':hot?'#6195ce':'#d46836';trace(ps,closed(f));
  if(closed(f)){fill(color+'32');stroke(color,s?2.4:1.6)}
  else {stroke(color+'30',Math.max(3,w+5));stroke(color,s?3:1.8)}
 }
 if(opts.labels){
  const used=[];
  function nameAt([x,y],name,col,size,ang=0,weight=500,halo){
   if(!name||x<-15||x>W+15||y<0||y>H||/^(建筑|道路|绿地|区域|水系|地标|公路|未命名)\s*\d+/.test(name))return;
   const r=name.length*size/2,bx=Math.abs(Math.cos(ang))*r+6,by=Math.abs(Math.sin(ang))*r+7;
   if(used.some(b=>Math.abs(x-b.x)<bx+b.bx&&Math.abs(y-b.y)<by+b.by+3))return;
   used.push({x,y,bx,by});label([x,y],name,col,size,ang,weight,halo)
  }
  for(const {f,ps} of list.marker)nameAt([ps[0][0],ps[0][1]-18],f.name,'#51435a',12,0,600);
  for(const {f,ps} of list.road.sort((a,b)=>Number(selected.has(b.f.id))-Number(selected.has(a.f.id))||b.w-a.w)){
   const d=measure(ps);if(d<Math.max(55,f.name.length*14))continue;
   let m=d*.5;
   for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i],len=dist(a,b);if(m>len||!len){m-=len;continue}
    let angle=Math.atan2(b[1]-a[1],b[0]-a[0]);if(Math.abs(angle)>Math.PI/2)angle+=Math.PI;
    const s=selected.has(f.id);nameAt([a[0]+(b[0]-a[0])*m/len+(s?Math.sin(angle)*14:0),a[1]+(b[1]-a[1])*m/len-(s?Math.cos(angle)*14:0)],f.name,s?'#0a55ce':'#666c67',s?13:11,angle,s?650:500);break}
  }
  for(const t of ['water','park','zone','building'])for(const {f,ps} of list[t]){
   const b=bounds([{points:ps}]);let name=f.name;
   if(t==='building'&&mode==='height')name=(f.estimatedHeight?'≈':'')+rnd(f.height)+'m';
   if(b.w<name.length*10||b.h<15)continue;
   if(t==='water'&&b.h>120&&b.w>52&&name.length<=4){nameAt([b.x,b.y],[...name].join('  '),'#347d94',16,-1.28,600,'#b4dfed');continue}
   nameAt([b.x,b.y],name,({water:'#347d94',park:'#49825b',zone:'#8b755a',building:'#445460'})[t],t==='zone'?14:12,0,550)
  }
 }
 for(const {f,ps} of list.marker){dot(ps[0],selected.has(f.id)?9:6,selected.has(f.id)?'#1768ed':'#946391','#fff',2);dot(ps[0],2,'white')}
 if(sel.length===1){
  let one=all.find(q=>selected.has(q.f.id));if(one&&one.f.type!=='marker'&&(tool==='node'||tool==='select'&&!closed(one.f))){
   const {f,ps}=one;
   if(tool==='node'&&!locked(f))for(let i=0;i<ps.length-(closed(f)?0:1);i++){const a=ps[i],b=ps[(i+1)%ps.length];if(dist(a,b)>23)dot([(a[0]+b[0])/2,(a[1]+b[1])/2],3,'#b1d3ff','#1768ed')}
   ps.forEach((p,i)=>dot(p,i===selectedNode?6:4.3,i===selectedNode?'#1768ed':'#fff','#1768ed',2))
  }
 }
 if(drag?.kind==='box'){let a=screen(drag.start),b=screen(cursor);trace([a,[b[0],a[1]],b,[a[0],b[1]]],true);fill('#1768ed18');stroke('#1768ed',1.2,[4,4])}
 if(tool==='brush'&&mouseIn){dot(screen(drag?.start||cursor),opts.radius*z,'#108e811a','#108e81',1.5)}
 if(draft.length){
  let ps=[...draft,magnet(cursor)].map(screen);trace(ps,isPolygon());if(isPolygon())fill('#0a846d1f');stroke('#007d68',2,[6,4]);for(let p of ps)dot(p,4,'white','#007d68',2)
 }
 let scale=10**Math.floor(Math.log10(87/z));if(scale*z<=17)scale*=5;else if(scale*z<=43)scale*=2;
 $('#scale').style.width=scale*z+'px';$('#scale').textContent=scale>=1000?rnd(scale/1000)+' km':rnd(scale)+' m';
 drawMini();
}

