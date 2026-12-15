const { chromium } = require('playwright');
const cfg = JSON.parse(process.argv[2] || '{}');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (!/GL Driver|ReadPixels|Clock|PCFSoft/.test(t)) logs.push(m.type() + ': ' + t); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  await page.addInitScript((s) => { try { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); } catch (e) {} }, cfg.settings || {});
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html');
  await page.waitForTimeout(1500);
  await page.click('#startBtn');
  await page.waitForTimeout(cfg.wait || 6000);
  for (const step of cfg.steps || []) {
    if (step.down) await page.keyboard.down(step.down);
    if (step.up) await page.keyboard.up(step.up);
    if (step.press) await page.keyboard.press(step.press);
    if (step.wait) await page.waitForTimeout(step.wait);
    if (step.shot) await page.screenshot({ path: step.shot });
    if (step.eval) { const r = await page.evaluate(step.eval); console.log('eval:', JSON.stringify(r)); }
  }
  console.log(logs.join('\n') || 'no console output');
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
