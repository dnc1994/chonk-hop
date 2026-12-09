// Drives each mechanic once and checks it did what it should.
const { open } = require('./lib');
(async () => {
  const t = await open(); let bad = 0;
  const check = (name, ok, extra) => { t.logs.push((ok ? 'ok   ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); if (!ok) bad = 1; };
  const fresh = async (mode, opts) => { await t.ev(([m, o]) => { const c = window.__chonk; Object.assign(c.S, { noChase: true, forceInline: false, forceRide: false, force: [] }, o || {}); c.setMode(m); }, [mode, opts]); await t.page.waitForTimeout(300); };
  try {
    // burp brake + mutation draft
    await fresh('pond'); await t.hop(); await t.hop();
    await t.ev(() => { const c = window.__chonk; c.G.chonk = 3; c.press(); c.fire(0.35); });
    await t.page.waitForFunction(() => { const c = window.__chonk, j = c.F.jump; if (!j) return false; const n = c.pads()[c.G.cur + 1]; return Math.hypot(c.F.x - n.x, c.F.z - n.z) < 0.3; }, null, { timeout: 30000, polling: 'raf' });
    await t.ev(() => window.__chonk.press()); await t.settle();
    let s = await t.st(); check('burp brake lands and spends chonk', s.st !== 'dead' && s.chonk <= 3, JSON.stringify(s));
    await t.hop(); await t.hop(); s = await t.st();
    check('mutation draft opens after pad 4', s.paused, 'cur ' + s.cur); await t.shot('m_draft'); await t.pick(0);
    // skip hop
    await fresh('pond', { forceInline: true });
    let skipped = false;
    for (let i = 0; i < 14 && !skipped; i++) {
      s = await t.st(); if (s.paused) { await t.pick(0); continue; }
      if (s.st === 'dead') { await t.again(); await t.ev(() => { window.__chonk.S.noChase = true; }); continue; }
      await t.page.waitForFunction(() => window.__chonk.G.t - window.__chonk.F.landT > 0.2 || window.__chonk.G.cur === 0, null, { timeout: 20000 });
      const vis = await t.ev(() => window.__chonk.G.skipOk);
      if (vis && i > 2) {
        await t.shot('m_skip_trail');
        const before = s.cur;
        await t.ev(() => { const c = window.__chonk, P = c.pads(), far = P[c.G.cur + 2]; const D = Math.hypot(far.x - c.F.x, far.z - c.F.z); c.press(); c.F.chargeStart = performance.now() - ((D - 0.6) / 5.4) * 1000; c.release(); });
        await t.page.waitForTimeout(80); await t.settle(); s = await t.st();
        skipped = s.cur === before + 2; check('skip hop clears a pad', skipped, 'cur ' + before + ' -> ' + s.cur + ' ' + s.st + (s.st === 'dead' ? ' ' + await (async () => { await t.waitOver(); return t.cause(); })() : ''));
      } else await t.hop();
    }
    if (!skipped) check('skip hop found a lined-up pad', false);
    // the pike
    await fresh('pond', { noChase: false }); await t.hop();
    await t.page.waitForFunction(() => window.__chonk.G.danger > 0.55, null, { timeout: 120000 }); await t.shot('m_pike');
    await t.page.waitForFunction(() => window.__chonk.G.state === 'dead', null, { timeout: 120000 }); await t.waitOver();
    check('pike catches a frog that waits', true, await t.cause()); await t.shot('m_pike_over');
    // dragonfly ride
    await fresh('pond', { forceRide: true });
    let rode = false;
    for (let i = 0; i < 12 && !rode; i++) {
      s = await t.st(); if (s.paused) { await t.pick(0); continue; }
      const before = s.cur; await t.ev(() => { const c = window.__chonk; c.press(); c.fire(0); });
      const towing = await t.page.waitForFunction(() => window.__chonk.ride.state === 'tow', null, { timeout: 2500 }).then(() => true, () => false);
      if (towing) { await t.page.waitForTimeout(500); await t.shot('m_ride'); await t.settle(); s = await t.st(); rode = s.cur === before + 2 && s.st === 'idle'; check('dragonfly tows across the gap', rode, JSON.stringify(s)); }
      else await t.settle();
    }
    if (!rode) check('dragonfly ride happened', false);
    // weight: a fat frog sinks a small pad
    await fresh('pond', { force: ['duck'] });
    await t.ev(() => { window.__chonk.G.chonk = 9; window.__chonk.setScore(); }); await t.hop(); s = await t.st();
    const heavy = await t.ev(() => { const p = window.__chonk.F.pad; return p && p.heavy && p.timer < 2.5; });
    check('fat frog overloads a duck', heavy, JSON.stringify(s));
    await t.page.waitForFunction(() => window.__chonk.G.state === 'dead', null, { timeout: 60000 }); await t.waitOver(); t.logs.push('     cause: ' + await t.cause());
    // weight: log roll
    await fresh('pond', { force: ['log'] });
    await t.ev(() => { window.__chonk.G.chonk = 8; });
    await t.ev(() => { const c = window.__chonk; c.press(); c.fire(0); });
    await t.page.waitForFunction(() => window.__chonk.F.jump, null, { timeout: 5000 });
    await t.ev(() => { const c = window.__chonk, j = c.F.jump, p = c.pads()[c.G.cur + 1]; j.x1 += Math.sin(p.yaw) * 0.22; j.z1 += Math.cos(p.yaw) * 0.22; });
    await t.settle(); const rolling = await t.ev(() => !!(window.__chonk.F.pad && window.__chonk.F.pad.roll));
    check('heavy off-centre landing rolls the log', rolling);
    await t.page.waitForFunction(() => window.__chonk.G.state === 'dead', null, { timeout: 60000 }); await t.waitOver(); t.logs.push('     cause: ' + await t.cause());
    // ice: overshoot slides off; a short landing stays on
    await fresh('ice', { force: ['floe', 'floe', 'floe', 'floe'] }); await t.hop(-0.1); await t.hop(-0.1); s = await t.st(); check('ice: landing short stays on', s.st === 'idle', JSON.stringify(s));
    await t.ev(() => { const c = window.__chonk; c.press(); c.fire(0.13); }); await t.page.waitForTimeout(60);
    await t.page.waitForFunction(() => window.__chonk.F.slide || window.__chonk.G.state === 'dead', null, { timeout: 20000 }); await t.shot('m_slide');
    await t.settle(); s = await t.st(); check('ice: landing long slides off', s.st === 'dead', s.st); if (s.st === 'dead') { await t.waitOver(); t.logs.push('     cause: ' + await t.cause()); }
    // storm: wind changes the landing point
    await fresh('storm'); await t.hop();
    const w = await t.ev(() => { const c = window.__chonk, G = c.G; G.windT = 1; G.wind = 1; G.windN = 99; const a = c.need(); G.wind = -1; G.windT = -1; const b = c.need(); G.wind = 0; G.windT = 0; return [a, b]; });
    check('wind: tailwind needs a shorter hold than headwind', w[0] < w[1] - 0.1, w.map(x => x.toFixed(2)).join(' vs '));
    await t.ev(() => { const G = window.__chonk.G; G.windT = 1; G.windN = 99; }); await t.page.waitForTimeout(1500); await t.shot('m_wind'); await t.hop(); s = await t.st(); check('wind: compensated hop lands', s.st === 'idle', s.st);
    // rapids: lead on a moving pad
    await fresh('rapids'); for (let i = 0; i < 7; i++) { await t.hop(); await t.pick(0); } s = await t.st(); check('rapids: hops onto moving pads land', s.st !== 'dead' && s.cur >= 6, JSON.stringify(s));
    // floaties, fish, croc
    await fresh('pond'); await t.hop(); await t.ev(() => { const c = window.__chonk; c.G.perks.vest = 1; c.setScore(); });
    await t.miss(); await t.settle(); s = await t.st();
    check('floaties rescue a miss', s.st === 'idle' && !(s.perks.vest > 0), JSON.stringify(s));
    await t.ev(() => { window.__r = Math.random; Math.random = () => 0.01; }); await t.miss();
    await t.page.waitForFunction(() => window.__chonk.G.state === 'dead', null, { timeout: 30000 }); await t.waitOver(); const fc = await t.cause(); await t.ev(() => { Math.random = window.__r; });
    check('fish finishes a miss', /Fish|lunch|circle|delicious/.test(fc), fc);
    await fresh('pond', { force: ['croc'] }); await t.hop();
    await t.page.waitForFunction(() => window.__chonk.G.state === 'dead', null, { timeout: 90000 }); await t.waitOver(); const cc = await t.cause();
    check('crocodile eats a loiterer', /log|teeth/.test(cc), cc);
    // result card: tap anywhere to go again
    await t.page.mouse.click(40, 700); await t.page.waitForTimeout(300); s = await t.st(); check('tap anywhere restarts', s.st === 'idle' && s.cur === 0, JSON.stringify(s));
  } catch (e) { bad = 1; t.logs.push('TEST ERR ' + e.message.split('\n')[0] + ' ' + JSON.stringify(await t.st())); await t.shot('99_err'); }
  console.log(t.logs.join('\n'));
  if (t.logs.some(l => /PAGEERROR|console\.error|TEST ERR/.test(l))) bad = 1;
  await t.browser.close(); process.exit(bad);
})();
