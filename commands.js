const choice=(k,i,t,s)=>`<button class="choice outline" data-a="${k}">${icon(i)}<span><b>${t}</b><small>${s}</small></span></button>`;
const val=(k,min=-1e7,max=1e7)=>{const n=$('#'+k)?.valueAsNumber;if(!Number.isFinite(n)||n<min||n>max)throw Error('请输入 '+min+' 到 '+max+' 之间的数字');return n};
function trouble(e){let m=e.message||String(e);if(!modal.open)toast(m,4800);else{let a=$('#error');if(!a){a=document.createElement('div');a.className='warn';a.id='error';$('.modalContent').append(a)}a.textContent=m}}
function help(){popup('城织 · 使用指南',`
 <p><b>1　调整道路</b><br>点击道路，拖动线段整体平移，拖白色节点改变走向。修改右侧半径与强度，观察周边建筑联动。磁铁开启时可吸附节点，按 Alt 暂停拖点吸附。</p>
 <p><b>2　塑造街区</b><br>拖框选取中心在框内的对象，或按 Shift 多选。在属性中输入横纵比例压缩街区。建筑保持原形，刚性组一同平移。锁定阻止联动，隐藏只影响显示和点选。</p>
 <p><b>3　绘制与检查</b><br>左侧工具逐点绘制，双击或 Enter 完成。节点工具可点浅蓝中点插入节点。建筑改形需要使用节点工具。检查页列出疑似冲突，自动避让后请复核。</p>
 <p><b>4　保存和交付</b><br>自动缓存仅在当前浏览器本机可用。用 Ctrl+S 单独保存 .cwmap。快照保存布局，恢复可撤销。工程菜单可另建副本。导出支持 UE5 脚本和 GeoJSON。</p>
 <div class="grid">${Object.values(tools).filter(t=>t[2]).map(t=>`<div><kbd>${t[2]}</kbd>　${t[1]}</div>`).join('')}</div>
 <small>空格 / 中键 平移　·　滚轮 缩放　·　F 全图　·　Shift+F 定位<br>Ctrl+Z / Y 撤销与重做　·　Esc 取消　·　Delete 删除<br>Ctrl+D 复制　·　Ctrl+G 成组　·　Ctrl+Shift+G 解组</small>
 <hr><small>CityWeaver 0.1　·　${esc(P.source)}<br>数据说明见 <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>　·　图标 Lucide</small>`)}
function saveBefore(){if(dirty){if(!db&&!confirm('本机缓存不可用，继续会丢失未保存的修改。仍然切换吗？'))return false;cache()}return true}
function replaceProject(p,sample=false){validate(p);if(!saveBefore())return;done();start(p,sample);schedule()}
let recent=[],appendMode=false;
async function projectMenu(){
 recent=((await readDb())||[]).filter(p=>p?.format==='cityweaver-1'&&p.id!==P.id).sort((a,b)=>b.updated-a.updated);
 popup('工程管理',`<div class="row">${field('当前工程名称','pname',P.name,'text','maxlength="85"')}<span style="align-self:end">${btn('rename',null,'改名','outline')}</span></div>
 <small style="user-select:text">工程编号　${esc(P.id)}<br>原点　${P.origin.map(n=>n.toFixed(6)).join('，')}</small>
 <div class="grid">${btn('blank','file-plus-2','空白工程','outline')}${btn('fork','git-branch','创建独立副本','outline')}${btn('sample','map','新建桂林示例','outline')}${btn('import','folder-open','打开或导入','outline')}</div>
 ${recent.length?'<h4>本机最近工程</h4>'+recent.slice(0,20).map((p,i)=>choice('recent:'+i,'file-clock',esc(p.name),p.features.length+' 个要素 · '+new Date(p.updated).toLocaleString())).join(''):''}<small>独立副本使用新的工程编号。向原 UE5 关卡增量更新时，请继续使用同一工程。</small>`)
}
function importMenu(){popup('导入现实城市',`
 ${choice('open','folder-open','打开工程或地图文件','城织 .cwmap、GeoJSON、OSM XML、Overpass JSON')}
 ${choice('online','globe','在线获取街区','按 WGS84 经纬度从 OpenStreetMap 获取小范围矢量数据')}
 ${check('append','追加至当前工程，跳过已有 ID',false)}
 <small>不勾选时新建工程。追加使用当前原点，适用于相邻街区。裁切过的同一条道路不会自动拼接。工程文件始终单独打开。</small>
 <hr>${choice('raster','image','添加本地影像底图','叠加北向朝上的航拍或卫星图片，仅作参考')}`)}
