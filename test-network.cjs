const {chromium}=require(process.env.PW_PACKAGE||process.env.TEMP+'/cw-dev-20261226/package');
const path=require('path'),{pathToFileURL}=require('url');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});try{
 const p=await b.newPage();p.on('pageerror',console.error);p.on('console',m=>console.log(m.text()));await p.goto(pathToFileURL(path.resolve('CityWeaver.html')).href);
 await p.waitForFunction('!!P');await p.click('[data-a=import]');await p.click('[data-a=online]');await p.fill('#cityname','测试街区');await p.fill('#lon','110.29591');await p.fill('#lat','25.28421');await p.fill('#ew','500');await p.fill('#ns','500');await p.click('[data-a=fetch]');await p.waitForFunction("P.name==='测试街区'||!!document.getElementById('error')",null,{timeout:43000});
 console.log(await p.evaluate("[P.name,P.features.length,P.origin,document.querySelector('#error')?.textContent]"));
 if(!await p.evaluate("P.name==='测试街区'&&P.features.length>0"))process.exitCode=1;
 }finally{await b.close()}})()
