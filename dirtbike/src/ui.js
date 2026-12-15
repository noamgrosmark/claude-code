import * as THREE from 'three';
import { TRACKS } from './tracks.js';
import { BIKES, bikeStats } from './bikes.js';
import { SKINS, skinTexture } from './skins.js';
import { createBike } from './bikemesh.js';
import { Bike } from './physics.js';
import { buildCenterline } from './centerline.js';
import { WEATHERS } from './env.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const MODES = {
  race: [
    { id: 'race', name: 'Race', desc: 'Classic race. First rider across the line after the chosen laps wins — or most laps when time runs out.' },
    { id: 'trial', name: 'Time trial', desc: 'Solo against the clock. Chase your best lap.' },
    { id: 'infinite', name: 'Free ride', desc: 'Roam the track forever. No timer, no scores, no pressure.' },
  ],
  park: [
    { id: 'freestyle', name: 'Score attack', desc: '3 minutes. Chain jumps, backflips, spins and drifts for combo points.' },
    { id: 'roam', name: 'Free roam', desc: 'Endless playground. No scores — just go huge.' },
  ],
};
const RACE_LEN = [{ id: '3L', label: '3 laps', laps: 3 }, { id: '5L', label: '5 laps', laps: 5 }, { id: '10L', label: '10 laps', laps: 10 }, { id: '3M', label: '3 min', time: 180 }, { id: '5M', label: '5 min', time: 300 }];
const DEFAULTS = { track: 'mesa', mode: 'race', bike: 'ridge', skin: 'orange', bots: true, botCount: 5, difficulty: 'medium', raceLen: '3L', weather: 'clear', hour: 13, quality: 1, volume: 0.8 };

export class Garage {
  constructor(game) {
    this.game = game; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0a0c11); this.scene.fog = new THREE.Fog(0x0a0c11, 12, 34);
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    const hemi = new THREE.HemisphereLight(0x8aa0c8, 0x1a1410, 0.75); this.scene.add(hemi);
    const key = new THREE.SpotLight(0xfff0dd, 300, 30, 0.38, 0.7, 1.6); key.position.set(4, 7, 5); key.target.position.set(0, 0.6, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; this.scene.add(key, key.target);
    const rim = new THREE.SpotLight(0x4a8cff, 160, 30, 0.34, 0.8, 1.6); rim.position.set(-5, 4, -5); rim.target.position.set(0, 0.6, 0); this.scene.add(rim, rim.target);
    this.accent = new THREE.PointLight(0xff6a1a, 40, 14, 2); this.accent.position.set(0, 0.2, 0); this.scene.add(this.accent);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x101319, roughness: 0.85, metalness: 0.1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.65, 64), new THREE.MeshBasicMaterial({ color: 0xff6a1a })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; this.scene.add(ring);
    this.stage = new THREE.Group(); this.scene.add(this.stage);
    this.ang = 0.6; this.drag = false; this.t = 0; this.obj = null;
    const c = game.canvas; let lx = 0;
    c.addEventListener('pointerdown', (e) => { this.drag = true; lx = e.clientX; });
    window.addEventListener('pointerup', () => { this.drag = false; });
    window.addEventListener('pointermove', (e) => { if (this.drag) { this.ang += (e.clientX - lx) * 0.01; lx = e.clientX; } });
  }
  setBike(spec, skin) {
    if (this.obj) { this.stage.remove(this.obj.mesh.root); this.obj.mesh.root.traverse((o) => { if (o.geometry && !o.geometry.userData?.shared) { /* shared geometry reused */ } }); }
    const bike = new Bike(spec); bike.steerAng = 0.0; bike.grounded = true;
    const mesh = createBike(spec, skin, { number: 7 }); mesh.root.position.y = 0.7 - 0.0; this.stage.add(mesh.root);
    this.obj = { bike, mesh, spec, skin };
    this.accent.color.set(skin.id === 'fire' ? 0xff4a10 : skin.id === 'xmas' ? 0x2bff5a : skin.id === 'synth' ? 0xff2fb3 : new THREE.Color(skin.base));
  }
  render(dt) {
    const g = this.game, r = g.renderer, w = window.innerWidth, h = window.innerHeight;
    this.t += dt; if (!this.drag) this.ang += dt * 0.35;
    const aspect = w / h; this.camera.aspect = aspect;
    const wide = w > 900; this.camera.setViewOffset(w, h, wide ? -w * 0.19 : 0, 0, w, h); this.camera.updateProjectionMatrix();
    const R = aspect < 1.1 ? 6.4 : 5.0; this.camera.position.set(Math.sin(0.5) * R, 1.7, Math.cos(0.5) * R); this.camera.lookAt(0, 0.9, 0);
    this.stage.rotation.y = this.ang;
    if (this.obj) {
      const o = this.obj; o.bike.wheelAngF += dt * 2.2; o.bike.wheelAngR += dt * 2.2; o.bike.thrS = 0; o.bike.leanVis = Math.sin(this.t * 0.6) * 0.04;
      o.mesh.update(o.bike, dt, this.t);
    }
    r.shadowMap.enabled = true; r.render(this.scene, this.camera);
  }
}