function online(){
 appendMode=!!$('#append')?.checked;const [x,y]=CWGeo.unproject([cam.x,cam.y],P.origin);
 popup('在线获取街区',`
 ${field('粘贴 OSM 地图链接以填入中心坐标（可选）','osmlink','','text','placeholder="https://www.openstreetmap.org/#map=…"')}
 ${field('工程名称','cityname',appendMode?P.name:'新城市街区','text',appendMode?'disabled':'')}
 <div class="grid">${field('中心经度','lon',x.toFixed(6))}${field('中心纬度','lat',y.toFixed(6))}${field('东西宽度 (m)','ew',1000)}${field('南北长度 (m)','ns',1000)}</div>
 ${btn('viewport','scan','使用当前地图视野','outline')}
 <small>WGS84 十进制度，东经和北纬为正。经纬度跨度各限 0.05°。<a href="https://www.openstreetmap.org" target="_blank" rel="noopener">在 OSM 查找地点</a>。下载仅发送所选范围到 Overpass 公共服务，服务繁忙时可导入本地文件。</small>
 ${btn('fetch','download',appendMode?'获取并追加':'获取并新建工程','primary')}`)
}
function applyData(city,name,append){
 if(!city.features.length)throw Error('没有可导入的要素');
 if(!append){replaceProject(project(name,city));return}
 const seen=new Set([...features(),...P.original].map(f=>f.id)),add=city.features.filter(f=>!seen.has(f.id));
 if(!add.length)throw Error('全部 ID 已存在，没有追加对象');
 done();commit(features().concat(add),[],P.original.concat(copy(add)),[...new Set([P.source,city.source])].join(' · '));fit();toast('已追加 '+add.length+' 个对象，跳过 '+(city.features.length-add.length)+' 个重复 ID')
}
async function loadFile(file,append){
 if(!file)return;const n=epoch;const text=await file.text();if(n!==epoch)return;
 let data=text.trimStart().startsWith('<')?text:JSON.parse(text);
 if(data.format==='cityweaver-1'){
   validate(data);if(data.id===P.id&&JSON.stringify(P.features)!==JSON.stringify(data.features)&&!confirm('同一工程编号的文件将替代本地缓存。确认打开该文件版本吗？'))return;
   replaceProject(data)
 }else applyData(CWGeo.parse(data,append?P.origin:undefined),file.name.replace(/\.[^.]+$/,''),append)
}
function versions(){popup('版本快照',`<div class="row">${field('快照名称','vname','方案 '+(P.snapshots.length+1),'text','maxlength="80"')}<span style="align-self:end">${btn('newSnap','plus','创建','primary')}</span></div>
 <small>保存当前要素、锁定与分组。原始参考图和底图在整个工程中共享，恢复布局可以撤销。</small>
 ${P.snapshots.map((s,i)=>`<div class="row"><div class="sp" style="min-width:0"><h4 class="ellipsis">${esc(s.name)}</h4><small>${new Date(s.time).toLocaleString()} · ${s.features.length} 项</small></div>${btn('restore:'+i,'history','恢复','outline')}${btn('dropSnap:'+i,'trash-2','','icon del','删除快照')}</div>`).join('')}`)}
