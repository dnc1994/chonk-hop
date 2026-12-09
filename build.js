// Joins the page head and the game script, embedding the models and their measurements.
const fs=require('fs');
const head=fs.readFileSync('head.part.html','utf8'), js=fs.readFileSync('game.part.js','utf8');
const glb=fs.readFileSync('out/frog.glb').toString('base64');
const meta=JSON.parse(fs.readFileSync('out/meta.json','utf8')), tops={};
for (const k in meta) if (k.endsWith('_top')) tops[k]=+meta[k].toFixed(3);
if (!js.includes('/*META*/{}')) throw new Error('META placeholder missing');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html', head.replace('/*GLB*/', glb)+'<script>\n'+js.replace('/*META*/{}', JSON.stringify(tops))+'\n</script>\n</body>\n</html>\n');
console.log('built', (fs.statSync('dist/index.html').size/1024|0)+' KB');
