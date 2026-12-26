// A single north-up reference image embedded in the project. No external URLs.
(function(global){
'use strict';
const limit=8*1024*1024;
const mime=/^data:image\/(png|jpeg|webp);base64,/;
const supported='请选择有效的 PNG、JPG 或 WebP 图片。';
let cached=null;
function extent(box){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))return false;
  const [w,s,e,n]=box;
  return w>=-180&&w<e&&e<=180&&s>=-90&&s<n&&n<=90;
}
function imageType(bytes){
  if(bytes.length<24||bytes.length>limit)throw Error(supported);
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=i=>v.getUint32(i),u16=i=>v.getUint16(i);
  function checked(type,w,h){
    if(!w||!h)throw Error(supported);
    if(Math.max(w,h)>8192||w*h>25000000)throw Error('图片最长边须在 8192 像素以内，总像素不超过 2500 万。');
    return type
  }
  // Check signature and dimensions before allocating a decoded bitmap.
  if(u32(0)===0x89504e47&&u32(4)===0x0d0a1a0a&&u32(12)===0x49484452)
    return checked('png',u32(16),u32(20));
  if(u32(0)===0x52494646&&u32(8)===0x57454250&&bytes.length>=30){
    if(u32(12)===0x56503858)return checked('webp',1+(v.getUint32(24,true)&0xffffff),1+(v.getUint32(26,true)>>>8));
    if(u32(12)===0x5650384c&&bytes[20]===47){
      const size=v.getUint32(21,true);
      return checked('webp',1+(size&0x3fff),1+((size>>>14)&0x3fff))
    }
    if(u32(12)===0x56503820)return checked('webp',v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff);
  }
  if(u16(0)===0xffd8){
    for(let k=2;k+8<bytes.length;){
      if(bytes[k]!==255)break;
      while(bytes[k]===255)k++;
      if(k+8>=bytes.length)break;
      const marker=bytes[k++],length=u16(k);
      if(marker===218||marker===217||length<2)break;
      if(marker>=192&&marker<=207&&![196,200,204].includes(marker))return checked('jpeg',u16(k+5),u16(k+3));
      k+=length
    }
  }
  throw Error(supported)
}
async function decode(data){
  if(typeof data!=='string'||data.length>Math.ceil(limit/3)*4+30)throw Error(supported);
  const head=mime.exec(data);
  if(!head)throw Error(supported);
  const raw=atob(data.slice(head[0].length)),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  if(imageType(bytes)!==head[1])throw Error(supported);
  const image=new Image();
  image.src=data;
  try{await image.decode()}catch{throw Error('解码失败，请重新导出图片后再试。')}
  if(!image.naturalWidth||!image.naturalHeight||Math.max(image.naturalWidth,image.naturalHeight)>8192||image.naturalWidth*image.naturalHeight>25000000)throw Error(supported);
  return image
}
async function fileData(file){
  if(file.size>limit)throw Error('图片超过 8 MiB，请缩小或压缩后再试。');
  const bytes=new Uint8Array(await file.arrayBuffer()),type=imageType(bytes);
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reader.onabort=()=>reject(Error('无法读取此图片。'));
    reader.readAsDataURL(new Blob([bytes],{type:'image/'+type}))
  })
}
function corners(box){
  const [w,s,e,n]=box;
  return [CWGeo.project([w,n],P.origin),CWGeo.project([e,s],P.origin)]
}
function drawRaster(){
  const r=P.raster;
  if(!r||r.visible===false||!extent(r.bounds)||Math.abs(P.origin[0])>180||Math.abs(P.origin[1])>=90)return;
  if(!cached||cached.data!==r.data){
    const pending=cached={data:r.data};
    decode(r.data).then(img=>{
      if(cached===pending){pending.image=img;paint()}
    }).catch(()=>{if(cached===pending&&P.raster?.data===pending.data)toast('底图无法读取，请重新选择本地图片。')});
    return
  }
  if(!cached.image)return;
  const [[x,y],[east,south]]=corners(r.bounds).map(screen);
  if(![x,y,east,south].every(Number.isFinite)||x>=W||y>=H||east<=0||south<=0)return;
  ctx.save();
  ctx.globalAlpha=Number.isFinite(r.opacity)?clamp(r.opacity,0,1):.75;
  ctx.drawImage(cached.image,x,y,east-x,south-y);
  ctx.restore()
}
function rasterDialog(){
  if(Math.abs(P.origin[0])>180||Math.abs(P.origin[1])>=90){toast('请使用有效的 WGS 84 工程原点。');return}
  const active=P.raster,project=P;
  const fields=['西侧经度','南侧纬度','东侧经度','北侧纬度'];
  const viewport=()=>{
    const [west,north]=CWGeo.unproject(world([0,0]),P.origin);
    const [east,south]=CWGeo.unproject(world([W,H]),P.origin);
    return [west,south,east,north]
  };
  const opacity=Number.isFinite(active?.opacity)?Math.round(clamp(active.opacity,0,1)*100):75;
  popup('本地影像底图',`
    <div class="row">
      <div id="crThumb" style="width:88px;height:62px;display:grid;place-items:center;flex-shrink:0;overflow:hidden;border-radius:6px;background:var(--hover);color:var(--muted)">${icon('map')}</div>
      <div style="min-width:0;flex:1"><div id="crFile" class="ellipsis">未选择图片</div><small id="crDim">PNG、JPG 或 WebP · 最大 8 MiB</small></div>
      <input type="file" id="crInput" hidden accept="image/png,image/jpeg,image/webp">
      <button type="button" class="outline" id="crPick">${active?'更换图片':'选择图片'}</button>
    </div>
    <div class="stack">
      <div class="row"><h4>影像范围 · WGS 84</h4><div class="sp"></div><button id="crViewport" class="outline">使用当前视窗</button></div>
      <div class="grid">${fields.map((field,i)=>`<label class="field">${field}<input type="number" step="any" id="crEdge${i}"></label>`).join('')}</div>
      <small>使用北向上的图片，按四边经纬度铺满矩形区域。南纬、西经填负值。图片会随工程一起保存。</small>
    </div>
    <div class="row"><label><input id="crShow" class="switch" type="checkbox" ${active?.visible===false?'':'checked'}>显示底图</label><div class="sp"></div><label><input id="crLocate" type="checkbox">应用后定位到底图</label></div>
    <div class="row"><label for="crAlpha">不透明度</label><input id="crAlpha" style="flex:1" type="range" min="0" max="100" value="${opacity}"><output style="width:40px;text-align:right" id="crPct">${opacity}%</output></div>
    <div role="alert" id="crWarn" class="warn" hidden></div>
    <div class="row">${active?'<button id="crDelete" class="del">移除底图</button>':''}<div class="sp"></div><button id="crCancel">取消</button><button class="primary" id="crApply">应用底图</button></div>`);
  const q=id=>modal.querySelector('#cr'+id);
  const owner=q('Input'),preview=q('Thumb'),warn=q('Warn'),alpha=q('Alpha'),apply=q('Apply');
  const coords=fields.map((_,i)=>q('Edge'+i));
  let state=null,revision=0;
  const valid=()=>owner.isConnected&&modal.open&&project===P;
  const alertText=message=>{warn.textContent=message;warn.hidden=!message};
  const setBox=box=>coords.forEach((field,i)=>field.value=box[i].toFixed(9));
  setBox(extent(active?.bounds)?active.bounds:viewport());
  function update(){
    q('Pct').textContent=alpha.value+'%';
    preview.style.opacity=q('Show').checked?alpha.valueAsNumber/100:0
  }
  async function load(data,name){
    const id=++revision;
    alertText('');
    apply.disabled=true;
    try{
      const source=await data;
      const image=cached?.data===source&&cached.image?cached.image:await decode(source);
      if(id!==revision||!valid())return;
      state={name:String(name||'本地影像').slice(0,255),data:source,image};
      q('File').textContent=state.name;
      q('Dim').textContent=image.naturalWidth+' × '+image.naturalHeight+' 像素';
      const img=image.cloneNode();
      img.style.cssText='width:88px;height:62px;object-fit:contain';
      img.alt='';
      preview.replaceChildren(img);
      update()
    }catch(error){
      if(valid()&&id===revision)alertText(error.message||supported)
    }finally{if(id===revision)apply.disabled=!state}
  }
  apply.disabled=true;
  if(active)load(active.data,active.name);
  q('Pick').onclick=()=>owner.click();
  owner.onchange=()=>{
    const file=owner.files[0];owner.value='';
    if(!file)return;
    q('Show').checked=true;
    load(fileData(file),file.name)
  };
  q('Viewport').onclick=()=>{setBox(viewport());alertText('')};
  alpha.oninput=q('Show').onchange=update;
  q('Cancel').onclick=done;
  if(active)q('Delete').onclick=e=>{
    if(!valid())return;
    if(!e.currentTarget.dataset.confirm){
      e.currentTarget.dataset.confirm='yes';
      e.currentTarget.textContent='确认移除';
      alertText('将移除工程内的底图，磁盘中的原图片不受影响。');
      return
    }
    delete P.raster;cached=null;done();schedule();refresh();toast('已移除底图')
  };
  apply.onclick=()=>{
    if(!state||!valid())return;
    const box=coords.map(field=>field.valueAsNumber);
    if(!extent(box)){alertText('请填写有效边界。西侧经度应小于东侧，南侧纬度应小于北侧。');return}
    const points=corners(box);
    if(points[1][0]-points[0][0]<.01||points[1][1]-points[0][1]<.01){alertText('底图范围过小，请检查经纬度。');return}
    const visible=q('Show').checked,locate=q('Locate').checked;
    const {name,data,image}=state;
    P.raster={name,data,visible,bounds:box,opacity:alpha.valueAsNumber/100};
    cached={data,image};done();
    if(locate)fit([{points}],120);
    schedule();refresh();toast(visible?'已应用本地底图':'已隐藏底图')
  }
}
global.rasterDialog=rasterDialog;
global.drawRaster=drawRaster;
})(window);
