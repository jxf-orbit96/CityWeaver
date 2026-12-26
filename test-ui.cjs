const {chromium}=require(process.env.PW_PACKAGE||process.env.TEMP+'/cw-dev-20261226/package');
const path=require('path'),fs=require('fs'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1480,height:900},acceptDownloads:true});const errors=[];
 p.on('pageerror',e=>{errors.push(e);console.error(e.stack)});p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 p.on('dialog',d=>d.accept());p.setDefaultTimeout(3800);
 await p.goto(pathToFileURL(path.resolve('CityWeaver.html')).href);
 await p.waitForTimeout(450);const outDir=process.env.CW_SCREENSHOTS||path.join(require('os').tmpdir(),'cw-dev-20261226');fs.mkdirSync(outDir,{recursive:true});const shot=async n=>{await p.waitForTimeout(150);await p.screenshot({path:path.join(outDir,n+'.png')})}
 const ev=s=>p.evaluate(s),act=a=>p.locator('[data-a="'+a+'"]:visible').last().click(),fill=async(k,t)=>{await p.fill('#'+k,''+t);await p.locator('#'+k).blur()};
 await shot('app');console.log(await ev('[P.name,sel,issues.length,features().length]'));
 if(process.argv.includes('view'))return;
 
 const expect=async q=>assert.ok(await ev(q),q);
 const pointer=async s=>await ev('(()=>{let r=canvas.getBoundingClientRect(),[x,y]=screen('+s+');return [r.x+x,r.y+y]})()');
 const drag=async(s,dx,dy)=>{let [x,y]=await pointer(s);await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:6});await p.mouse.up()};
 await expect("P.features.length===390 && sel[0]==='osm-w221349757'");
 await drag('[-65,-40]',6,-25);await shot('edit');
 const moved=await ev("features().filter(f=>f.type==='building'&&JSON.stringify(f.points)!==JSON.stringify(osMap.get(f.id).points)).length");
 console.log('following buildings',moved);assert(moved>3);
 await expect("features().filter(f=>f.type==='building').every(f=>Math.abs(area(f.points)-area(osMap.get(f.id).points))<1e-6)");
 await act('undo');await expect('JSON.stringify(P.original)===JSON.stringify(P.features)');
 await act('redo');await expect('JSON.stringify(P.original)!==JSON.stringify(P.features)');
 await act('tab:audit');await shot('issues');await act('resolveAll');console.log('after resolve',await ev('issues.length'));
 await act('undo');await act('tab:props');await act('undo');
 await drag("get(sel[0]).points[0]",17,16);
 await expect("features().filter(f=>f.type==='road'&&JSON.stringify(f.points)!==JSON.stringify(osMap.get(f.id).points)).length>=2");
 await act('undo');
 await act('tool:building');const click=async s=>p.mouse.click(...await pointer(s));
 for(let pt of ['[40,40]','[60,40]','[60,50]','[40,50]'])await click(pt);
 await p.keyboard.press('Enter');await expect("sel.length===1&&get(sel[0]).type==='building'&&features().length===391");
 await fill('fscale',150);await fill('fheight',32);await fill('fname','测试建筑');await expect("Math.abs(area(get(sel[0]).points)-450)<.01&&get(sel[0]).height===32&&get(sel[0]).name==='测试建筑'");
 await act('versions');await act('newSnap');await act('close');await act('duplicate');await expect('features().length===392');
 await act('versions');await act('restore:0');await expect('features().length===391');
 await act('tool:box');await drag('[-121,-158]',131,137);console.log('box',await ev("sel.length"));await expect('sel.length>1');await fill('sx',60);await act('resize');await act('undo');await act('group');await expect('!!get(sel[0]).group');await act('ungroup');
 await act('tool:brush');await drag('[-180,-73]',19,-22);await act('undo');await act('tool:select');await act('mode:jump');await shot('jump');await expect('jumps.links.length>0');
 await act('mode:compare');await act('mode:height');await act('mode:edit');
 const output=async a=>{let [dl]=await Promise.all([p.waitForEvent('download'),act(a)]);return fs.readFileSync(await dl.path(),'utf8')};
 await act('export');const py=await output('ue');assert(py.includes('import unreal'));
 await act('export');assert.equal(JSON.parse(await output('geo')).features.length,391);
 const data=await output('save');assert.equal(JSON.parse(data).snapshots.length,1);
 await p.waitForTimeout(550);await p.reload();await p.waitForTimeout(390);await expect('P.snapshots.length===1 && P.features.length===391');
 const put=async(name,text)=>{await act('import');await p.setInputFiles('#file',{name,mimeType:'application/json',buffer:Buffer.from(text)});await p.waitForTimeout(400)};
 await put('city.geojson',JSON.stringify({type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Polygon',coordinates:[[[1,1],[1,1.001],[1.001,1.001],[1.001,1],[1,1]]]},properties:{building:'yes'}}]}));await expect("P.features.length===1 && P.features[0].type==='building'");
 await put('test.cwmap',data);await expect('P.snapshots.length===1 && P.features.length===391');
 await act('project');await act('sample');await p.setViewportSize({width:1280,height:720});await shot('small');
 await act('help');await act('close');await act('import');await act('online');await act('viewport');await shot('online');await act('close');
 await act('raster');await shot('raster');await act('close');
 await p.fill('#search','osm-w317103616');await p.locator('.result').first().click();await act('front');await act('spawn');await expect('sel.length===30 && features().length===420');await act('undo');await expect('features().length===390');
 await act('project');await act('blank');await act('new');await act('tool:road');
 for(let q of ['[-200,0]','[200,0]'])await click(q);await p.keyboard.press('Enter');
 await act('tool:road');for(let q of ['[0,1]','[0,180]'])await click(q);await p.keyboard.press('Enter');
 await expect("features().length===2 && features()[0].points.length===3 && dist(features()[0].points[1],features()[1].points[0])<0.001");
 await drag("features()[1].points[0]",20,20);await expect("dist(features()[0].points[1],features()[1].points[0])<0.001");
 await put('demo.cwmap',fs.readFileSync('demo/Guilin/CWGuilin.cwmap','utf8'));await expect('features().length===390');
 console.log('All UI checks passed');


 assert.equal(errors.length,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
