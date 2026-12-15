const { chromium } = require('playwright');
const combos = JSON.parse(process.argv[2]);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const c of combos) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const logs = []; page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || (m.type()==='warning' && /three|THREE/i.test(t) && !/Clock|PCFSoft/.test(t))) logs.push(m.type() + ': ' + t.slice(0, 300)); });
    page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join('|')));
    await page.addInitScript((s) => { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); }, c);
    await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html'); await page.waitForTimeout(800);
    await page.click('#startBtn'); await page.waitForTimeout(1800);
    const res = await page.evaluate((secs) => {
      const D = window.__dirtrush, g = D.game, S = g.session, b = S.player.bike; const brain = new D.BotBrain(0.9, 9);
      const orig = g.readInput.bind(g); let auto = true;
      g.readInput = (r) => { const base = orig(r); if (g.state !== 'racing') return base; const inp = brain.control(1 / 60, b, S.W, S.racers, { rubber: 1, wet: S.env.wet, running: true }); if (!b.grounded && b.air > 0.3 && Math.abs(b.flipAcc) < 5.4 && S.cfg.mode === 'freestyle') inp.pitch = -1; return inp; };
      let maxMs = 0, sum = 0, n = 0; const I = g.input;
      for (let i = 0; i < secs * 60; i++) {
        if (i === 300) I.edge.add('KeyT'); if (i === 700) I.edge.add('KeyC'); if (i === 900) I.edge.add('KeyC'); if (i === 1100) I.edge.add('KeyR'); if (i % 400 === 50) I.edge.add('Space');
        const t0 = performance.now(); g.update(1 / 60); const dt = performance.now() - t0; sum += dt; n++; maxMs = Math.max(maxMs, dt);
      }
      return { state: g.state, avgMs: +(sum / n).toFixed(2), maxMs: +maxMs.toFixed(1), lap: S.player.lap, score: S.score, rank: S.player.rank, tsCd: +g.ts.cd.toFixed(1) };
    }, c.secs || 40);
    console.log(JSON.stringify({ track: c.track, mode: c.mode, wx: c.weather, hr: c.hour, bike: c.bike, skin: c.skin }), JSON.stringify(res), logs.join(' || ') || 'clean');
    await page.close();
  }
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
