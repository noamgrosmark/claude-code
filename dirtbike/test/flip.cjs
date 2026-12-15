const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/GL Driver|ReadPixels|Clock|PCFSoft|AudioWorklet/.test(t)) logs.push(m.type() + ': ' + t); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  const settings = Object.assign({ track: 'park', mode: 'freestyle', bots: false, bike: 'thunder', skin: 'fire', weather: 'clear', hour: 16, quality: 1 }, JSON.parse(process.argv[2] || '{}'));
  await page.addInitScript((s) => { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); }, settings);
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html');
  await page.waitForTimeout(1200); await page.click('#startBtn'); await page.waitForTimeout(2500);
  const res = await page.evaluate(async (mode) => {
    const D = window.__dirtrush, g = D.game, S = g.session, pl = S.player, b = pl.bike;
    const brain = new D.BotBrain(0.95, 5); const others = [];
    const orig = g.readInput.bind(g);
    g.readInput = (r) => { const base = orig(r); if (g.state !== 'racing') return base; const inp = brain.control(1 / 60, b, S.W, others, { rubber: 1, wet: 0, running: true });
      if (!b.grounded && b.air > 0.22 && Math.abs(b.flipAcc) < 5.5 && mode !== 'none') { inp.pitch = mode === 'front' ? 1 : -1; } else if (!b.grounded && Math.abs(b.flipAcc) >= 5.5) inp.pitch = 0.35 * Math.sign(b.flipAcc) * -1 * 0 + inp.pitch; return inp; };
    let maxFlip = 0, shots = 0, log = [];
    for (let i = 0; i < 3600; i++) { g.update(1 / 60); maxFlip = Math.max(maxFlip, Math.abs(b.flipAcc));
      if (!shots && b.air > 0.8 && Math.abs(b.flipAcc) > 2.5) { shots = 1; window.__shotFrame = i; break; } }
    return { score: S.score, tricks: S.tricksTotal, flips: S.flipsDone, maxFlipDeg: Math.round(maxFlip * 57.3), crashed: b.crashed, air: +b.air.toFixed(2), state: g.state, shot: shots };
  }, process.argv[3] || 'back');
  console.log(JSON.stringify(res));
  await page.evaluate(() => { const g = window.__dirtrush.game; g.renderer.render(g.session.scene, g.camera); });
  await page.screenshot({ path: '/tmp/flip1.png' });
  const res2 = await page.evaluate(async () => {
    const g = window.__dirtrush.game, S = g.session, b = S.player.bike; let maxFlip = 0, crashes = 0, wasC = false;
    for (let i = 0; i < 5400; i++) { g.update(1 / 60); maxFlip = Math.max(maxFlip, Math.abs(b.flipAcc)); if (b.crashed && !wasC) crashes++; wasC = b.crashed; }
    return { score: S.score, tricks: S.tricksTotal, flips: S.flipsDone, maxFlipDeg: Math.round(maxFlip * 57.3), crashes, state: g.state, left: +S.timeLeft.toFixed(0) };
  });
  console.log(JSON.stringify(res2));
  await page.evaluate(() => { const g = window.__dirtrush.game; g.renderer.render(g.session.scene, g.camera); });
  await page.screenshot({ path: '/tmp/flip2.png' });
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
