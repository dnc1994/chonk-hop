const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
(async()=>{
  const browser = await chromium.launch({ executablePath:'/usr/bin/google-chrome', args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox'] });
  const ctx = await browser.newContext({ viewport:{width:390,height:780}, deviceScaleFactor:1.5, hasTouch:true });
  const page = await ctx.newPage();
  const logs=[]; page.on('console',m=>{ if(m.type()==='error'&&!/ERR_FAILED/.test(m.text())) logs.push('console.error: '+m.text()); }); page.on('pageerror',e=>logs.push('PAGEERROR '+e.message+' '+(e.stack||'').split('\n')[1]));
  await page.route('**/*', route=>{ const u=route.request().url(); if(u.startsWith('file:')) return route.continue();
    const m=u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.147\.0\/(.*)$/);
    if(m) return route.fulfill({ body: fs.readFileSync(path.join('node_modules/three',m[1])), contentType:'application/javascript' }); return route.abort(); });
  await page.goto('file://'+path.resolve('dist/index.html'));
  await page.waitForFunction(()=>window.__chonk, null, {timeout:30000});
  const S=async n=>page.screenshot({path:'shots/'+n+'.png'});
  const st=()=>page.evaluate(()=>{const c=window.__chonk,G=c.G;return {st:G.state,score:G.score,chonk:G.chonk,cur:G.cur,perks:G.perks,pad:c.F.pad&&c.F.pad.type};});
  const settle=async()=>{ await page.waitForFunction(()=>{const G=window.__chonk.G; return (G.state==='idle'&&!G.pendingDraft)||G.state==='dead'||G.paused;},null,{timeout:60000}); };
  const hop=async(extra=0)=>{ await page.evaluate(e=>{const c=window.__chonk; c.press(); c.fire(e);}, extra); await page.waitForTimeout(60); await settle(); };
  try {
    // floaties rescue
    await hop(0.15); await page.evaluate(()=>{ const c=window.__chonk; c.G.perks.vest=1; c.setScore(); c.setPerks(); });
    await page.evaluate(()=>{const c=window.__chonk; c.press(); c.fire(0.7);});
    await page.waitForFunction(()=>window.__chonk.F.jump&&window.__chonk.F.jump.rescue,null,{timeout:30000}); await page.waitForTimeout(250); await S('40_rescue'); await settle();
    logs.push('rescued '+JSON.stringify(await st()));
    // fish
    await page.evaluate(()=>{ window.__r=Math.random; Math.random=()=>0.01; });
    await page.evaluate(()=>{const c=window.__chonk; c.press(); c.fire(0.7);});
    await page.waitForFunction(()=>window.__chonk.G.state==='dead',null,{timeout:30000});
    await page.waitForFunction(()=>window.__chonk.F.root.visible===false,null,{timeout:60000}); await page.waitForTimeout(150); await S('41_fish');
    await page.waitForFunction(()=>document.getElementById('over').classList.contains('on'),null,{timeout:60000});
    logs.push('cause: '+await page.evaluate(()=>document.getElementById('cause').textContent));
    await page.evaluate(()=>{ Math.random=window.__r; });
    // croc death
    await page.click('#again'); await page.waitForTimeout(300);
    await page.evaluate(()=>{ window.__chonk.S.force=['croc','lily','turtle']; });
    await hop(); await hop(); logs.push('on '+JSON.stringify(await st()));
    await page.waitForFunction(()=>window.__chonk.G.state==='dead',null,{timeout:90000}); await page.waitForTimeout(200); await S('42_chomp');
    await page.waitForFunction(()=>document.getElementById('over').classList.contains('on'),null,{timeout:60000});
    logs.push('cause: '+await page.evaluate(()=>document.getElementById('cause').textContent));
    // landscape + night with fireflies
    await page.setViewportSize({width:1000,height:600}); await page.click('#again'); await page.waitForTimeout(300);
    await page.evaluate(()=>{ window.__chonk.G.tod=30; window.__chonk.S.force=['hippo','shroom','duck']; }); await hop(); await hop(0.1); await page.waitForTimeout(2500); await S('43_night_land');
  } catch(e){ logs.push('TEST ERR '+e.message.split('\n')[0]); await S('99_err'); logs.push(JSON.stringify(await st())); }
  console.log(logs.join('\n'));
  await browser.close();
})();
