const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const logs = []; page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message));
  await page.addInitScript(() => localStorage.setItem('dirtrush.settings', JSON.stringify({ track: 'mesa', mode: 'race', bots: true, botCount: 4, bike: 'thunder', skin: 'orange', weather: 'clear', hour: 16 })));
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html'); await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/m_menu.png' });
  await page.tap('#startBtn'); await page.waitForTimeout(2200);
  await page.evaluate(() => { const D = window.__dirtrush, g = D.game, S = g.session, b = S.player.bike, brain = new D.BotBrain(0.9, 9); const o = g.readInput.bind(g); g.readInput = (r) => { const base = o(r); if (g.state !== 'racing') return base; return brain.control(1 / 60, b, S.W, S.racers, { rubber: 1, wet: 0, running: true }); }; for (let i = 0; i < 560; i++) g.update(1 / 60); g.renderer.render(g.session.scene, g.camera); });
  await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/m_game.png' });
  await page.evaluate(() => { const g = window.__dirtrush.game; g.setFirstPerson(true); for (let i = 0; i < 4; i++) g.update(1 / 60); g.renderer.render(g.session.scene, g.camera); });
  await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/m_fp.png' });
  console.log(logs.join('\n') || 'clean'); await browser.close();
})();
