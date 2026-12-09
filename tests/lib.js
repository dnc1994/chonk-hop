// Shared helpers for the headless playtests.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
exports.open = async (viewport = { width: 390, height: 780 }) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1.5, hasTouch: true });
  const page = await ctx.newPage(); const logs = [];
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) logs.push('console.error: ' + m.text()); });
  page.on('pageerror', e => logs.push('PAGEERROR ' + e.message + ' ' + ((e.stack || '').split('\n')[1] || '')));
  await page.route('**/*', route => {
    const u = route.request().url(); if (u.startsWith('file:')) return route.continue();
    const m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.147\.0\/(.*)$/);
    if (m) return route.fulfill({ body: fs.readFileSync(path.join('node_modules/three', m[1])), contentType: 'application/javascript' });
    return route.abort();
  });
  await page.goto('file://' + path.resolve('dist/index.html'));
  await page.waitForFunction(() => window.__chonk, null, { timeout: 30000 });
  fs.mkdirSync('shots', { recursive: true });
  const t = {
    browser, page, logs,
    shot: n => page.screenshot({ path: 'shots/' + n + '.png' }),
    st: () => page.evaluate(() => { const c = window.__chonk, G = c.G, P = c.pads(); return { st: G.state, score: G.score, chonk: G.chonk, cur: G.cur, env: G.env, paused: G.paused,
      pad: c.F.pad && c.F.pad.type, next: P[G.cur + 1] && P[G.cur + 1].type, far: P[G.cur + 2] && P[G.cur + 2].type, perks: G.perks }; }),
    settle: () => page.waitForFunction(() => { const c = window.__chonk, G = c.G; return (G.state === 'idle' && !G.pendingDraft && !c.F.slide) || G.state === 'dead' || G.paused; }, null, { timeout: 90000 }),
    hop: async (extra = 0) => { await page.evaluate(e => { const c = window.__chonk; c.press(); c.fire(e); }, extra); await page.waitForTimeout(50); await t.settle(); },
    // a hop that is sure to splash: it comes down just short of the next pad's near edge
    miss: async () => { await page.evaluate(() => { const c = window.__chonk, n = c.pads()[c.G.cur + 1]; const D = Math.hypot(n.x - c.F.x, n.z - c.F.z) - n.R - 0.3;
      c.press(); c.F.chargeStart = performance.now() - ((D - 0.6) / 5.4) * 1000; c.release(); }); await page.waitForTimeout(50); },
    pick: async (i = 0) => { if ((await t.st()).paused) { await page.waitForTimeout(250); await page.click('#choices .perk:nth-child(' + (i + 1) + ')'); await page.waitForTimeout(120); } },
    cause: () => page.evaluate(() => document.getElementById('cause').textContent),
    waitOver: () => page.waitForFunction(() => document.getElementById('over').classList.contains('on'), null, { timeout: 90000 }),
    again: async () => { await t.waitOver(); await page.click('#over'); await page.waitForTimeout(250); },
    ev: (f, a) => page.evaluate(f, a),
  };
  return t;
};
