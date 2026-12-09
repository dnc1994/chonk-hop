// Plays a stretch of every environment with the pike switched off, and reports errors and deaths.
const { open } = require('./lib');
(async () => {
  const t = await open(); let bad = 0;
  try {
    for (const mode of ['pond', 'rapids', 'ice', 'storm', 'night', 'pool', 'tour']) {
      await t.ev(m => { const c = window.__chonk; c.S.noChase = true; c.setMode(m); }, mode);
      await t.page.waitForTimeout(700); await t.shot('env_' + mode + '_title');
      let deaths = 0; const seen = new Set(); const n = mode === 'tour' ? 90 : 16;
      for (let i = 0; i < n; i++) {
        const s = await t.st(); seen.add(s.pad);
        if (s.st === 'dead') { deaths++; t.logs.push(mode + ' death at ' + s.cur + ': ' + await (async () => { await t.waitOver(); return t.cause(); })()); await t.again(); await t.ev(() => { window.__chonk.S.noChase = true; }); continue; }
        if (s.paused) { await t.pick(i % 3); continue; }
        if (mode !== 'tour' && i === 9) { await t.ev(() => window.__chonk.press()); await t.page.waitForTimeout(350); await t.shot('env_' + mode + '_play'); await t.ev(() => window.__chonk.fire(0)); await t.settle(); continue; }
        await t.hop(mode === 'ice' ? -0.1 : 0);
      }
      const s = await t.st();
      t.logs.push(mode + ': cur ' + s.cur + ' score ' + s.score + ' deaths ' + deaths + ' env ' + s.env + ' pads ' + [...seen].join(','));
    }
  } catch (e) { bad = 1; t.logs.push('TEST ERR ' + e.message.split('\n')[0] + ' ' + JSON.stringify(await t.st())); await t.shot('99_err'); }
  console.log(t.logs.join('\n'));
  if (t.logs.some(l => /PAGEERROR|console\.error|TEST ERR/.test(l))) bad = 1;
  await t.browser.close(); process.exit(bad);
})();