function exportDialog(){popup('导出城市',`<p><b>${esc(P.name)}</b>　·　${P.features.length} 个对象</p><small>${P.id==='realTest'?'与配套的 CWGuilin 示例关卡使用同一组编号，可直接更新。':'该工程有独立编号。首次导入时请在空白关卡执行，避免与其他工程重叠。'}</small>
 ${choice('ue','box','下载 UE5 白模脚本','生成自包含 .py 文件，按工程编号和要素 ID 更新')}
 <small>在 UE5 启用 Python Editor Script Plugin 和 Geometry Script，重启后打开完整加载的关卡。通过「工具 → 执行 Python 脚本」运行下载文件，检查结果后再保存。只运行可信脚本。</small>
 <p class="warn">全部图层都会导出，含隐藏对象。手工修改前建议为 Actor 添加 CW_LOCK 标签。不会自动删除旧对象。白模使用平面地基，未还原地形、桥梁高差或内院孔洞。</p>
 ${choice('geo','file-json','下载 GeoJSON','WGS84 坐标，含要素编号、宽度、高度和属性')}
 ${choice('save','save','保存完整工程','包含原始地图、编辑结果、影像底图与版本快照')}`)}
async function dispatch(code){
 const [a,v]=code.split(':'),idx=Number(v);
 if(drag)return;
 switch(a){
 case 'close':done();break;
 case 'front':frontDialog();break;
 case 'spawn':generateFront();break;
 case 'left':case 'right':document.body.classList.toggle(a==='left'?'noLeft':'noRight');break;
 case 'project':await projectMenu();break;
 case 'rename':P.name=$('#pname').value.trim()||P.name;done();refresh();schedule();break;
 case 'blank':popup('空白工程',field('名称','pname','新建城市','text')+field('原点经度','lon',P.origin[0])+field('原点纬度','lat',P.origin[1])+btn('new',null,'新建','primary'));break;
 case 'new':replaceProject(project($('#pname').value.trim()||'新建城市',{origin:[val('lon',-180,180),val('lat',-89.99,89.99)],source:'自绘',features:[]}));break;
 case 'sample':replaceProject(project('桂林 · 王城与漓江',CWGuilin),true);break;
 case 'fork':case 'original':{let p=copy(objectData());p.id=uuid();p.name+=a==='fork'?' · 副本':' · 原图';if(a==='original'){p.features=copy(p.original);p.snapshots=[]}replaceProject(p);break}
 case 'recent':replaceProject(recent[idx]);break;
 case 'save':done();save();break;
 case 'help':help();break;
 case 'versions':versions();break;
 case 'newSnap':P.snapshots.unshift({name:$('#vname').value.trim()||'未命名',time:Date.now(),features:copy(features())});schedule();refresh();versions();break;
 case 'dropSnap':if(confirm('从工程中移除此快照？')){P.snapshots.splice(idx,1);schedule();refresh();versions()}break;
 case 'restore':done();commit(copy(P.snapshots[idx].features),[]);fit();break;
 case 'import':importMenu();break;
 case 'open':appendMode=$('#append').checked;$('#file').click();break;
 case 'online':online();break;
 case 'viewport':{let [x,y]=CWGeo.unproject([cam.x,cam.y],P.origin);$('#lon').value=x.toFixed(6);$('#lat').value=y.toFixed(6);$('#ew').value=rnd(W/cam.z);$('#ns').value=rnd(H/cam.z);break}
 case 'fetch':{
  const o=[val('lon',-180,180),val('lat',-89.99,89.99)],w=val('ew',1,6000)/2,h=val('ns',1,6000)/2,el=$('[data-a="fetch"]'),name=$('#cityname').value.trim()||'新城市街区',a=CWGeo.unproject([-w,h],o),b=CWGeo.unproject([w,-h],o),txt=el.innerHTML;
  el.disabled=true;el.textContent='正在获取地图…';$('#error')?.remove();
  try{const city=await CWGeo.fetchBox(...a,...b,appendMode?P.origin:undefined);if(el.isConnected&&modal.open)applyData(city,name,appendMode)}
  catch(e){if(el.isConnected&&modal.open)trouble(e)}finally{el.disabled=false;el.innerHTML=txt}break
 }
 case 'raster':rasterDialog();break;
 case 'rVis':P.raster.visible=!P.raster.visible;schedule();refresh();break;
 case 'export':exportDialog();break;
 case 'ue':CWUE.exportProject(P);done();toast('已导出脚本，请在 UE5 完整加载的关卡执行');break;
 case 'geo':download(P.name+'.geojson',JSON.stringify(CWGeo.toGeoJSON(P)));done();break;
 case 'view':popup('显示设置',toggle('grid','米制网格',opts.grid)+toggle('labels','地图标注',opts.labels)+toggle('snap','吸附节点',opts.snap)+btn('raster','image','影像底图设置','outline'));break;
 case 'snap':case 'labels':opts[a]=!opts[a];refresh();schedule();break;
 case 'list':queryType=queryType===v?'':v;layerUI();break;
 case 'visible':vis[v]=vis[v]===false;choose(sel.filter(id=>visible(get(id))),true);schedule();break;
 case 'locklayer':locks[v]=!locks[v];refresh();schedule();break;
 case 'find':focus([features()[idx].id]);tab='props';inspect();info.scrollTop=0;break;
 case 'fit':fit();break;
 case 'focus':if(sel.length)fit(chosen(),5);break;
 case 'in':case 'out':zoom(a==='in'?1.4:1/1.4);break;
 case 'tool':setTool(v);break;
 case 'mode':mode=v;tab='props';if(mode==='jump'){tool='select';draft=[];jumpAnalysis()}refresh();info.scrollTop=0;break;
 case 'analyze':{let values={jump:val('jump',0,80),climb:val('climb',0,200),drop:val('drop',0,500)};Object.assign(opts,values);jumpAnalysis();refresh();schedule();break}
 case 'tab':tab=v;refresh();info.scrollTop=0;break;
 case 'issue':{const it=issues[idx];focus([...new Set([it.a,it.b])]);break}
 case 'resolveAll':case 'resolve':{
  const ids=(a==='resolveAll'?features():chosen()).filter(f=>f.type==='building'&&!locked(f)&&!f.group&&!f.lockPosition).map(f=>f.id);
  if(!ids.length)return toast('请先选中未锁定、未成组的建筑');
  let fs=CWTopo.resolve(features(),ids),n=issues.length;if(!fs.some((f,i)=>f!==features()[i]))return toast('没有可以自动避让的建筑');
  commit(fs);toast('疑似冲突从 '+n+' 处变为 '+issues.length+' 处');break
 }
 case 'undo':if(draft.length){draft.pop();updateHint();paint()}else historyMove(undo,redo);break;
 case 'redo':historyMove(redo,undo);break;
 case 'all':choose(features().filter(visible).map(f=>f.id));break;
 case 'delete':removeSelected();break;
 case 'duplicate':{
  if(!sel.length)return;let added=chosen().map(f=>({...f,group:null,locked:false,id:'cw-'+uuid(),name:f.name+' 副本',nodeIds:undefined,points:f.points.map(([x,y])=>[x+12,y+12])}));
  commit(features().concat(added),added.map(f=>f.id));break
 }
 case 'lock':{const lock=!chosen().every(f=>f.locked);if(chosen().some(f=>locks[f.type]))return toast('请先在图层面板解锁');const selected=new Set(sel);commit(features().map(f=>selected.has(f.id)?{...f,locked:lock}:f));break}
 case 'group':case 'ungroup':{
  if(!sel.length||a==='group'&&sel.length<2)return toast('请至少选择两个对象');
  const groups=new Set(chosen().map(f=>f.group).filter(Boolean)),group=a==='group'?uuid():null,ids=new Set(sel);
  const full=features().filter(f=>ids.has(f.id)||groups.has(f.group));if(full.some(locked))return toast('请先解锁组内对象');
  commit(features().map(f=>ids.has(f.id)||groups.has(f.group)?{...f,group}:f),full.map(f=>f.id));break
 }
 case 'resize':reportMove(strip(CWTopo.resize(prepared(),sel,val('sx',1,1000)/100,val('sy',1,1000)/100)));break
 }
}