export class Menu {
  constructor(game, sfx) {
    this.game = game; this.sfx = sfx; this.tab = 'track';
    let saved = {}; try { saved = JSON.parse(localStorage.getItem('dirtrush.settings')) || {}; } catch (e) { /* no storage */ }
    this.s = Object.assign({}, DEFAULTS, saved);
    if (!TRACKS.find((t) => t.id === this.s.track)) this.s.track = DEFAULTS.track;
    if (!BIKES.find((b) => b.id === this.s.bike)) this.s.bike = DEFAULTS.bike;
    if (!SKINS.find((b) => b.id === this.s.skin)) this.s.skin = DEFAULTS.skin;
    if (!('quality' in saved) && window.matchMedia && matchMedia('(pointer: coarse)').matches) this.s.quality = 0;
    this.fixMode();
    this.garage = new Garage(game); game.garage = this.garage;
    game.onMenuRequest = () => { this.render(); this.refreshBike(); };
    game.setQuality(this.s.quality); sfx.vol = this.s.volume;
    this.panel = $('menuPanel');
    this.panel.addEventListener('click', (e) => this.onClick(e));
    this.panel.addEventListener('input', (e) => this.onInput(e));
    this.panel.addEventListener('pointerover', (e) => { const t = e.target.closest('.card,.pill,.tab'); if (t && t !== this._hov) { this._hov = t; sfx.hover(); } });
    this.refreshBike(); this.render();
  }
  save() { try { localStorage.setItem('dirtrush.settings', JSON.stringify(this.s)); } catch (e) { /* no storage */ } }
  get track() { return TRACKS.find((t) => t.id === this.s.track); }
  fixMode() { const modes = MODES[this.track.kind]; if (!modes.find((m) => m.id === this.s.mode)) this.s.mode = modes[0].id; }
  refreshBike() { this.garage.setBike(BIKES.find((b) => b.id === this.s.bike), SKINS.find((k) => k.id === this.s.skin)); }

