const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push('console.error: ' + m.text().slice(0, 300)); }); page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join('|')));
  await page.addInitScript((s) => { localStorage.setItem('dirtrush.settings', JSON.stringify(s)); }, { track: 'mesa', mode: 'race', bots: true, botCount: 3, difficulty: 'easy', bike: 'thunder', skin: 'camo', weather: 'clear', hour: 13, quality: 1 });
  await page.goto('file:///home/user/claude-code/dirtbike/dist/index.html'); await page.waitForTimeout(800);
  await page.click('#startBtn'); await page.waitForTimeout(1800);
  const run = (laps) => page.evaluate((laps) => {
    const D = window.__dirtrush, g = D.game, S = g.session, b = S.player.bike; S.cfg.laps = laps; const brain = new D.BotBrain(0.9, 9);
    const orig = g.readInput.bind(g); g.readInput = (r) => { const base = orig(r); if (g.state !== 'racing' && g.state !== 'finished') return base; if (g.state === 'finished') return base; return brain.control(1 / 60, b, S.W, S.racers, { rubber: 1, wet: 0, running: true }); };
    for (let i = 0; i < 60 * 120 && g.state !== 'finished'; i++) g.update(1 / 60);
    return { state: g.state, rank: S.player.rank, laps: S.player.lapTimes.map((t) => +t.toFixed(1)), t: +S.raceT.toFixed(1) };
  }, laps);
  console.log('race1', JSON.stringify(await run(1)));
  await page.waitForTimeout(2000);
  console.log('results visible:', await page.evaluate(() => !document.getElementById('results').classList.contains('hidden')), (await page.evaluate(() => document.getElementById('resultsBox').innerText.replace(/\n+/g, ' | ').slice(0, 300))));
  await page.screenshot({ path: '/tmp/results.png' });
  await page.click('#rsAgain'); await page.waitForTimeout(1500);
  console.log('after again state', await page.evaluate(() => window.__dirtrush.game.state));
  // pause menu
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  console.log('paused', await page.evaluate(() => window.__dirtrush.game.state), 'overlay', await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden')));
  await page.screenshot({ path: '/tmp/pause.png' });
  await page.click('#pzMenu'); await page.waitForTimeout(800);
  console.log('after menu', await page.evaluate(() => ({ state: window.__dirtrush.game.state, menuHidden: document.getElementById('menu').classList.contains('hidden'), hudHidden: document.getElementById('hud').classList.contains('hidden') })));
  await page.screenshot({ path: '/tmp/back_menu.png' });
  await page.click('#startBtn'); await page.waitForTimeout(2000);
  console.log('restart state', await page.evaluate(() => window.__dirtrush.game.state));
  console.log(logs.join('\n') || 'clean');
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
