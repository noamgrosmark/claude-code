const { chromium } = require('playwright');
// usage: scene_shot.cjs '{settings}' '[{sim:N,shot:path,keys:{...}}]'
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/GL Driver|ReadPixels|Clock|PCFSoft|AudioWorklet/.test(t)) logs.push(m.type() + ': ' + t); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  const settings = JSON.parse(process.argv[2] || '{}'); const steps = JSON.parse(process.argv[3] || '[]');
  await page.addInitScript((s) => { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); }, settings);
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html');
  await page.waitForTimeout(1000); await page.click('#startBtn'); await page.waitForTimeout(2200);
  for (const st of steps) {
    if (st.keys) await page.evaluate((k) => { const I = window.__dirtrush.game.input; (k.down || []).forEach((c) => I.down.add(c)); (k.up || []).forEach((c) => I.down.delete(c)); (k.press || []).forEach((c) => I.edge.add(c)); }, st.keys);
    if (st.sim) await page.evaluate((n) => { const g = window.__dirtrush.game; for (let i = 0; i < n; i++) g.update(1 / 60); }, st.sim);
    if (st.eval) console.log('eval', JSON.stringify(await page.evaluate(st.eval)));
    if (st.shot) { await page.evaluate(() => { const g = window.__dirtrush.game; g.renderer.render(g.session.scene, g.camera); }); await page.waitForTimeout(st.settle || 100); await page.screenshot({ path: st.shot }); }
    if (st.wait) await page.waitForTimeout(st.wait);
  }
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
