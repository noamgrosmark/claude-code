const { chromium } = require('playwright');
const cfg = JSON.parse(process.argv[2] || '{}');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/GL Driver|ReadPixels|Clock|PCFSoft|AudioWorklet/.test(t)) logs.push(m.type() + ': ' + t); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  await page.addInitScript((s) => { try { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); } catch (e) {} }, cfg.settings || {});
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html');
  await page.waitForTimeout(1200);
  await page.click('#startBtn');
  await page.waitForTimeout(2500);
  for (const step of cfg.steps || []) {
    if (step.keys) await page.evaluate((k) => { const d = window.__dirtrush.game.input.down; k.down?.forEach((c) => d.add(c)); k.up?.forEach((c) => d.delete(c)); k.press?.forEach((c) => window.__dirtrush.game.input.edge.add(c)); }, step.keys);
    if (step.sim) await page.evaluate((n) => { const g = window.__dirtrush.game; for (let i = 0; i < n; i++) { g.update(1 / 60); } }, step.sim);
    if (step.eval) { const r = await page.evaluate(step.eval); console.log('eval:', JSON.stringify(r)); }
    if (step.shot) { await page.evaluate(() => { const g = window.__dirtrush.game; g.renderer.render(g.session.scene, g.camera); }); await page.screenshot({ path: step.shot }); }
  }
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
