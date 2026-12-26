const field=(label,key,value,kind='number',attr='')=>`<label class="field">${label}<input id="${key}" type="${kind}" value="${esc(value)}" ${attr} ${kind==='number'?'step="any"':''}></label>`;
const toggle=(key,label,val,dis=false)=>`<label class="row">${label}<span class="sp"></span><input type="checkbox" class="switch" id="${key}" ${val?'checked':''} ${dis?'disabled':''}></label>`;
const check=(key,label,val)=>`<label><input type="checkbox" id="${key}" ${val?'checked':''}>${label}</label>`;
const range=(name,k,min,max,step,unit,m=1)=>`<div><div class="row">${name}<span class="sp"></span><b class="num" id="val${k}">${rnd(opts[k]*m)} ${unit}</b></div><input type="range" aria-label="${name}" data-range="${k}" data-unit="${unit}" data-m="${m}" value="${opts[k]}" min="${min}" max="${max}" step="${step}"></div>`;
const typeIcon=t=>`<span style="color:${types[t][2]}">${icon(types[t][1])}</span>`;
function rows(fs){return fs.slice(0,150).map(f=>`<button class="result ${sel.includes(f.id)?'on':''}" data-a="find:${features().indexOf(f)}" title="${esc(f.id)}">${typeIcon(f.type)}<span class="ellipsis">${esc(f.name)}</span>${locked(f)?icon('lock'):''}</button>`).join('')+(fs.length>150?'<small>显示前 150 项，可用搜索缩小范围</small>':'')}
function layerUI(){
 const q=$('#search').value.trim().toLowerCase(),root=$('#layerArea'),picked=new Set(chosen().map(f=>f.type));
 if(q){const fs=features().filter(f=>(f.id+' '+f.name).toLowerCase().includes(q));root.innerHTML=`<div class="cap">${fs.length} 个结果</div>`+rows(fs);return}
 root.innerHTML=`<div class="cap">要素图层</div>`+Object.entries(types).map(([t,a])=>{
  let fs=features().filter(f=>f.type===t);return `<div class="layer row ${picked.has(t)?'sel':''} ${vis[t]===false?'off':''}">
  <button class="feat" data-a="list:${t}" title="显示或收起对象列表">${typeIcon(t)}${a[0]}<small>${fs.length}</small></button>
  ${btn('locklayer:'+t,locks[t]?'lock':'lock-open','','icon','图层锁定 / 解锁')}${btn('visible:'+t,vis[t]===false?'eye-off':'eye','','icon','显示 / 隐藏')}</div>${queryType===t?rows(fs):''}`
 }).join('')+`<div class="cap" style="margin-top:18px">参考图层</div><div class="layer row"><button class="feat" data-a="raster">${icon('image')}${P.raster?'影像底图':'添加影像底图'}</button>${P.raster?btn('rVis',P.raster.visible?'eye':'eye-off','','icon','切换底图'):btn('raster','plus','','icon','添加本地影像')}</div><div class="layer row"><button class="feat" data-a="labels">${icon('baseline')}地图标注</button>${btn('labels',opts.labels?'eye':'eye-off','','icon','显示标注')}</div>`
}
function updateHint(){
 const hs={select:sel.length?'拖动移动 · Shift 多选 · 空格平移':'点选或框选 · 滚轮缩放 · 空格平移',hand:'拖动画布 · 滚轮缩放',box:'拖框选择中心在框内的对象 · Shift 追加',node:'拖动顶点 · 点线段中点加点 · Delete 删除选中顶点',brush:'拖动推移范围内的要素 · 建筑保持原形',marker:'单击放置标记',ruler:'单击测距 · 双击结束'};
 $('#hint').textContent=mode==='jump'&&tool==='select'?'选择起点，再按 Shift 选择终点':draft.length?'已绘制 '+rnd(measure([...draft,cursor]))+' m · Enter 完成 · Esc 取消':hs[tool]||'逐点绘制 · 双击或 Enter 完成 · Esc 取消'
}
function renderUI(){
 $('#project').innerHTML='<span>'+esc(P.name)+'</span>'+icon('chevron-down');$('#undo').disabled=!undo.length;$('#redo').disabled=!redo.length;
 $('#modes').innerHTML=Object.entries(modes).map(([k,[i,t]])=>btn('mode:'+k,i,t,k===mode?'on':'')).join('');
 $('#tabs').innerHTML=btn('tab:props',null,'属性',tab==='props'?'on':'')+btn('tab:audit',null,'检查 '+issues.length,tab==='audit'?'on':'');
 $('#tools').innerHTML=Object.entries(tools).map(([k,[i,n,s]])=>(['node','road','ruler'].includes(k)?'<hr>':'')+btn('tool:'+k,i,'','icon '+(k===tool?'on':''),n+(s?'  '+s:''))).join('');
 $('#snap').classList.toggle('on',opts.snap);$('#vcount').textContent=P.snapshots.length;
 $('#total').textContent=features().length+' 个对象　·　已选 '+sel.length;
 $('#legend').innerHTML=mode==='height'?[6,12,24,50,51].map((h,i)=>`<i style="background:${heightColor(h)}"></i>${['≤6','12','24','50','>50 m'][i]}`).join(''):mode==='compare'?'<i style="background:#c77d45"></i>原图虚线 <i style="background:#0c8974"></i>编辑轮廓':mode==='jump'?'<i style="background:#95cabd"></i>有连接 <i style="background:#dac7b9"></i>孤立屋顶':'';
 layerUI();inspect();updateHint()
}
function analyzePanel(){
 const est=features().filter(f=>f.type==='building'&&f.estimatedHeight).length;
 if(mode==='height')return `<div class="block"><h3>建筑高度</h3><small>单位为米。${est} 栋建筑使用估算值，以 ≈ 标识。选中建筑即可校正高度。</small></div>`;
 if(mode==='compare')return `<div class="block"><h3>原始轮廓对照</h3>${range('原图透明度','compare',0,100,1,'％')}<small>棕色虚线保留原始位置，绿色显示新增或移动的轮廓。</small>${btn('original',null,'查看原图副本','outline')}</div>`;
 if(mode!=='jump')return '';
 return `<div class="block"><h3>屋顶通行分析</h3><div class="grid">${field('跳远上限 m','jump',opts.jump)}${field('可上攀 m','climb',opts.climb)}${field('可下落 m','drop',opts.drop)}<div style="align-self:end">${btn('analyze',null,'重新分析','outline wide')}</div></div>
 <b>${jumps.links.length} 对候选连接 · ${jumps.isolated.length} 栋孤立</b>
 ${sel.length===2&&sel.every(id=>get(id)?.type==='building')?'<span class="badge">'+(pathIds.length?'最少 '+(pathIds.length-1)+' 跳':'未找到可行路线')+'</span>':''}
 <small>按轮廓间距与高差初筛。${est} 栋使用估算高度，需在游戏中验证。</small></div>`
}
function followUI(){
 const r=tool==='brush';return `<div class="block"><div class="row"><h3>${icon(r?'brush':'workflow')}${r?'柔性推移':'拓扑联动'}</h3>${r?'':toggle('follow','',opts.follow)}</div>
 ${opts.follow||r?range('影响半径','radius',5,250,1,'m')+range('移动强度','strength',0,1,.01,'%',100)+(r?'':toggle('rotate','沿街建筑跟随旋转',opts.rotate)+toggle('water','水系带动沿岸道路',opts.water)):''}
 <small>${r?'按距离衰减推移。建筑只移动位置，保持原有形状。':opts.follow?'建筑按最近道路跟随，保持长宽比例。共享路口会同步移动。':'建筑不会自动跟随，路口连接仍保留。'}</small></div>`
}
function single(f){
 const b=bounds([f]),t=f.type,shape=closed(f),l=locked(f),isB=t==='building',dis=l?'disabled':'',pos=f.lockPosition||l?'disabled':'';
 let values=t==='marker'?['东向',rnd(b.x)+' m','南向',rnd(b.y)+' m']:['节点',f.points.length,shape?'面积':'长度',rnd(shape?area(f.points):measure(f.points))+(shape?' m²':' m')];
 return `<div class="block">
 <div class="row"><span class="headicon">${icon(types[t][1])}</span><div style="min-width:0"><h3 class="ellipsis" style="display:block" title="${esc(f.name)}">${esc(f.name)}</h3><small class="ellipsis" style="display:block;user-select:text">${esc(f.id)}</small></div><span class="sp"></span>${btn('lock',l?'lock':'lock-open','','icon '+(l?'on':''),'锁定 / 解锁')}</div>
 <div class="stats row"><div><span>${values[0]}</span><b>${values[1]}</b></div><div><span>${values[2]}</span><b>${values[3]}</b></div><div><span>类型</span><b>${types[t][3]}</b></div></div>
 ${field('名称','fname',f.name,'text',dis)}
 ${!shape&&t!=='marker'?field('宽度 (m)','fwidth',rnd(f.width),'number',l||f.lockSize?'disabled':''):''}
 ${isB?`<div class="grid">${field('高度 (m)'+(f.estimatedHeight?' · 估算':''),'fheight',rnd(f.height),'number',l||f.lockSize?'disabled':'')}${field('等比缩放 (%)','fscale',100,'number',l||f.lockSize?'disabled':'')}</div>
 ${field('顺时针旋转 (°)','fangle',0,'number',l||f.lockRotation?'disabled':'')}`:''}
 ${t==='marker'?`<label class="field">用途<select id="role" ${dis}>${['地标','安全屋','出生点','任务','物资','感染者','跑酷节点','地下入口'].map(k=>`<option ${k===f.role?'selected':''}>${k}</option>`).join('')}</select></label>`:''}
 <details><summary>坐标与锁定</summary><div class="grid">${field('中心 X (m)','fx',rnd(b.x),'number',pos)}${field('中心 Y (m)','fy',rnd(b.y),'number',pos)}</div>
 <div class="row wrap" style="margin-top:7px">${check('lockPosition','位置',f.lockPosition)}${check('lockRotation','朝向',f.lockRotation)}${check('lockSize','尺寸',f.lockSize)}</div></details>
 ${t==='road'?btn('front','building-2','沿街生成建筑','outline'):''}
 ${f.group?btn('ungroup','ungroup','解除刚性组','outline'):''}
 <div class="row">${t==='marker'?'':btn('tool:node','pen-tool','编辑节点','outline sp')}${btn('focus','focus','','icon outline','定位 Shift+F')}${btn('duplicate','copy','','icon outline','复制 Ctrl+D')}${btn('delete','trash-2','','icon outline del','删除')}</div></div>`
}
function multi(fs){
 return `<div class="block"><h3>已选 ${fs.length} 个对象</h3><small>${fs.filter(f=>f.type==='building').length} 栋建筑 · ${fs.filter(locked).length} 个已锁定</small><div class="row split">${btn('group','group','成组','outline')}${btn('ungroup','ungroup','解组','outline')}</div>
 ${fs.some(f=>f.type==='road')?btn('front','building-2','沿街生成建筑','outline'):''}<h4>区域压缩与扩张</h4><div class="grid">${field('横向 (%)','sx',100)}${field('纵向 (%)','sy',100)}</div>${btn('resize','scaling','应用区域变换','primary')}<small>以选区中心为基准，仅调整建筑位置，保留建筑外形和尺寸。</small>
 ${fs.some(f=>f.type==='building')?field('批量设置建筑高度 (m)','fheight',''):''}
 <div class="row split">${btn('lock','lock','','outline icon','锁定 / 解锁')}${btn('focus','focus','','outline icon','定位')}${btn('duplicate','copy','','outline icon','复制')}${btn('delete','trash-2','','outline icon del','删除')}</div></div>`
}
function inspect(){
 const fs=chosen(),fresh=issues.filter(i=>i.fresh).length;
 if(tab==='audit'){
  info.innerHTML=`<div class="block"><h3>${icon('scan-line')}空间检查</h3><div class="stats row"><b>新增 ${fresh}</b><span>原有 ${issues.length-fresh}</span></div><small>按二维轮廓与道路宽度检查。入口、桥下空间等需要人工判断。选中条目可定位。</small>${btn('resolve',null,'尝试避让选中建筑','outline')}${btn('resolveAll',null,'尝试全图避让','outline')}<small>最多平移 40 m，跳过锁定与成组建筑。保留尺寸，可撤销。</small></div>
  <div class="block">${issues.slice(0,250).map((i,j)=>`<button class="result" style="height:auto;padding:6px;gap:10px" data-a="issue:${j}"><span style="flex:none;color:${i.fresh?'#be5823':'#8a7b68'}">${icon('triangle-alert')}</span><span class="ellipsis">${esc(i.kind)}${i.fresh?' · 新增':''}<small class="ellipsis" style="display:block">${esc(get(i.a)?.name)}${i.a===i.b?'':' / '+esc(get(i.b)?.name)}</small></span></button>`).join('')||'未发现冲突'}${issues.length>250?'<small>显示前 250 项</small>':''}</div>`;return
 }
 let form=fs.length===1?single(fs[0]):fs.length?multi(fs):`<div class="block"><h3>${icon('mouse-pointer-2')}选择对象</h3><p class="muted">单击查看属性，拖框选择街区。选中道路后，拖动线段或白色节点即可调整布局。</p>${btn('all','square-dashed','全选可见对象','outline')}</div>`;
 info.innerHTML=analyzePanel()+(tool==='brush'?followUI():'')+(tool==='water'?`<div class="block">${toggle('waterLine','按河流中心线绘制',opts.waterLine)}</div>`:'')+form+(tool!=='brush'?followUI():'')+(fresh?`<div class="block">${btn('tab:audit','triangle-alert',fresh+' 处新增冲突待检查','warn')}</div>`:'');
}
