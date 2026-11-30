const fs=require('fs');
const head=fs.readFileSync('head.part.html','utf8'), js=fs.readFileSync('game.part.js','utf8');
const glb=fs.readFileSync('out/frog.glb').toString('base64');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html', head.replace('/*GLB*/', glb)+'<script>\n'+js+'\n</script>\n</body>\n</html>\n');
console.log('built', (fs.statSync('dist/index.html').size/1024|0)+' KB');
