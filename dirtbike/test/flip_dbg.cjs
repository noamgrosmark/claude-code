const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.addInitScript((s) => { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); }, { track: 'park', mode: 'freestyle', bots: false, bike: 'thunder', skin: 'orange', weather: 'clear', hour: 16, quality: 0 });
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html');
  await page.waitForTimeout(1200); await page.click('#startBtn'); await page.waitForTimeout(2000);
  const out = await page.evaluate(() => {
    const D = window.__dirtrush, g = D.game, S = g.session, b = S.player.bike; const brain = new D.BotBrain(0.95, 5); const rows = []; let pit = 0;
    const orig = g.readInput.bind(g);
    g.readInput = (r) => { const base = orig(r); if (g.state !== 'racing') return base; const inp = brain.control(1 / 60, b, S.W, [], { rubber: 1, wet: 0, running: true }); if (!b.grounded && b.air > 0.22) inp.pitch = -1; pit = inp.pitch; return inp; };
    for (let i = 0; i < 2400 && rows.length < 14; i++) { g.update(1 / 60); if (!b.grounded && b.air > 0.3 && i % 6 === 0) rows.push(`i${i} air${b.air.toFixed(2)} pitchIn${pit} flip${b.flipAcc.toFixed(2)} w(${b.w.x.toFixed(1)},${b.w.y.toFixed(1)},${b.w.z.toFixed(1)}) y${b.pos.y.toFixed(1)} grounded${b.grounded}`); }
    return rows;
  });
  console.log(out.join('\n'));
  await browser.close();
})();
