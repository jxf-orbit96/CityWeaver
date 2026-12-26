const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8');
const files=['icons.js','geo.js','topology.js','frontage.js','ue.js','guilin.js','core.js','jump.js','map.js','input.js','panels.js','raster.js','commands.js'];
let code=files.map(f=>read(f)).join('\n;\n');
new Function(code);
const html=read('layout.html').replace('/*STYLE*/',()=>read('design.css')).replace('/*CODE*/',()=>code.replace(/<\/script/ig,'<\\/script')).replace('</head>',()=>'<!-- Lucide v0.468.0\n'+read('icons.LICENSE')+'-->\n</head>');
fs.writeFileSync('CityWeaver.html',html);
console.log('CityWeaver.html',Buffer.byteLength(html));

