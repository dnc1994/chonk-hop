// Headless playtest: forces each new mechanic in turn and saves screenshots.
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
  fs.mkdirSync('shots',{recursive:true});
  const S=async n=>page.screenshot({path:'shots/'+n+'.png'});
  const st=()=>page.evaluate(()=>{const c=window.__chonk,G=c.G;return {st:G.state,score:G.score,chonk:G.chonk,cur:G.cur,zoom:+G.zoom.toFixed(1),paused:G.paused,pend:G.pendingDraft,perks:G.perks,pad:c.F.pad&&c.F.pad.type,next:c.pads()[G.cur+1]&&c.pads()[G.cur+1].type};});
  const settle=async()=>{ await page.waitForFunction(()=>{const G=window.__chonk.G; return (G.state==='idle'&&!G.pendingDraft)||G.state==='dead'||G.paused;},null,{timeout:60000}); };
  const hop=async(extra=0)=>{ await page.evaluate(e=>{const c=window.__chonk; c.press(); c.fire(e);}, extra); await page.waitForTimeout(60); await settle(); };
  const pickPerk=async(i=0)=>{ if((await st()).paused){ await page.waitForTimeout(300); await page.click('#choices .perk:nth-child('+(i+1)+')'); await page.waitForTimeout(150);} };
  const out=async l=>logs.push(l+' '+JSON.stringify(await st()));
  try {
    await page.evaluate(()=>{ window.__chonk.S.force=['lily','lily','shroom','lotus','croc','lily','turtle','lily']; });
    // pads spawn one ahead, so the forced list applies from pad 2 onward
    await hop(); await hop(); await out('after 2 hops (fly eaten?)');
    await S('20_hint');
    await hop(); await out('hop3');
    // next is the mushroom: capture mid-bounce
    await page.evaluate(()=>{const c=window.__chonk; c.press(); c.fire(0);}); 
    await page.waitForFunction(()=>window.__chonk.F.jump&&window.__chonk.F.jump.auto,null,{timeout:30000}); await page.waitForTimeout(250); await S('21_boing');
    await settle(); await out('after mushroom');
    if((await st()).paused){ await S('22_draft'); await pickPerk(0); await out('picked'); }
    // onto the croc, wait for the jaw to open
    await hop(); await out('on croc?');
    if((await st()).paused){ await S('22_draft'); await pickPerk(0); }
    await page.waitForFunction(()=>{const p=window.__chonk.F.pad; return !p||p.timer<0.9||window.__chonk.G.state==='dead';},null,{timeout:60000}); await S('23_croc');
    await hop(); await out('left croc');
    // burp brake: overshoot on purpose, then tap mid-air
    await page.evaluate(()=>{ window.__chonk.G.chonk=Math.max(2,window.__chonk.G.chonk); window.__chonk.setScore(); });
    await page.evaluate(()=>{const c=window.__chonk; c.press(); c.fire(0.35);});
    await page.waitForFunction(()=>{const j=window.__chonk.F.jump; if(!j) return false; const n=window.__chonk.pads()[window.__chonk.G.cur+1]; return Math.hypot(window.__chonk.F.x-n.x, window.__chonk.F.z-n.z)<0.25;},null,{timeout:30000,polling:'raf'});
    await page.evaluate(()=>window.__chonk.press()); await page.waitForTimeout(80); await S('24_burp'); await settle(); await out('after burp');
    await pickPerk(1);
    // zoomies + night
    await page.evaluate(()=>{ window.__chonk.startZoom(60); window.__chonk.G.tod=30; });
    for(let i=0;i<3;i++){ await hop(); await pickPerk(2); }
    await page.waitForTimeout(1500); await page.evaluate(()=>{const c=window.__chonk; c.press();}); await page.waitForTimeout(300); await S('25_night_zoom'); await page.evaluate(()=>window.__chonk.fire(0)); await page.waitForTimeout(350); await S('26_night_air'); await settle(); await pickPerk(0);
    await out('night');
    await page.evaluate(()=>{ window.__chonk.G.tod=19; }); await page.waitForTimeout(2500); await hop(); await pickPerk(0); await page.waitForTimeout(600); await S('27_dusk');
    // floaties rescue, then a fish death
    await page.evaluate(()=>{ const G=window.__chonk.G; G.perks.vest=1; G.zoom=0.01; window.__chonk.setScore(); window.__chonk.setPerks(); });
    await page.waitForTimeout(300); await S('28_floaties');
    await page.evaluate(()=>{const c=window.__chonk; c.press(); c.fire(-0.3);}); await page.waitForTimeout(120); await settle(); await out('after rescue'); await pickPerk(0);
    await page.evaluate(()=>{ Math.random=()=>0.01; });
    await page.evaluate(()=>{const c=window.__chonk; c.G.chonk=0; c.press(); c.fire(0.6);});
    await page.waitForFunction(()=>window.__chonk.G.state==='dead',null,{timeout:30000});
    await page.waitForFunction(()=>window.__chonk.F.root.visible===false,null,{timeout:60000}).catch(()=>logs.push('no fish gulp')); await page.waitForTimeout(120); await S('29_fish');
    await page.waitForFunction(()=>document.getElementById('over').classList.contains('on'),null,{timeout:60000}); await page.waitForTimeout(400); await S('30_over');
    logs.push('cause: '+await page.evaluate(()=>document.getElementById('cause').textContent));
    await page.evaluate(()=>{ Math.random=(function(){let s=7;return ()=>{s=(s*16807)%2147483647;return (s-1)/2147483646;};})(); });
    // long random soak across restarts
    await page.click('#again'); await page.waitForTimeout(300);
    let deaths=0, maxCur=0;
    for(let i=0;i<70;i++){ const s=await st(); maxCur=Math.max(maxCur,s.cur);
      if(s.st==='dead'){ deaths++; await page.waitForFunction(()=>document.getElementById('over').classList.contains('on'),null,{timeout:60000}); await page.click('#again'); await page.waitForTimeout(200); continue; }
      if(s.paused){ await pickPerk(i%3); continue; }
      await hop((Math.random()-0.5)*0.1); }
    logs.push('soak: deaths '+deaths+' maxCur '+maxCur+' '+JSON.stringify(await st()));
    await S('31_soak');
  } catch(e){ logs.push('TEST ERR '+e.message.split('\n')[0]); await S('99_err'); await out('state at error'); }
  console.log(logs.join('\n'));
  await browser.close();
})();
