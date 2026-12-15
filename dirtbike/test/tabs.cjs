const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html'); await page.waitForTimeout(1500);
  for (const t of ['bike', 'skin', 'sky', 'more']) { await page.click(`[data-tab="${t}"]`); await page.waitForTimeout(500); await page.screenshot({ path: `/tmp/tab_${t}.png` }); }
  await page.click('[data-tab="track"]'); await page.click('[data-track="park"]'); await page.waitForTimeout(400); await page.screenshot({ path: '/tmp/tab_park.png' });
  console.log(logs.join('\n') || 'ok');
  await browser.close();
})();
