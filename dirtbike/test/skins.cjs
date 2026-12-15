const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs = []; page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + (e.stack || '').split('\n').slice(0,4).join('|')));
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html'); await page.waitForTimeout(1500);
  await page.evaluate(() => { document.getElementById('menuPanel').style.visibility = 'hidden'; });
  const ids = await page.evaluate(() => window.__dirtrush.menu && ['orange','blue','green','red','hornet','camo','checker','synth','carbon','splash','leather','spikes','xmas','fire']);
  const bikes = process.argv[2] ? process.argv[2].split(',') : ['ridge'];
  for (const bike of bikes) for (const id of ids) {
    await page.evaluate(([id, bike]) => { const m = window.__dirtrush.menu; m.s.skin = id; m.s.bike = bike; m.refreshBike(); m.garage.ang = 1.9; m.garage.drag = true; }, [id, bike]);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `/tmp/sk_${bike}_${id}.png`, clip: { x: 480, y: 60, width: 800, height: 620 } });
  }
  console.log(logs.join('\n') || 'ok');
  await browser.close();
})();