function applyField(el){
 const k=el.id;
 if(k==='search'||k==='file'||!k)return;
 if(['follow','rotate','water','waterLine','grid','labels','snap'].includes(k)){
  opts[k]=el.checked;if(k==='waterLine')draft=[];schedule();refresh();return
 }
 if(modal.open||!sel.length)return;
 switch(k){
 case 'fname':if(el.value.trim())editSelected(f=>({...f,name:el.value.trim()}));else inspect();break;
 case 'role':editSelected(f=>({...f,role:el.value,name:f.name==='玩法标记'?el.value:f.name}));break;
 case 'fheight':case 'fwidth':{
  const n=val(k,.01,5000);editSelected(f=>f.lockSize?f:k==='fheight'?(f.type==='building'?{...f,height:n,estimatedHeight:false}:f):{...f,width:n});break
 }
 case 'fscale':case 'fangle':{
  const s=k==='fscale'?val(k,1,1000)/100:1,a=k==='fangle'?val(k,-3600,3600)*Math.PI/180:0;
  editSelected(f=>{const [x,y]=center(f),u=s*Math.cos(a),v=s*Math.sin(a);return {...f,points:f.points.map(([i,j])=>[x+(i-x)*u-(j-y)*v,y+(j-y)*u+(i-x)*v])}});break
 }
 case 'fx':case 'fy':{let [x,y]=center(get(sel[0]));reportMove(strip(CWTopo.move(prepared(),sel,k==='fx'?val(k)-x:0,k==='fy'?val(k)-y:0)));break}
 case 'lockSize':case 'lockRotation':case 'lockPosition':editSelected(f=>({...f,[k]:el.checked}));break;
 }
}
document.addEventListener('change',e=>{try{let open=info.querySelector('details')?.open;applyField(e.target);if(open&&info.querySelector('details'))info.querySelector('details').open=true}catch(err){trouble(err);inspect()}});
document.addEventListener('input',e=>{const el=e.target,k=el.dataset.range;
 if(el.id==='osmlink'){let pair=el.value.match(/#map=[0-9.]+\/(-?[0-9.]+)\/(-?[0-9.]+)/);if(pair){$('#lon').value=+pair[2];$('#lat').value=+pair[1]}return}
 if(!k)return;opts[k]=el.valueAsNumber;$('#val'+k).textContent=rnd(opts[k]*el.dataset.m)+' '+el.dataset.unit;schedule();paint()});
document.addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(b)dispatch(b.dataset.a).catch(trouble)});
$('#search').oninput=()=>{layerUI();$('#layerArea').scrollTop=0};
$('#file').onchange=async e=>{try{await loadFile(e.target.files[0],appendMode)}catch(err){trouble(err)}finally{e.target.value=''}};
window.addEventListener('dragover',e=>e.preventDefault());
window.addEventListener('drop',e=>{e.preventDefault();if(!modal.open&&!drag)loadFile(e.dataTransfer.files[0],false).catch(trouble)});
$$('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
if(innerWidth<=960)document.body.classList.add('noLeft','noRight');
size();new ResizeObserver(size).observe(canvas);new ResizeObserver(size).observe(mini);
boot().catch(e=>{console.error(e);trouble(e)});

function frontDialog(){
 if(locks.building)throw Error('请先解锁建筑图层');
 popup('沿街生成建筑',`<div class="grid">${field('临街面宽 (m)','lotWidth',12)}${field('建筑进深 (m)','lotDepth',14)}${field('建筑间距 (m)','lotGap',3)}${field('距路边 (m)','lotSetback',3)}${field('楼高 (m)','lotHeight',10)}<label class="field">沿绘制方向<select id="lotSide"><option value="both">两侧</option><option value="left">左侧</option><option value="right">右侧</option></select></label></div><small>在 ${chosen().filter(f=>f.type==='road').length} 条选中道路旁排布一排矩形建筑，最多 300 栋。跳过建筑、道路、绿地和水域占用的位置。结果为游戏设计，可撤销。</small>${btn('spawn','building-2','生成并选中新建筑','primary')}`)
}
function generateFront(){
 const created=CWFront.generate(features(),sel,{width:val('lotWidth',2,200),depth:val('lotDepth',2,200),gap:val('lotGap',0,100),setback:val('lotSetback',0,100),height:val('lotHeight',1,1000),side:$('#lotSide').value,limit:300});
 if(!created.length)throw Error('沿街没有足够空地。可尝试缩小面宽和进深，或选择更空旷的路段。');
 done();vis.building=true;commit(features().concat(created),created.map(f=>f.id));info.scrollTop=0;toast('已生成 '+created.length+' 栋建筑，可撤销')
}