  fmtHour(h) { const hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60); return `${((hh + 11) % 12) + 1}:${mm < 10 ? '0' : ''}${mm} ${hh >= 12 ? 'PM' : 'AM'}`; }
  render() {
    const s = this.s, tabs = [['track', 'Track & mode'], ['bike', 'Bike'], ['skin', 'Livery'], ['sky', 'Weather & time'], ['more', 'Options']];
    const t = this.track, mode = MODES[t.kind].find((m) => m.id === s.mode);
    let body = '';
    if (this.tab === 'track') body = this.trackTab();
    else if (this.tab === 'bike') body = this.bikeTab();
    else if (this.tab === 'skin') body = this.skinTab();
    else if (this.tab === 'sky') body = this.skyTab();
    else body = this.moreTab();
    const bike = BIKES.find((b) => b.id === s.bike), skin = SKINS.find((k) => k.id === s.skin), wx = WEATHERS.find((w) => w.id === s.weather);
    const bots = mode.id === 'trial' ? 'Solo' : s.bots ? `${s.botCount} bots` : 'Solo';
    this.panel.innerHTML = `<div id="logo"><b>DIRT RUSH</b><span>Off-road moto</span></div>
      <div id="tabs">${tabs.map(([id, n]) => `<button class="tab ${this.tab === id ? 'on' : ''}" data-tab="${id}">${n}</button>`).join('')}</div>
      <div id="tabBody">${body}</div>
      <div id="menuFoot"><div id="summary"><b>${t.name}</b> · ${mode.name} · ${bots}<br>${bike.name} · ${skin.name} · ${wx.name}, ${this.fmtHour(s.hour)}</div><button id="startBtn">Start</button></div>`;
    this.paintCanvases();
  }
  trackTab() {
    const s = this.s, t = this.track, modes = MODES[t.kind];
    let h = `<h3>Choose a track</h3><div class="grid g2">${TRACKS.map((k) => `<button class="card ${k.id === s.track ? 'on' : ''}" data-track="${k.id}"><canvas width="300" height="150" data-prev="${k.id}"></canvas><div class="nm">${k.name} ${k.kind === 'park' ? '<span class="tag sp">Special</span>' : ''}</div><div class="sub">${k.blurb}</div>${k.kind === 'race' ? `<div class="sub">Difficulty<span class="dots">${[1, 2, 3].map((i) => `<i class="${i <= k.difficulty ? 'f' : ''}"></i>`).join('')}</span></div>` : '<div class="sub">Jumps · Flips · Drifts</div>'}</button>`).join('')}</div>`;
    h += `<h3>Mode</h3><div class="grid g${modes.length}">${modes.map((m) => `<button class="card ${m.id === s.mode ? 'on' : ''}" data-mode="${m.id}"><div class="nm">${m.name}</div><div class="sub">${m.desc}</div></button>`).join('')}</div>`;
    if (s.mode === 'race') h += `<h3>Race length</h3><div class="row">${RACE_LEN.map((r) => `<button class="pill ${r.id === s.raceLen ? 'on' : ''}" data-len="${r.id}">${r.label}</button>`).join('')}</div>`;
    if (s.mode !== 'trial') {
      h += `<h3>Opponents</h3><div class="row"><button class="pill ${!s.bots ? 'on' : ''}" data-bots="0">Singleplayer</button><button class="pill ${s.bots ? 'on' : ''}" data-bots="1">Vs bots</button></div>`;
      if (s.bots) h += `<div class="lbl"><span>Number of bots</span><b>${s.botCount}</b></div><input class="range" type="range" min="1" max="7" step="1" value="${s.botCount}" data-in="botCount"><div class="lbl"><span>Skill</span></div><div class="row">${['easy', 'medium', 'hard'].map((d) => `<button class="pill ${s.difficulty === d ? 'on' : ''}" data-diff="${d}">${d}</button>`).join('')}</div>`;
    }
    return h;
  }
  bikeTab() {
    const s = this.s;
    return `<h3>Pick your ride</h3><div class="grid">${BIKES.map((b) => { const st = bikeStats(b); return `<button class="card ${b.id === s.bike ? 'on' : ''}" data-bike="${b.id}"><div class="nm">${b.name} <span class="tag">${b.tag.split('·')[0].trim()}</span></div><div class="sub">${b.desc}</div>${[['Speed', st.speed], ['Accel', st.accel], ['Handling', st.handling], ['Air', st.air]].map(([n, v]) => `<div class="stat"><span>${n}</span><div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`).join('')}</button>`; }).join('')}</div><div class="hint">Each bike has its own engine note: screaming two-stroke, four-stroke single, big-bore 450, parallel twin and an electric whine. Drag the bike on the right to look around.</div>`;
  }
  skinTab() {
    const s = this.s, grp = (g) => SKINS.filter((k) => k.group === g);
    const sw = (k) => `<button class="card sw ${k.id === s.skin ? 'on' : ''}" data-skin="${k.id}"><canvas width="160" height="90" data-skin-prev="${k.id}"></canvas><div class="nm" style="font-size:14px">${k.name}</div></button>`;
    return `<h3>Standard liveries</h3><div class="grid g3">${grp('STANDARD').map(sw).join('')}</div><h3>Special editions</h3><div class="grid g2">${grp('SPECIAL').map(sw).join('')}</div><div class="hint">Special liveries add extra geometry and effects: studded leather, spikes, Christmas lights and a flaming exhaust trail.</div>`;
  }
  skyTab() {
    const s = this.s;
    return `<h3>Weather</h3><div class="grid g3">${WEATHERS.map((w) => `<button class="pill ${w.id === s.weather ? 'on' : ''}" data-wx="${w.id}">${w.name}</button>`).join('')}</div>
      <h3>Time of day</h3><div class="lbl"><span>Hour</span><b id="hourLbl">${this.fmtHour(s.hour)}</b></div><input class="range" type="range" min="0" max="24" step="0.25" value="${s.hour}" data-in="hour"><div class="sky" id="skyBar"></div>
      <div class="row"><button class="pill" data-hour="6.5">Dawn</button><button class="pill" data-hour="12">Noon</button><button class="pill" data-hour="17.8">Sunset</button><button class="pill" data-hour="22">Night</button></div>
      <div class="hint">Rain and storms make the dirt slick and muddy. Fog, night and snow change how far you can see — your bike has a headlight.</div>`;
  }
  moreTab() {
    const s = this.s;
    return `<h3>Graphics</h3><div class="row">${['Low', 'Medium', 'High'].map((n, i) => `<button class="pill ${s.quality === i ? 'on' : ''}" data-q="${i}">${n}</button>`).join('')}</div><div class="hint">Lower the setting if the game runs slowly (disables shadows on Low).</div>
      <h3>Volume</h3><input class="range" type="range" min="0" max="1" step="0.05" value="${s.volume}" data-in="volume">
      <h3>Credits</h3><div class="hint">Ground textures: Poly Haven (CC0) — Brown Mud Dry, Brown Mud 02, Dry Ground Rocks, Grass Path 2, Gravel Ground 01.</div><h3>Controls</h3><div class="keys"><kbd>Touch</kbd><span>On phones: on-screen buttons — ◀ ▶ steer, GAS, BRAKE (in the air: backflip / frontflip), HOP, DRIFT, CAM</span><kbd>W / ↑</kbd><span>Throttle</span><kbd>S / ↓</kbd><span>Brake · reverse</span><kbd>A D / ← →</kbd><span>Steer (and whip in the air)</span><kbd>SPACE</kbd><span>Hop — great for ramps</span><kbd>SHIFT</kbd><span>Handbrake — slide & drift</span><kbd>S in air</kbd><span>Backflip</span><kbd>W in air</kbd><span>Frontflip</span><kbd>C</kbd><span>Third / first person camera</span><kbd>R</kbd><span>Respawn on track</span><kbd>ESC</kbd><span>Pause menu / return to menu</span><kbd>M</kbd><span>Mute</span></div>`;
  }

  paintCanvases() {
    this.panel.querySelectorAll('canvas[data-prev]').forEach((c) => this.drawTrackPreview(c, TRACKS.find((t) => t.id === c.dataset.prev)));
    this.panel.querySelectorAll('canvas[data-skin-prev]').forEach((c) => {
      const sk = SKINS.find((k) => k.id === c.dataset.skinPrev), g = c.getContext('2d'), tex = skinTexture(sk).image;
      g.drawImage(tex, 0, 0, tex.width, tex.height * 0.6, 0, 0, c.width, c.height);
    });
    const bar = $('skyBar'); if (bar) this.paintSky(bar);
  }
  paintSky(bar) {
    const stops = []; for (let h = 0; h <= 24; h += 2) { const t = ((h - 6) / 12) * Math.PI, el = Math.sin(t) * 0.93; const day = clamp((el + 0.05) / 0.35, 0, 1), dusk = Math.exp(-Math.pow(el / 0.13, 2)); const r = Math.round(10 + day * 110 + dusk * 150), g = Math.round(14 + day * 150 + dusk * 70), b = Math.round(34 + day * 180 - dusk * 40); stops.push(`rgb(${clamp(r, 0, 255)},${clamp(g, 0, 255)},${clamp(b, 0, 255)}) ${(h / 24) * 100}%`); }
    bar.style.background = `linear-gradient(90deg,${stops.join(',')})`; bar.innerHTML = `<div style="position:relative;height:100%"><div id="skyMark" style="position:absolute;top:0;bottom:0;width:3px;background:#fff;left:${(this.s.hour / 24) * 100}%;box-shadow:0 0 8px #fff"></div></div>`;
  }
  drawTrackPreview(c, def) {
    const g = c.getContext('2d'), W = c.width, H = c.height; g.fillStyle = '#12161e'; g.fillRect(0, 0, W, H);
    const cl = buildCenterline(def.pts, 4); let ext = 0; for (let i = 0; i < cl.n; i++) ext = Math.max(ext, Math.abs(cl.x[i]), Math.abs(cl.z[i]));
    if (def.kind === 'park') ext = def.arena;
    const sc = (H / 2 - 10) / ext; g.save(); g.translate(W / 2, H / 2); g.scale(sc, sc);
    if (def.kind === 'park') {
      g.fillStyle = 'rgba(190,150,100,.3)'; g.fillRect(-def.arena, -def.arena, def.arena * 2, def.arena * 2); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2 / sc; g.beginPath(); g.arc(def.drift.x, def.drift.z, def.drift.r, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 9; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; i ? g.lineTo(cl.x[k], cl.z[k]) : g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.fillStyle = '#ffc21a'; def.ramps.forEach((r) => g.fillRect(r.x - 5, r.z - 5, 10, 10)); const L = cl.L; def.jumps.forEach((j) => { const f = j.f * cl.n, i = Math.floor(f) % cl.n; g.fillRect(cl.x[i] - 5, cl.z[i] - 5, 10, 10); });
    } else {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#000'; g.lineWidth = 18; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; i ? g.lineTo(cl.x[k], cl.z[k]) : g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.strokeStyle = '#d8a46a'; g.lineWidth = 11; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; i ? g.lineTo(cl.x[k], cl.z[k]) : g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.fillStyle = '#5a3418'; def.mud.forEach((m) => { for (let f = m.a; f < m.b; f += 0.004) { const i = Math.floor(f * cl.n) % cl.n; g.beginPath(); g.arc(cl.x[i], cl.z[i], 6, 0, 7); g.fill(); } });
      g.fillStyle = '#18d4ff'; def.jumps.forEach((j) => { const i = Math.floor(j.f * cl.n) % cl.n; g.fillRect(cl.x[i] - 7, cl.z[i] - 7, 14, 14); });
      g.fillStyle = '#fff'; g.fillRect(cl.x[0] - 10, cl.z[0] - 3, 20, 6);
    }
    g.restore();
  }

  onClick(e) {
    const el = e.target.closest('button'); if (!el) return; const d = el.dataset, s = this.s; this.sfx.click();
    if (el.id === 'startBtn') return this.startGame();
    if (d.tab) { this.tab = d.tab; this.render(); return; }
    if (d.track) { s.track = d.track; this.fixMode(); }
    else if (d.mode) s.mode = d.mode;
    else if (d.len) s.raceLen = d.len;
    else if (d.bots !== undefined) s.bots = d.bots === '1';
    else if (d.diff) s.difficulty = d.diff;
    else if (d.bike) { s.bike = d.bike; this.refreshBike(); }
    else if (d.skin) { s.skin = d.skin; this.refreshBike(); }
    else if (d.wx) s.weather = d.wx;
    else if (d.hour) s.hour = +d.hour;
    else if (d.q !== undefined) { s.quality = +d.q; this.game.setQuality(s.quality); }
    else return;
    this.save(); this.render();
  }
  onInput(e) {
    const el = e.target, k = el.dataset.in; if (!k) return; const s = this.s;
    if (k === 'botCount') { s.botCount = +el.value; el.previousElementSibling.querySelector('b').textContent = s.botCount; }
    else if (k === 'hour') { s.hour = +el.value; $('hourLbl').textContent = this.fmtHour(s.hour); const m = $('skyMark'); if (m) m.style.left = (s.hour / 24 * 100) + '%'; const sm = this.panel.querySelector('#summary'); }
    else if (k === 'volume') { s.volume = +el.value; this.sfx.setVolume(s.volume); }
    this.save();
  }
  async startGame() {
    const s = this.s, t = this.track, btn = $('startBtn'); btn.disabled = true; btn.textContent = 'Loading…';
    await this.sfx.init(); this.sfx.setVolume(s.volume);
    const len = RACE_LEN.find((r) => r.id === s.raceLen) || RACE_LEN[0];
    const cfg = { track: s.track, mode: s.mode, bike: s.bike, skin: s.skin, bots: s.mode === 'trial' ? false : s.bots, botCount: s.botCount, difficulty: s.difficulty, weather: s.weather, hour: s.hour,
      laps: s.mode === 'trial' ? 3 : len.laps || 3, timeLimit: s.mode === 'race' ? (len.time || 0) : s.mode === 'freestyle' ? 180 : 0, raceLabel: s.mode === 'race' ? len.label.toUpperCase() : '' };
    $('loading').classList.remove('hidden'); $('loadMsg').textContent = 'Building ' + t.name + '…';
    await new Promise((r) => setTimeout(r, 40));
    try { await this.game.start(cfg); } catch (err) { console.error(err); $('loadMsg').textContent = 'Error: ' + err.message; btn.disabled = false; btn.textContent = 'Start'; return; }
    $('loading').classList.add('hidden'); $('menu').classList.add('hidden'); this.game.input.clearEdges();
  }
}
