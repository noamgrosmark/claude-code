import * as THREE from 'three';
import { clamp, lerp, smooth, wrapPi, rng } from './util.js';
import { TRACKS } from './tracks.js';
import { buildField, SURF } from './field.js';
import { buildTerrain, buildScenery, createTracks } from './scenery.js';
import { Environment } from './env.js';
import { Bike, NO_INPUT } from './physics.js';
import { BIKES } from './bikes.js';
import { SKINS } from './skins.js';
import { createBike } from './bikemesh.js';
import { BotBrain, BOT_NAMES } from './bots.js';
import { Particles, createShock } from './fx.js';

const $ = (id) => document.getElementById(id);
const STEP = 1 / 120;
const TS_DURATION = 3.0, TS_COOLDOWN = 10;
const fmtTime = (t) => { if (!isFinite(t)) return '--:--.--'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
const ord = (n) => (n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH');
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _n = new THREE.Vector3(), _near = { i: 0, s: 0, d: 0, lat: 0 };
const _up = new THREE.Vector3(0, 1, 0), _c1 = new THREE.Color(), _c2 = new THREE.Color();

export class Game {
  constructor(canvas, sfx, input) {
    this.canvas = canvas; this.sfx = sfx; this.input = input;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2600);
    this.state = 'menu'; this.fields = {}; this.session = null; this.garage = null; this.quality = 1;
    this.clock = new THREE.Clock(); this.acc = 0; this.time = 0; this.fovCur = 65; this.camYaw = 0; this.camPos = new THREE.Vector3(); this.shake = 0;
    this.fp = false; this.ts = { active: false, t: 0, cd: 0 }; this.frame = 0;
    this.onMenuRequest = null;
    window.addEventListener('resize', () => this.resize());
    const mb = $('menuBtn'); if (mb) mb.addEventListener('click', () => { this.sfx.click(); this.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && (this.state === 'racing' || this.state === 'countdown')) this.pause(); });
    this.resize();
  }
  setQuality(q) { this.quality = q; this.resize(); }
  resize() {
    const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio([1, Math.min(dpr, 1.5), Math.min(dpr, 2)][this.quality] || 1);
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled = this.quality > 0;
    if (this.session) this.session.particles.forEach((p) => p.setScale(h * this.renderer.getPixelRatio() * 1.0));
  }

  // =============================================================== session setup
  async start(cfg) {
    this.endSession(true);
    const def = TRACKS.find((t) => t.id === cfg.track) || TRACKS[0];
    const W = this.fields[def.id] || (this.fields[def.id] = buildField(def));
    W.clearObstacles();
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x87a8c8);
    const terrain = buildTerrain(W); scene.add(terrain.mesh);
    const scenery = buildScenery(W, this.quality === 0 ? 0.45 : this.quality === 1 ? 0.8 : 1); scene.add(scenery);
    const env = new Environment(scene, this.renderer, def, this.quality);
    env.attachTerrain(terrain.mat); env.setWeather(cfg.weather); env.setHour(cfg.hour);
    env.onThunder = (d) => this.sfx.thunder(d);
    const dust = new Particles(scene, 5000, false), add = new Particles(scene, 3000, true);
    const trail = createTracks(1800); scene.add(trail.mesh);
    const shock = createShock(scene);
    const S = this.session = {
      cfg, def, W, scene, env, terrain, scenery, particles: [dust, add], dust, add, trail, shock, racers: [], player: null,
      mode: cfg.mode, t: 0, raceT: 0, count: cfg.mode === 'infinite' || cfg.mode === 'roam' ? 0 : 3.6, countLast: 99, over: false, finishAt: 0,
      score: 0, combo: 1, comboT: 0, driftPts: 0, driftT: 0, tricksTotal: 0, flipsDone: 0, timeLeft: cfg.timeLimit || 0, rainAcc: 0,
      lights: { head: null, fire: null }, hudT: 0, mapT: 0, wrongT: 0, bannerT: 0, botTick: 0, trailAcc: new Map(), best: this.loadBest(def.id, cfg.mode),
    };
    // racers
    const bikeSpec = BIKES.find((b) => b.id === cfg.bike) || BIKES[0];
    const skin = SKINS.find((s) => s.id === cfg.skin) || SKINS[0];
    const nBots = cfg.bots ? clamp(cfg.botCount | 0, 1, 7) : 0;
    const total = 1 + nBots;
    const playerSlot = Math.min(total - 1, Math.floor(total * 0.55));
    const diffSkill = { easy: 0.78, medium: 0.88, hard: 0.97 }[cfg.difficulty || 'medium'];
    const rand = rng((Date.now() & 0xffff) + 7);
    const usedSkins = new Set([skin.id]);
    const names = BOT_NAMES.slice().sort(() => rand() - 0.5);
    for (let k = 0; k < total; k++) {
      const isPlayer = k === playerSlot;
      let spec = bikeSpec, sk = skin, name = 'YOU', brain = null;
      if (!isPlayer) {
        spec = BIKES[Math.floor(rand() * BIKES.length)];
        const pool = SKINS.filter((x) => !usedSkins.has(x.id)); sk = pool[Math.floor(rand() * pool.length)] || SKINS[0]; usedSkins.add(sk.id);
        name = names[k % names.length]; brain = new BotBrain(clamp(diffSkill + (rand() - 0.5) * 0.08, 0.6, 1.0), 100 + k * 17);
      }
      this.addRacer({ spec, skin: sk, name, isPlayer, number: isPlayer ? 7 : 10 + k * 11 + Math.floor(rand() * 9), brain, slot: k });
    }
    S.player = S.racers.find((r) => r.isPlayer);
    const pr = S.player;
    // lights on the player's bike
    const head = new THREE.SpotLight(0xfff1d0, 0, 130, 0.62, 0.7, 1.0); head.position.copy(pr.mesh.headLocal); head.position.z += 0.4; pr.mesh.root.add(head);
    const tgt = new THREE.Object3D(); tgt.position.set(0, 0.2, 14); pr.mesh.root.add(tgt); head.target = tgt; S.lights.head = head;
    if (pr.skin.id === 'fire') { const f = new THREE.PointLight(0xff6a1a, 6, 9, 2); f.position.set(0, 0.2, -0.9); pr.mesh.root.add(f); S.lights.fire = f; }
    this.buildMinimap();
    // camera start
    this.fp = false; this.setFirstPerson(false);
    const b = pr.bike; this.camYaw = Math.atan2(_v.set(0, 0, 1).applyQuaternion(b.q).x, _v.z); this.camPos.copy(b.pos).add(_v.set(-Math.sin(this.camYaw) * 6, 2.2, -Math.cos(this.camYaw) * 6));
    this.camera.position.copy(this.camPos);
    this.ts = { active: false, t: 0, cd: 0 }; document.body.classList.remove('frozen');
    this.state = S.count > 0 ? 'countdown' : 'racing';
    this.acc = 0; this.clock.getDelta();
    this.setupHud();
    if (this.sfx.ready) { for (const r of S.racers) r.eng = this.sfx.createEngine(r.spec, r.isPlayer); }
    this.resize();
    this.banner(def.name, cfg.mode === 'race' ? `${cfg.raceLabel || ''} · ${nBots ? nBots + ' BOTS' : 'SOLO'}`.trim() : '', 2000);
  }

  addRacer({ spec, skin, name, isPlayer, number, brain, slot }) {
    const S = this.session, W = S.W;
    const bike = new Bike(spec), mesh = createBike(spec, skin, { number });
    S.scene.add(mesh.root);
    const p = W.startSlot(slot);
    const slopePitch = -Math.atan2(W.height(p.x + Math.sin(p.yaw) * 3, p.z + Math.cos(p.yaw) * 3) - p.y, 3);
    bike.reset(p.x, p.y + 0.9, p.z, p.yaw, 0, slopePitch);
    const r = { spec, skin, name, isPlayer, number, bike, mesh, brain, eng: null, sU: 0, hint: -1, lap: 0, lapTimes: [], lapStart: 0, finished: false, finishT: 0, bestLap: Infinity, lastSafe: { x: p.x, z: p.z, yaw: p.yaw }, safeT: 0, prevFwd: 0, input: NO_INPUT, crashHandled: false, upsideT: 0, rank: 1, color: skin.suit, jingleT: 2, trackD: 0, lat: 0, rubber: 1 };
    // starting progress (negative before the line)
    W.nearest(p.x, p.z, -1, _near); r.sU = _near.s > W.L / 2 ? _near.s - W.L : _near.s; r.hint = _near.i; r.progS = _near.s;
    S.racers.push(r); return r;
  }

  endSession(silent) {
    const S = this.session; if (!S) return;
    for (const r of S.racers) { if (r.eng) r.eng.stop(); }
    S.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    S.env.rain.obj.geometry.dispose();
    this.session = null; this.state = 'menu'; document.body.classList.remove('frozen');
    if (!silent) { /* caller shows menu */ }
  }

  loadBest(track, mode) { try { return JSON.parse(localStorage.getItem(`dirtrush.best.${track}.${mode}`)) || null; } catch (e) { return null; } }
  saveBest(track, mode, v) { try { localStorage.setItem(`dirtrush.best.${track}.${mode}`, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

  // =============================================================== main loop
  frameLoop() {
    requestAnimationFrame(() => this.frameLoop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.frame++;
    if (this.state === 'menu') { if (this.garage) this.garage.render(dt); return; }
    if (this.state === 'paused') { this.renderer.render(this.session.scene, this.camera); return; }
    this.update(dt);
    this.renderer.render(this.session.scene, this.camera);
  }

  update(dt) {
    const S = this.session, W = S.W, pl = S.player, inp = this.input;
    this.time += dt; S.t += dt; this.dt = dt;
    // ---- global key presses
    if (inp.pressed('Escape', 'KeyP')) { this.pause(); return; }
    if (inp.pressed('KeyC')) { this.setFirstPerson(!this.fp); }
    if (inp.pressed('KeyM')) { const m = this.sfx.toggleMute(); this.banner(m ? 'MUTED' : 'SOUND ON', '', 700); }
    if (inp.pressed('KeyR') && this.state === 'racing') { this.respawn(pl, 0); this.sfx.click(); }
    if (inp.pressed('KeyT')) this.tryTimeStop();
    // ---- countdown
    if (this.state === 'countdown') {
      S.count -= dt; const n = Math.ceil(S.count - 0.6);
      if (n !== S.countLast) { S.countLast = n; if (n > 0 && n <= 3) { this.setCount(String(n)); this.sfx.beep(660, 0.14, 0.3); } else if (n <= 0) { this.setCount('GO!'); this.sfx.beep(1320, 0.45, 0.35); this.state = 'racing'; S.raceT = 0; setTimeout(() => this.setCount(''), 700); } }
    }
    // ---- time stop
    this.updateTimeStop(dt);
    const frozen = this.ts.active;
    // ---- player input
    const pin = this.readInput(pl);
    pl.bike.airPitchIn = pin.pitch;
    // ---- physics
    this.acc += dt; let n = 0;
    while (this.acc >= STEP) {
      this.stepWorld(STEP, pin, frozen); this.acc -= STEP; if (++n > 6) { this.acc = 0; break; }
    }
    // ---- game logic
    if (this.state === 'racing' || this.state === 'countdown') this.updateRace(dt);
    this.updateEvents(dt, frozen);
    this.updateVisuals(dt, frozen);
    this.updateFx(dt, frozen);
    S.env.update(dt, this.camera, pl.bike.pos, frozen);
    S.particles.forEach((p) => p.update(dt, frozen, (x, z) => W.height(x, z)));
    S.shock.update(dt, this.camera.position);
    this.updateCamera(dt);
    this.updateAudio(dt, frozen);
    this.updateHud(dt);
    // lights vs time of day
    const night = S.env.night || 0;
    S.lights.head.intensity = 380 * night * night + 120 * (S.env.weather.id === 'fog' ? 1 : 0);
    if (S.lights.fire) S.lights.fire.intensity = 5 + Math.random() * 4;
  }

  // =============================================================== input -> bike controls
  readInput(r) {
    const i = this.input, b = r.bike, st = this.state;
    const up = i.isDown('KeyW', 'ArrowUp'), dn = i.isDown('KeyS', 'ArrowDown'), lf = i.isDown('KeyA', 'ArrowLeft'), rt = i.isDown('KeyD', 'ArrowRight');
    const steerTarget = (lf ? 1 : 0) - (rt ? 1 : 0);
    const thrT = up ? 1 : 0;
    r.thrIn = clamp((r.thrIn || 0) + clamp(thrT - (r.thrIn || 0), -this.dt * 12, this.dt * 5), 0, 1); // throttle ramps up in 0.2s so a key tap isn't a full-throttle slam
    const air = !b.grounded && b.air > 0.04;
    const inp = { thr: up ? Math.max(0.2, r.thrIn) : r.thrIn * 0.5, brake: 0, steer: steerTarget, hb: i.isDown('ShiftLeft', 'ShiftRight'), pitch: 0, roll: 0, jump: false, rev: false };
    if (dn) { if (b.fwdSpeed < 0.8 && !up) { inp.rev = true; inp.thr = 0; } else inp.brake = 1; }
    if (air) {
      if (dn) inp.pitch = -1;                       // nose up = backflip
      if (up && b.air > 0.35) inp.pitch = 1;        // nose down = frontflip (after a short grace so gassing off a ramp doesn't nose-dive)
      inp.roll = steerTarget; inp.steer = steerTarget;
      inp.brake = 0; inp.rev = false;
    }
    if (i.pressed('Space') && st === 'racing') inp.jump = true;
    if (st === 'countdown') return { thr: inp.thr, brake: 0, steer: 0, hb: true, pitch: 0, roll: 0, jump: false, rev: false };
    if (st !== 'racing' && st !== 'finished') return NO_INPUT;
    if (st === 'finished' && r.isPlayer) return { thr: 0.2, brake: 0.3, steer: 0, hb: false, pitch: 0, roll: 0, jump: false, rev: false };
    return inp;
  }

  // =============================================================== physics step for everybody
  stepWorld(h, pin, frozen) {
    const S = this.session, W = S.W, env = { wet: S.env.wet };
    S.botTick++;
    for (const r of S.racers) {
      const b = r.bike;
      if (r.isPlayer) { b.step(h, pin, W, env); continue; }
      if (frozen) continue;
      if (S.botTick % 2 === 0 || !r.input) {
        if (this.state === 'countdown') r.input = { thr: S.count < 1.2 ? 0.7 : 0.25, brake: 0, steer: 0, hb: true, pitch: 0, roll: 0, jump: false, rev: false };
        else if (r.finished) r.input = { thr: 0.3, brake: 0.2, steer: r.brain ? r.input.steer : 0, hb: false, pitch: 0, roll: 0, jump: false, rev: false };
        else {
          let rub = 1;
          if (S.mode === 'race' && S.cfg.difficulty !== 'hard') { const gap = S.player.sU - r.sU; rub = gap > 140 ? 1.06 : gap < -140 ? 0.94 : 1; }
          r.input = r.brain.control(h * 2, b, W, S.racers, { rubber: rub, wet: env.wet, running: this.state === 'racing' });
        }
      }
      b.step(h, r.input, W, env);
    }
    this.collide(h, frozen);
  }

  collide(h, frozen) {
    const S = this.session, W = S.W, R = S.racers;
    // bike vs bike
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i].bike, b = R[j].bike;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > 1.1 * 1.1 || Math.abs(a.pos.y - b.pos.y) > 1.5) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, pen = 1.1 - d;
      const aFrozen = frozen && !R[i].isPlayer, bFrozen = frozen && !R[j].isPlayer;
      const wa = aFrozen ? 0 : bFrozen ? 1 : 0.5, wb = bFrozen ? 0 : aFrozen ? 1 : 0.5;
      if (!aFrozen) { a.pos.x -= nx * pen * (bFrozen ? 1 : 0.5); a.pos.z -= nz * pen * (bFrozen ? 1 : 0.5); }
      if (!bFrozen) { b.pos.x += nx * pen * (aFrozen ? 1 : 0.5); b.pos.z += nz * pen * (aFrozen ? 1 : 0.5); }
      const vn = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (vn < 0) {
        const jn = -(1.2) * vn;
        if (!aFrozen) { a.vel.x -= nx * jn * wa; a.vel.z -= nz * jn * wa; }
        if (!bFrozen) { b.vel.x += nx * jn * wb; b.vel.z += nz * jn * wb; }
        if (-vn > 1.5 && R[i].hitCd !== S.t) { R[i].hitCd = R[j].hitCd = S.t; if (R[i].isPlayer || R[j].isPlayer) { this.sfx.hit(clamp(-vn / 6, 0.2, 1)); this.shake = Math.max(this.shake, 0.12); } }
      }
    }
    // bike vs scenery obstacles
    for (const r of R) {
      if (frozen && !r.isPlayer) continue;
      const b = r.bike, o = W.hitObstacle(b.pos.x, b.pos.z, 0.55);
      if (!o) continue;
      if (b.pos.y - W.height(o.x, o.z) > 2.2) continue; // flew over
      let dx = b.pos.x - o.x, dz = b.pos.z - o.z; const d = Math.hypot(dx, dz) || 0.01; dx /= d; dz /= d;
      const pen = o.r + 0.55 - d; b.pos.x += dx * pen; b.pos.z += dz * pen;
      const vn = b.vel.x * dx + b.vel.z * dz;
      if (vn < 0) {
        b.vel.x -= (1.25) * vn * dx; b.vel.z -= (1.25) * vn * dz; b.vel.x *= 0.82; b.vel.z *= 0.82;
        if (-vn > 4) { if (r.isPlayer) { this.sfx.hit(clamp(-vn / 12, 0.3, 1)); this.shake = Math.max(this.shake, clamp(-vn / 30, 0.1, 0.5)); S.add.emit(b.pos.x - dx * 0.5, b.pos.y + 0.4, b.pos.z - dz * 0.5, 0, 2, 0, 0.5, 0.3, 0.7, 0.8, 0.8, 0.8, 0.5, 4, 0.9, 1); }
          if (-vn > 9.5 && o.kind !== 'bale' && !b.crashed) { b.crashed = true; b.crashT = 0; b.crashEvt = -vn; } }
      }
    }
  }

  // =============================================================== respawn
  respawn(r, speed = 0) {
    const S = this.session, W = S.W, b = r.bike;
    let x, z, yaw;
    if (r.isPlayer || !r.brain || S.def.kind === 'park') { ({ x, z, yaw } = r.lastSafe); }
    else { const p = W.at(r.brain.s, 0); x = p.x; z = p.z; yaw = p.yaw; }
    if (!r.isPlayer && r.brain) { W.nearest(x, z, -1, _near); r.hint = _near.i; r.brain.hint = _near.i; r.brain.stuck = 0; r.brain.progS = undefined; r.brain.steerS = 0; }
    const hh = W.height(x, z), h2 = W.height(x + Math.sin(yaw) * 3, z + Math.cos(yaw) * 3);
    b.reset(x, hh + 0.95, z, yaw, speed, -Math.atan2(h2 - hh, 3));
    r.crashHandled = false; r.upsideT = 0; r.noMoveT = 0;
    if (r.isPlayer) { this.camYaw = yaw; this.shake = 0; this.sfx.whoosh(0.3); S.comboT = 0; S.driftPts = 0; }
    S.add.emit(x, hh + 0.5, z, 0, 1, 0, 0.5, 0.5, 2.5, 0.8, 0.9, 1, 0.6, 0, 0.95, 1);
  }

  // =============================================================== race logic
  updateRace(dt) {
    const S = this.session, W = S.W, cfg = S.cfg, running = this.state === 'racing';
    if (running) S.raceT += dt;
    const raceTrack = !W.park;
    for (const r of S.racers) {
      const b = r.bike;
      // track progress
      W.nearest(b.pos.x, b.pos.z, r.hint, _near); r.hint = _near.i; r.lat = _near.lat; r.trackD = _near.d;
      let d = _near.s - r.progS; if (d > W.L / 2) d -= W.L; if (d < -W.L / 2) d += W.L;
      if (raceTrack && !r.finished && !b.crashed && running) r.sU += d;
      r.progS = _near.s;
      // remember a safe place to respawn
      r.safeT -= dt;
      if (r.safeT <= 0 && b.grounded && !b.crashed && b.speed > 1.5 && b.up(_v).y > 0.8) {
        const ok = raceTrack ? Math.abs(_near.lat) < W.halfW + 2 : Math.max(Math.abs(b.pos.x), Math.abs(b.pos.z)) < S.def.arena - 6;
        if (ok) { b.forward(_v); r.lastSafe = { x: b.pos.x, z: b.pos.z, yaw: Math.atan2(_v.x, _v.z) }; r.safeT = 0.5; }
      }
      // crash handling
      if (b.crashed) {
        if (!r.crashHandled) {
          r.crashHandled = true; const ev = b.crashEvt || 6;
          S.add.emit(b.pos.x, b.pos.y + 0.4, b.pos.z, 0, 3, 0, 0.35, 0.3, 0.5, 1, 0.8, 0.4, 1, 6, 0.9, 1);
          for (let k = 0; k < 18; k++) S.dust.emit(b.pos.x, b.pos.y + 0.3, b.pos.z, (Math.random() - 0.5) * 7, 1 + Math.random() * 4, (Math.random() - 0.5) * 7, 1.2, 0.6, 2.4, ...this.dustRGB(), 0.45, 0, 0.94, 0);
          if (r.isPlayer) { this.sfx.crash(ev); this.shake = 0.8; if (S.mode !== 'infinite' || true) this.banner('WIPEOUT', '', 1100); this.breakCombo(true); }
          else if (this.camDist(b.pos) < 60) this.sfx.crash(ev * 0.5);
        }
        if (b.crashT > 2.0) this.respawn(r, r.isPlayer ? 0 : 6);
      }
      // flipped over / stuck
      if (running) {
        if (b.grounded && b.up(_v).y < 0.3 && b.speed < 3) r.upsideT += dt; else r.upsideT = 0;
        if (r.upsideT > 1.6) this.respawn(r, 0);
        if (!r.isPlayer && r.brain && r.brain.needRespawn) this.respawn(r, 6);
      }
      // laps
      if (raceTrack && running && !r.finished && (S.mode === 'race' || S.mode === 'trial')) {
        const lapNow = Math.max(0, Math.floor(r.sU / W.L));
        if (lapNow > r.lap) {
          const lt = S.raceT - r.lapStart; r.lap = lapNow; r.lapStart = S.raceT; r.lapTimes.push(lt); r.bestLap = Math.min(r.bestLap, lt);
          const target = cfg.laps || 3;
          if (r.isPlayer) { this.sfx.chime(); if (lt <= r.bestLap + 1e-6 && r.lapTimes.length > 1) this.banner('BEST LAP', fmtTime(lt), 1500); else this.banner(r.lap >= target && !cfg.timeLimit ? 'FINAL LAP DONE' : `LAP ${r.lap}`, fmtTime(lt), 1300); }
          if (!cfg.timeLimit && r.lap >= target) { r.finished = true; r.finishT = S.raceT; if (r.isPlayer) { this.sfx.fanfare(); this.confetti(r.bike.pos); } }
        }
      }
    }
    // ranking
    if (raceTrack && (S.mode === 'race')) {
      const arr = S.racers.slice().sort((a, b) => (a.finished && b.finished ? a.finishT - b.finishT : a.finished ? -1 : b.finished ? 1 : b.sU - a.sU));
      arr.forEach((r, i) => { r.rank = i + 1; });
    }
    // wrong way
    const pl = S.player;
    if (raceTrack && running && !pl.finished) {
      const tp = W.at(pl.progS, 0, _near); pl.bike.forward(_v);
      const dot = _v.x * tp.tx + _v.z * tp.tz;
      S.wrongT = dot < -0.35 && pl.bike.speed > 4 ? S.wrongT + dt : Math.max(0, S.wrongT - dt * 2);
    } else S.wrongT = 0;
    // end conditions
    if (running && !S.over) {
      if (S.mode === 'race') {
        const done = S.racers.filter((r) => r.finished).length;
        if (cfg.timeLimit) { S.timeLeft = Math.max(0, cfg.timeLimit - S.raceT); if (S.timeLeft <= 0) this.finishRace(); }
        else if (pl.finished) { if (!S.finishAt) S.finishAt = S.raceT; if (S.racers.every((r) => r.finished) || S.raceT - S.finishAt > 14) this.finishRace(); }
        else if (done === S.racers.length) this.finishRace();
      } else if (S.mode === 'trial') { if (pl.finished) this.finishRace(); }
      else if (S.mode === 'freestyle') { S.timeLeft = Math.max(0, cfg.timeLimit - S.raceT); if (S.timeLeft <= 0) this.finishRace(); }
    }
  }

  finishRace() {
    const S = this.session; if (S.over) return; S.over = true; this.state = 'finished';
    const pl = S.player; setTimeout(() => this.showResults(), 1400);
    if (S.mode === 'freestyle') this.sfx.fanfare();
  }

  showResults() {
    const S = this.session; if (!S || this.state !== 'finished') return;
    const W = S.W, mode = S.mode, pl = S.player, box = $('resultsBox');
    let html = '';
    if (mode === 'race') {
      const arr = S.racers.slice().sort((a, b) => a.rank - b.rank);
      const win = pl.rank === 1;
      html += `<h2>${win ? 'Victory!' : 'Race over'}</h2><div class="oswald" style="color:var(--dim)">You finished ${pl.rank}<small>${ord(pl.rank)}</small> of ${arr.length}</div><table><tr><th>#</th><th>Rider</th><th>${S.cfg.timeLimit ? 'Laps' : 'Time'}</th><th>Best lap</th></tr>`;
      for (const r of arr) html += `<tr class="${r.isPlayer ? 'me' : ''}"><td>${r.rank}</td><td>${r.name}</td><td>${S.cfg.timeLimit ? r.lap + ' laps' : r.finished ? fmtTime(r.finishT) : 'DNF'}</td><td>${isFinite(r.bestLap) ? fmtTime(r.bestLap) : '--'}</td></tr>`;
      html += '</table>';
    } else if (mode === 'trial') {
      const best = pl.bestLap, prev = S.best; const total = pl.finishT;
      let rec = false; if (isFinite(best) && (!prev || best < prev.best)) { this.saveBest(S.def.id, mode, { best }); rec = true; }
      html += `<h2>${rec ? 'New record!' : 'Time trial'}</h2><table><tr><th>Lap</th><th>Time</th></tr>${pl.lapTimes.map((t, i) => `<tr class="${t === best ? 'me' : ''}"><td>${i + 1}</td><td>${fmtTime(t)}</td></tr>`).join('')}</table><div class="oswald" style="margin-top:10px">Total ${fmtTime(total)} · Best ${fmtTime(best)}${prev ? ` · Record ${fmtTime(Math.min(prev.best, best))}` : ''}</div>`;
    } else if (mode === 'freestyle') {
      const prev = S.best; let rec = false; if (!prev || S.score > prev.score) { this.saveBest(S.def.id, mode, { score: S.score }); rec = true; }
      html += `<h2>${rec ? 'New high score!' : 'Time!'}</h2><div class="oswald" style="font-size:54px;color:var(--acc2);font-style:italic">${S.score.toLocaleString()}</div><div class="hint">${S.flipsDone} flips · ${S.tricksTotal} tricks${prev ? ` · Best ${Math.max(prev.score, S.score).toLocaleString()}` : ''}</div>`;
    }
    html += `<div class="btns"><button class="btn pri" id="rsAgain">Race again</button><button class="btn" id="rsMenu">Return to menu</button></div>`;
    box.innerHTML = html; $('results').classList.remove('hidden');
    $('rsAgain').onclick = () => { $('results').classList.add('hidden'); this.sfx.click(); this.start(S.cfg); };
    $('rsMenu').onclick = () => { $('results').classList.add('hidden'); this.sfx.click(); this.toMenu(); };
  }

  // =============================================================== tricks, events, sounds
  updateEvents(dt, frozen) {
    const S = this.session, pl = S.player, b = pl.bike, mode = S.mode, scoring = mode === 'freestyle';
    for (const r of S.racers) {
      const bk = r.bike;
      r.bike.accelLong = (bk.fwdSpeed - r.prevFwd) / Math.max(dt, 1e-3); r.prevFwd += (bk.fwdSpeed - r.prevFwd) * 0.5;
      if (bk.landImpact > 0) {
        const imp = bk.landImpact; bk.landImpact = 0;
        const near = this.camDist(bk.pos) < 70;
        if (imp > 2.2 && near) {
          this.sfx.landing(imp, bk.surf.mud);
          for (let k = 0; k < 10 + imp; k++) { const a = Math.random() * 6.28; const sp = 1 + Math.random() * imp * 0.5; S.dust.emit(bk.pos.x, bk.pos.y - 0.6, bk.pos.z, Math.cos(a) * sp, 0.6 + Math.random() * 1.2, Math.sin(a) * sp, 1.2, 0.5, 2.6, ...this.dustRGB(bk), 0.5, 0, 0.94, r.isPlayer ? 1 : 0); }
        }
        if (r.isPlayer) { this.shake = Math.max(this.shake, clamp(imp / 22, 0, 0.7)); if (scoring) this.scoreLanding(r, imp); }
      }
      if (bk.bottomEvt > 0) {
        if (r.isPlayer && bk.bottomEvt > 2.5) { this.sfx.bottomOut(bk.bottomEvt); for (let k = 0; k < 7; k++) S.add.emit(bk.pos.x, bk.pos.y - 0.5, bk.pos.z, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.35, 0.12, 0.04, 1, 0.7, 0.25, 1, 9, 0.96, 1); this.shake = Math.max(this.shake, 0.18); }
        bk.bottomEvt = 0;
      }
      if (bk.jumpEvt) { bk.jumpEvt = 0; if (r.isPlayer) this.sfx.thud(0.45); }
      // flip whoosh
      if (r.isPlayer && !bk.grounded && bk.w.length() > 4 && S.t - (r.whooshT || 0) > 0.7) { r.whooshT = S.t; this.sfx.whoosh(0.6); }
      if (r.isPlayer && scoring) this.trackAir(r, dt);
    }
    if (scoring) {
      this.trackDrift(pl, dt);
      if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) this.breakCombo(false); }
    }
    // shake decay
    this.shake = Math.max(0, this.shake - dt * 1.8);
  }

  // ---- freestyle scoring
  trackAir(r, dt) {
    const S = this.session, b = r.bike, air = $('air');
    if (!b.grounded && b.air > 0.25) {
      const flips = Math.floor(Math.abs(b.flipAcc) / 5.2), spins = Math.floor(Math.abs(b.spinAcc) / 5.2);
      air.innerHTML = `AIR ${b.air.toFixed(1)}s${flips ? ` · ${flips}× ${b.flipAcc > 0 ? 'BACKFLIP' : 'FRONTFLIP'}` : ''}${spins ? ` · ${spins}× 360` : ''}`; air.classList.add('on');
      r.airMax = b.air; r.flipMax = b.flipAcc; r.spinMax = b.spinAcc;
    } else air.classList.remove('on');
  }
  scoreLanding(r, imp) {
    const S = this.session, b = r.bike;
    if (b.crashed) { return; }
    const air = r.airMax || 0, fl = Math.abs(r.flipMax || 0), sp = Math.abs(r.spinMax || 0);
    r.airMax = 0; r.flipMax = 0; r.spinMax = 0;
    if (air < 0.7) return;
    const flips = Math.floor(fl / 5.2), spins = Math.floor(sp / 5.2);
    let pts = Math.round(air * 120 / 10) * 10, label = 'BIG AIR';
    if (air > 2.6) label = 'HUGE AIR'; else if (air < 1.2) label = 'AIR';
    if (flips) { pts += flips * 600; label = `${flips > 1 ? flips + '× ' : ''}${r.flipMax > 0 ? 'BACKFLIP' : 'FRONTFLIP'}`; S.flipsDone += flips; }
    if (spins) { pts += spins * 300; label += ` + ${spins > 1 ? spins * 360 : '360'}`; }
    if (imp < 7) { pts += 100; label += ' · SMOOTH'; }
    S.combo = Math.min(8, S.comboT > 0 ? S.combo + 1 : 1); S.comboT = 3.2;
    const gain = pts * S.combo; S.score += gain; S.tricksTotal++;
    this.addTrick(`${label}  +${gain.toLocaleString()}${S.combo > 1 ? `  ×${S.combo}` : ''}`);
    this.sfx.trick(flips + spins);
  }
  trackDrift(r, dt) {
    const S = this.session, b = r.bike;
    const drifting = b.grounded && !b.crashed && b.slipAngle > 0.28 && b.speed > 7;
    if (drifting) { S.driftPts += b.slipAngle * b.speed * dt * 14 * (1 + Math.min(S.driftT, 6) * 0.15); S.driftT += dt; S.driftHold = 0.6; this.showDrift(Math.floor(S.driftPts)); }
    else if (S.driftPts > 0) {
      S.driftHold -= dt;
      if (S.driftHold <= 0) {
        if (S.driftPts > 120 && !b.crashed) { const pts = Math.round(S.driftPts / 10) * 10; S.combo = Math.min(8, S.comboT > 0 ? S.combo + 1 : 1); S.comboT = 3.2; const gain = pts * S.combo; S.score += gain; S.tricksTotal++; this.addTrick(`DRIFT  +${gain.toLocaleString()}${S.combo > 1 ? `  ×${S.combo}` : ''}`); this.sfx.trick(1); }
        S.driftPts = 0; S.driftT = 0; this.showDrift(0);
      }
    }
  }
  showDrift(p) { const e = $('combo'); if (!e) return; const S = this.session; e.textContent = p > 0 ? `DRIFT ${p.toLocaleString()}` : (S.combo > 1 ? `COMBO ×${S.combo}` : ''); }
  breakCombo(crashed) { const S = this.session; if (!S) return; S.combo = 1; S.comboT = 0; S.driftPts = 0; S.driftT = 0; if (crashed) { S.driftHold = 0; } const e = $('combo'); if (e) e.textContent = ''; }
  addTrick(text) {
    const box = $('tricks'), d = document.createElement('div'); d.className = 'trick oswald'; d.textContent = text; box.appendChild(d);
    setTimeout(() => d.remove(), 2700); while (box.children.length > 4) box.firstChild.remove();
  }

  // =============================================================== visuals / fx
  dustRGB(bike) {
    const S = this.session, t = S.W.theme, mud = bike ? bike.surf.mud : 0, c = _c1.setHex(t.dust), w = S.env.wet || 0;
    const m = _c2.setHex(t.mud);
    return [lerp(c.r, m.r, Math.max(mud, w * 0.5)) * 0.95, lerp(c.g, m.g, Math.max(mud, w * 0.5)) * 0.95, lerp(c.b, m.b, Math.max(mud, w * 0.5)) * 0.95];
  }
  camDist(p) { return this.camera.position.distanceTo(p); }

  updateVisuals(dt, frozen) {
    const S = this.session;
    for (const r of S.racers) {
      const b = r.bike, m = r.mesh;
      m.root.position.copy(b.pos); m.root.quaternion.copy(b.q);
      m.update(b, frozen && !r.isPlayer ? 0 : dt, this.time);
      // night lamps on bots: dim/bright head glow
      m.headlight.material.color.setScalar(0.6 + 0.4 * (S.env.night || 0));
    }
  }

  updateFx(dt, frozen) {
    const S = this.session, W = S.W, cam = this.camera.position;
    for (const r of S.racers) {
      const b = r.bike; if (frozen && !r.isPlayer) continue;
      const dCam = this.camDist(b.pos); if (dCam > 90) continue;
      const own = r.isPlayer ? 1 : 0, lod = dCam > 45 ? 0.4 : 1;
      b.forward(_v); b.up(_v2);
      // rear wheel contact point
      _v3.set(0, 0.1 - b.l[1] - b.spec.rR, -0.72).applyQuaternion(b.q).add(b.pos);
      const wp = _v3, sp = b.speed;
      if (b.grounded && sp > 3 && !b.crashed) {
        const mud = b.surf.mud, dirt = b.surf.kind !== SURF.GRASS || true;
        const wet = S.env.wet;
        let rate = (sp * 0.045 + Math.max(0, b.slipR) * 0.12 + (b.slipAngle > 0.25 ? 1.2 : 0)) * lod * (1 - wet * 0.6);
        if (b.surf.kind === SURF.GRASS) rate *= 0.35;
        const rgb = this.dustRGB(b);
        S.rainAcc += rate;
        let k = Math.floor(rate + Math.random());
        while (k-- > 0) S.dust.emit(wp.x + (Math.random() - 0.5) * 0.3, wp.y + 0.15, wp.z + (Math.random() - 0.5) * 0.3, -_v.x * sp * 0.12 + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 1.6, -_v.z * sp * 0.12 + (Math.random() - 0.5) * 1.2, 0.9 + Math.random() * 0.9, 0.35, 1.6 + Math.random(), rgb[0], rgb[1], rgb[2], 0.34, 0, 0.965, own);
        // mud / roost
        const roost = Math.max(mud * 1.2, Math.max(0, b.slipR) * 0.12, wet * 0.2) * lod;
        let m = Math.floor(roost * (0.8 + sp * 0.05) + Math.random());
        while (m-- > 0) { const rr = this.dustRGB({ surf: { mud: Math.max(mud, 0.7) } }); S.dust.emit(wp.x, wp.y + 0.2, wp.z, -_v.x * (sp * 0.35 + 3) + (Math.random() - 0.5) * 3, 2.5 + Math.random() * 4.5, -_v.z * (sp * 0.35 + 3) + (Math.random() - 0.5) * 3, 0.9 + Math.random() * 0.7, 0.34 + Math.random() * 0.2, 0.2, rr[0] * 0.8, rr[1] * 0.8, rr[2] * 0.8, 0.95, 11, 0.995, own); }
        // tyre tracks
        const key = r; const acc = (S.trailAcc.get(key) || 0) + sp * dt;
        if (acc > 0.65) {
          S.trailAcc.set(key, 0); W.normal(wp.x, wp.z, _n); const yaw = Math.atan2(_v.x, _v.z);
          const c = mud > 0.35 ? 0x1c120a : new THREE.Color(W.theme.dirt).multiplyScalar(0.6).getHex();
          S.trail.stamp(wp.x, W.height(wp.x, wp.z), wp.z, _n, yaw, c, mud > 0.35 ? 1.4 : 1);
        } else S.trailAcc.set(key, acc);
        // drift smoke
        if (b.slipAngle > 0.22 && sp > 6) { S.dust.emit(wp.x, wp.y + 0.2, wp.z, (Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 2, 1.4, 0.8, 3.4, 0.82, 0.8, 0.78, 0.3, 0, 0.97, own); }
      }
      // exhaust smoke (2-stroke)
      if (b.spec.smoke > 0 && !b.crashed && (this.frame + r.number) % 3 === 0) {
        const e = r.mesh.exhaustPos; _v3.copy(e).applyQuaternion(b.q).add(b.pos);
        S.dust.emit(_v3.x, _v3.y, _v3.z, -_v.x * 1.5, 0.3, -_v.z * 1.5, 0.9, 0.12, 0.7, 0.8, 0.84, 0.9, 0.1 * b.spec.smoke * (0.3 + b.thrS), 0, 0.96, own);
      }
      // skin effects
      if (r.skin.id === 'fire') {
        const e = r.mesh.exhaustPos; _v3.copy(e).applyQuaternion(b.q).add(b.pos);
        for (let k = 0; k < 2; k++) S.add.emit(_v3.x, _v3.y, _v3.z, (Math.random() - 0.5) * 0.7 - _v.x * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 0.7 - _v.z * 2, 0.5, 0.28, 0.02, 1, 0.45 + Math.random() * 0.3, 0.08, 0.8, -1.5, 0.96, own);
        if (b.grounded && sp > 4) S.add.emit(wp.x, wp.y + 0.1, wp.z, (Math.random() - 0.5), 0.8 + Math.random(), (Math.random() - 0.5), 0.55, 0.24, 0.03, 1, 0.35, 0.05, 0.7, -1, 0.96, own);
      } else if (r.skin.id === 'spikes' && b.grounded && sp > 9 && Math.random() < 0.5) {
        S.add.emit(wp.x, wp.y + 0.1, wp.z, -_v.x * 2 + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, -_v.z * 2 + (Math.random() - 0.5) * 3, 0.3, 0.1, 0.03, 1, 0.85, 0.4, 1, 9, 0.97, own);
      } else if (r.skin.id === 'xmas' && sp > 3 && (this.frame % 2 === 0)) {
        S.add.emit(wp.x + (Math.random() - 0.5) * 0.4, wp.y + 0.4 + Math.random() * 0.4, wp.z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5), 0.2, (Math.random() - 0.5), 1.2, 0.18, 0.02, 1, 1, 1, 0.9, 0.5, 0.97, own);
      } else if (r.skin.id === 'synth' && sp > 3 && (this.frame % 3 === 0)) {
        S.add.emit(wp.x, wp.y + 0.15, wp.z, 0, 0.1, 0, 0.8, 0.5, 0.1, 0.2, 0.9 , 1, 0.5, 0, 0.9, own);
      }
    }
    // Time-stop: floating motes while stopped
    if (frozen) { for (let k = 0; k < 2; k++) { const p = S.player.bike.pos; S.add.emit(p.x + (Math.random() - 0.5) * 26, p.y + Math.random() * 6, p.z + (Math.random() - 0.5) * 26, 0, 0.3, 0, 1.6, 0.18, 0.02, 0.8, 1, 0.3, 0.8, 0, 1, 1); } }
  }

  confetti(pos) {
    const S = this.session;
    for (let i = 0; i < 160; i++) { const c = [[1, 0.3, 0.3], [0.3, 0.8, 1], [1, 0.9, 0.3], [0.4, 1, 0.5], [1, 0.4, 0.9]][i % 5]; S.add.emit(pos.x + (Math.random() - 0.5) * 6, pos.y + 2, pos.z + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10, 6 + Math.random() * 8, (Math.random() - 0.5) * 10, 2.6, 0.22, 0.12, c[0], c[1], c[2], 1, 6, 0.99, 1); }
  }

  // =============================================================== camera
  setFirstPerson(on) {
    this.fp = on; const S = this.session; if (!S) return;
    S.player.mesh.setFirstPerson(on);
    const t = $('fpTag'); if (t) t.textContent = on ? 'FIRST PERSON · C' : '';
  }
  updateCamera(dt) {
    const S = this.session, W = S.W, cam = this.camera, b = S.player.bike;
    const sp = b.speed;
    const hs = Math.hypot(b.vel.x, b.vel.z);
    let fovT = 64 + clamp(sp / 42, 0, 1) * 18;
    if (this.ts.active) fovT += 6 + Math.max(0, 0.6 - this.ts.t) * 28;
    this.fovCur += (fovT - this.fovCur) * Math.min(1, dt * 5);
    if (this.fp) {
      b.forward(_v); b.up(_v2);
      _v3.set(0, 1.24, 0.1).applyQuaternion(b.q).add(b.pos);
      cam.position.copy(_v3);
      _v2.lerp(_up, 0.5).normalize(); cam.up.copy(_v2);
      cam.lookAt(_v3.x + _v.x * 10, _v3.y + _v.y * 10 - 0.2, _v3.z + _v.z * 10);
      cam.fov = this.fovCur + 8; cam.updateProjectionMatrix();
      if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.08; cam.position.y += (Math.random() - 0.5) * this.shake * 0.08; }
      return;
    }
    cam.up.set(0, 1, 0);
    b.forward(_v);
    const fyaw = Math.atan2(_v.x, _v.z), want = hs > 3 ? Math.atan2(b.vel.x, b.vel.z) : fyaw;
    this.camYaw += wrapPi(want - this.camYaw) * Math.min(1, dt * (hs > 3 ? 3.4 : 1.4));
    const dist = 5.4 + sp * 0.022 + (this.ts.active ? 0.8 : 0), hgt = 1.95 + (b.grounded ? 0 : 0.5);
    _v2.set(b.pos.x - Math.sin(this.camYaw) * dist, b.pos.y + hgt, b.pos.z - Math.cos(this.camYaw) * dist);
    this.camPos.lerp(_v2, 1 - Math.exp(-dt * 13));
    const gh = W.height(this.camPos.x, this.camPos.z); if (this.camPos.y < gh + 0.7) this.camPos.y = gh + 0.7;
    cam.position.copy(this.camPos);
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.35; cam.position.y += (Math.random() - 0.5) * this.shake * 0.35; cam.position.z += (Math.random() - 0.5) * this.shake * 0.35; }
    const sh = sp > 25 ? (sp - 25) * 0.0016 : 0; if (sh) { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; }
    cam.lookAt(b.pos.x + b.vel.x * 0.04, b.pos.y + 0.9, b.pos.z + b.vel.z * 0.04);
    cam.fov = this.fovCur; cam.updateProjectionMatrix();
  }

  // =============================================================== audio
  updateAudio(dt, frozen) {
    const S = this.session, sfx = this.sfx; if (!sfx.ready) return;
    const cam = this.camera, pl = S.player, b = pl.bike;
    // ensure engines exist (audio may start after the session)
    for (const r of S.racers) if (!r.eng) r.eng = sfx.createEngine(r.spec, r.isPlayer);
    for (const r of S.racers) {
      const bk = r.bike, e = r.eng; if (!e) continue;
      const rn = bk.rpm / bk.spec.redline;
      if (r.isPlayer) {
        const thr = this.state === 'finished' ? 0 : (bk.crashed ? 0 : Math.max(bk.thrS, 0));
        e.set(bk.rpm, thr, bk.rpm > bk.spec.redline * 0.985 && thr > 0.5, (bk.spec.engine === 'electric' ? 1.3 : 1.45 - 0.3 * clamp(rn, 0, 1)) * (this.fp ? 0.9 : 1));
      } else {
        _v.copy(bk.pos).sub(cam.position); const d = _v.length() + 0.01;
        const gain = frozen ? 0 : clamp(1 / (1 + Math.pow(d / 22, 1.7)), 0, 1) * 1.1;
        cam.getWorldDirection(_v2); _v3.crossVectors(_v2, _up).normalize(); const pan = clamp(_v.dot(_v3) / d, -1, 1) * 0.9;
        const vr = _v.dot(_v2.copy(bk.vel).sub(b.vel)) / d; const dop = clamp(343 / (343 + vr), 0.85, 1.18);
        e.set(bk.rpm * dop, bk.thrS, false, 0.85);
        e.spatial(gain, pan, clamp(20000 / (1 + d * 0.06), 1500, 20000));
      }
    }
    // ambient loops for the player
    const skid = b.grounded && (b.slipAngle > 0.2 || b.slipR < -6) && b.speed > 5 ? clamp(b.slipAngle * 3 + 0.3, 0, 1) : 0;
    sfx.updateLoops(dt, { speed: b.speed, grounded: b.grounded, mud: b.surf.mud || 0, skid: b.surf.mud > 0.5 ? skid * 0.3 : skid, rain: S.env.rainAmt, fire: pl.skin.id === 'fire' });
    if (pl.skin.id === 'xmas' && b.speed > 4) { pl.jingleT -= dt * (0.5 + b.speed * 0.03); if (pl.jingleT <= 0) { pl.jingleT = 0.5 + Math.random() * 0.8; sfx.jingle(); } }
    if (pl.skin.id === 'fire' && Math.random() < 0.15) sfx.crackle();
    // mud splashes
    if (b.grounded && b.surf.mud > 0.4 && b.speed > 6 && S.t - (S.splatT || 0) > 0.28) { S.splatT = S.t; sfx.splat(clamp(b.speed / 25, 0.2, 0.8)); }
  }

  // =============================================================== time stop (The World)
  tryTimeStop() {
    if (this.state !== 'racing' && this.state !== 'countdown') return;
    const ts = this.ts; if (ts.active || ts.cd > 0) { if (ts.cd > 0 && !ts.active) this.sfx.hover(); return; }
    ts.active = true; ts.t = 0;
    const S = this.session;
    this.sfx.timeStopStart(); this.sfx.speak('Za warudo!', 0.05, 0.75);
    S.shock.start(S.player.bike.pos);
    document.body.classList.add('frozen');
    const tx = $('tsText'); tx.innerHTML = 'ザ・ワールド！<small>ZA WARUDO</small>'; tx.classList.remove('on'); void tx.offsetWidth; tx.classList.add('on');
    const fl = $('tsFlash'); fl.style.transition = 'none'; fl.style.opacity = '1'; requestAnimationFrame(() => { fl.style.transition = 'opacity .35s ease-out'; fl.style.opacity = '0'; });
    const inv = $('tsInv'); inv.style.transition = 'none'; inv.style.opacity = '1'; inv.style.clipPath = 'circle(0px at 50% 50%)';
    requestAnimationFrame(() => { inv.style.transition = 'clip-path .7s cubic-bezier(.2,.7,.2,1)'; inv.style.clipPath = 'circle(95vmax at 50% 50%)'; });
    const cl = $('tsClock'); const hand = cl.querySelector('.hand'); hand.style.animation = 'none'; void hand.offsetWidth; hand.style.animation = ''; cl.classList.add('on');
    this.shake = Math.max(this.shake, 0.55);
    // JoJo-style menacing characters
    const go = $('tsGo'); if (!go.childElementCount) { for (let i = 0; i < 26; i++) { const s = document.createElement('span'); s.textContent = 'ゴ'; s.style.left = (Math.random() * 96) + '%'; s.style.top = (Math.random() * 90) + '%'; s.style.setProperty('--r', (Math.random() * 30 - 15) + 'deg'); s.style.fontSize = (30 + Math.random() * 44) + 'px'; s.style.animationDelay = (-Math.random() * 3) + 's'; go.appendChild(s); } }
    // clock ticks
    const tk = $('tsTicks'); if (!tk.childElementCount) { for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, r1 = i % 5 === 0 ? 76 : 82; const l = document.createElementNS('http://www.w3.org/2000/svg', 'line'); l.setAttribute('x1', 100 + Math.sin(a) * r1); l.setAttribute('y1', 100 - Math.cos(a) * r1); l.setAttribute('x2', 100 + Math.sin(a) * 88); l.setAttribute('y2', 100 - Math.cos(a) * 88); l.setAttribute('stroke-width', i % 5 === 0 ? 2.5 : 1); tk.appendChild(l); } }
  }
  updateTimeStop(dt) {
    const ts = this.ts;
    if (ts.active) {
      ts.t += dt;
      if (ts.t > 0.75) { const inv = $('tsInv'); if (inv.style.opacity !== '0') { inv.style.transition = 'opacity .5s'; inv.style.opacity = '0'; } }
      const left = Math.max(0, TS_DURATION - ts.t); $('tsCount').innerHTML = `TIME HAS STOPPED · ${left.toFixed(1)}`;
      if (ts.t >= TS_DURATION) this.endTimeStop();
    } else if (ts.cd > 0) ts.cd = Math.max(0, ts.cd - dt);
  }
  endTimeStop() {
    const ts = this.ts; ts.active = false; ts.cd = TS_COOLDOWN; document.body.classList.remove('frozen');
    this.sfx.timeStopEnd(); this.sfx.speak('Toki wa ugokidasu', 0.1, 0.8);
    $('tsClock').classList.remove('on');
    const inv = $('tsInv'); inv.style.transition = 'none'; inv.style.clipPath = 'circle(95vmax at 50% 50%)'; inv.style.opacity = '1';
    requestAnimationFrame(() => { inv.style.transition = 'clip-path .5s ease-in, opacity .45s .1s'; inv.style.clipPath = 'circle(0px at 50% 50%)'; inv.style.opacity = '0'; });
    const sh = $('tsShatter'); sh.classList.remove('on'); void sh.getBoundingClientRect(); sh.classList.add('on');
    const tx = $('tsText'); tx.innerHTML = '時は動き出す<small>TIME RESUMES</small>'; tx.classList.remove('on'); void tx.offsetWidth; tx.classList.add('on');
    this.shake = Math.max(this.shake, 0.4);
    const S = this.session; S.shock.start(S.player.bike.pos);
  }

  // =============================================================== HUD
  setupHud() {
    const S = this.session, mode = S.mode;
    $('hud').classList.remove('hidden'); $('menu').classList.add('hidden');
    $('score').classList.toggle('hidden', mode !== 'freestyle');
    $('pos').style.display = mode === 'race' ? '' : 'none';
    $('tl').classList.toggle('hidden', !(mode === 'race' || mode === 'trial'));
    $('bikeName').textContent = `${S.player.spec.name} · ${S.player.skin.name}`;
    $('wrong').classList.add('hidden'); $('tricks').innerHTML = ''; $('banner').classList.remove('on'); $('count').textContent = ''; $('air').classList.remove('on'); $('combo').textContent = '';
    $('posT').textContent = S.racers.length; $('scoreV').textContent = '0'; $('timerV').textContent = '';
    $('keysHint').style.opacity = 1; setTimeout(() => { const k = $('keysHint'); if (k) k.style.transition = 'opacity 2s', k.style.opacity = 0.35; }, 9000);
    $('tsArc').style.strokeDashoffset = 0;
  }
  setCount(t) { const c = $('count'); c.textContent = t; c.classList.remove('pop'); void c.offsetWidth; if (t) c.classList.add('pop'); }
  banner(t, sub = '', ms = 1400) {
    const b = $('banner'); b.innerHTML = `${t}${sub ? `<small>${sub}</small>` : ''}`; b.classList.add('on');
    clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), ms);
  }
  updateHud(dt) {
    const S = this.session, pl = S.player, b = pl.bike, mode = S.mode;
    $('spd').firstChild.nodeValue = String(Math.round(Math.abs(b.fwdSpeed) * 3.6));
    const sp = b.spec; $('gear').textContent = sp.engine === 'electric' ? 'EV' : (b.speed < 0.8 && b.rpm < sp.idle * 1.5 ? 'N' : String(b.gear + 1));
    $('rpmbar').firstChild.style.width = clamp(b.rpm / sp.redline * 100, 0, 100) + '%';
    // time stop icon
    const ts = this.ts, arc = $('tsArc'), lbl = $('tsLbl');
    if (ts.active) { arc.style.strokeDashoffset = 201 * (ts.t / TS_DURATION); arc.style.stroke = '#c6ff3a'; lbl.textContent = 'STOPPED'; }
    else if (ts.cd > 0) { arc.style.strokeDashoffset = 201 * (ts.cd / TS_COOLDOWN); arc.style.stroke = '#667'; lbl.textContent = ts.cd.toFixed(0) + 's'; }
    else { arc.style.strokeDashoffset = 0; arc.style.stroke = '#c6ff3a'; lbl.textContent = 'TIME STOP'; }
    $('wrong').classList.toggle('hidden', !(S.wrongT > 1));
    S.hudT -= dt;
    if (S.hudT <= 0) {
      S.hudT = 0.1;
      if (mode === 'race' || mode === 'trial') {
        const target = S.cfg.laps || 3;
        if (mode === 'race') { $('posN').textContent = pl.rank; const pt = $('pos').querySelector('small'); }
        else { $('pos').style.display = 'none'; }
        const lapShow = S.cfg.timeLimit ? `${Math.min(pl.lap + 1, 99)}` : `${Math.min(pl.lap + 1, target)}/${target}`;
        const cur = S.raceT - pl.lapStart;
        $('lapbox').innerHTML = `Lap <b>${lapShow}</b>${S.cfg.timeLimit ? ` · <b>${fmtTime(S.timeLeft)}</b>` : ''}`;
        const best = isFinite(pl.bestLap) ? pl.bestLap : (S.best ? S.best.best : Infinity);
        $('times').innerHTML = `${this.state === 'countdown' ? '' : fmtTime(cur)}<br>${pl.lapTimes.slice(-3).map((t, i, a) => `L${pl.lapTimes.length - a.length + i + 1} ${fmtTime(t)}`).join(' &nbsp; ')}${isFinite(best) ? `<br>BEST ${fmtTime(best)}` : ''}`;
      }
      if (mode === 'freestyle') { $('scoreV').textContent = S.score.toLocaleString(); $('timerV').textContent = fmtTime(S.timeLeft).slice(0, 4); if (S.comboT <= 0 && !S.driftPts) $('combo').textContent = ''; else if (!S.driftPts) $('combo').textContent = S.combo > 1 ? `COMBO ×${S.combo}` : ''; }
    }
    S.mapT -= dt; if (S.mapT <= 0) { S.mapT = 0.066; this.drawMinimap(); }
  }

  buildMinimap() {
    const S = this.session, W = S.W, cl = W.cl, c = document.createElement('canvas'); c.width = c.height = 340; const g = c.getContext('2d');
    const half = S.def.kind === 'park' ? S.def.arena + 12 : 250; let ext = 0;
    if (S.def.kind !== 'park') { for (let i = 0; i < cl.n; i++) ext = Math.max(ext, Math.abs(cl.x[i]), Math.abs(cl.z[i])); } else ext = half;
    const sc = 160 / (ext + 12); this.mm = { sc, c, ext };
    g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 340, 340); g.save(); g.translate(170, 170); g.scale(sc, sc);
    if (S.def.kind === 'park') {
      g.fillStyle = 'rgba(180,140,90,.25)'; g.fillRect(-S.def.arena, -S.def.arena, S.def.arena * 2, S.def.arena * 2); g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1 / sc * 2; g.strokeRect(-S.def.arena, -S.def.arena, S.def.arena * 2, S.def.arena * 2);
      g.beginPath(); g.arc(S.def.drift.x, S.def.drift.z, S.def.drift.r, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 12; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; if (i) g.lineTo(cl.x[k], cl.z[k]); else g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.fillStyle = '#ffc21a'; for (const j of W.jumps) { const p = W.at(j.s0 + j.up); g.fillRect(p.x - 4, p.z - 4, 8, 8); }
      for (const r of W.rampOrient) { g.fillRect(r.x + Math.sin(r.yaw) * r.up - 4, r.z + Math.cos(r.yaw) * r.up - 4, 8, 8); }
    } else {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 17; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; if (i) g.lineTo(cl.x[k], cl.z[k]); else g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.strokeStyle = 'rgba(255,200,120,.95)'; g.lineWidth = 10; g.beginPath(); for (let i = 0; i <= cl.n; i++) { const k = i % cl.n; if (i) g.lineTo(cl.x[k], cl.z[k]); else g.moveTo(cl.x[k], cl.z[k]); } g.stroke();
      g.fillStyle = '#4a2a10'; for (const m of W.def.mud) { for (let s = m.a * W.L; s < m.b * W.L; s += 6) { const p = W.at(s, m.side === 'left' ? 2 : m.side === 'right' ? -2 : 0); g.beginPath(); g.arc(p.x, p.z, 6, 0, 7); g.fill(); } }
      g.fillStyle = '#18d4ff'; for (const j of W.jumps) { const p = W.at(j.s0 + j.up); g.fillRect(p.x - 7, p.z - 7, 14, 14); }
      const sp = W.at(0); g.fillStyle = '#fff'; g.fillRect(sp.x - 9, sp.z - 3, 18, 6);
    }
    g.restore();
  }
  drawMinimap() {
    const S = this.session, c = $('map'), g = c.getContext('2d'), m = this.mm; if (!m) return;
    g.clearRect(0, 0, 340, 340); g.drawImage(m.c, 0, 0);
    const sc = m.sc; for (const r of S.racers) {
      const x = 170 + r.bike.pos.x * sc, y = 170 + r.bike.pos.z * sc;
      if (r.isPlayer) { r.bike.forward(_v); g.save(); g.translate(x, y); g.rotate(Math.atan2(_v.x, -_v.z)); g.fillStyle = '#ffc21a'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fill(); g.stroke(); g.restore(); }
      else { g.fillStyle = r.skin.base; g.strokeStyle = '#000'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.stroke(); }
    }
  }

  // =============================================================== pause / menu
  pause() {
    if (this.state === 'menu' || this.state === 'paused') return;
    this.prevState = this.state; this.state = 'paused'; if (this.sfx.ctx) this.sfx.ctx.suspend();
    this.buildPause(); $('pause').classList.remove('hidden');
  }
  resume() { if (this.state !== 'paused') return; $('pause').classList.add('hidden'); this.state = this.prevState; if (this.sfx.ctx) this.sfx.ctx.resume(); this.clock.getDelta(); this.input.clearEdges(); }
  buildPause() {
    const S = this.session, env = S.env, box = $('pauseBox'), W = [['clear', 'Clear'], ['cloudy', 'Overcast'], ['fog', 'Fog'], ['rain', 'Rain'], ['storm', 'Storm'], ['snow', 'Snow']];
    box.innerHTML = `<h2>Paused</h2>
      <h3>Weather</h3><div class="row" id="pzW">${W.map(([id, n]) => `<button class="pill ${env.weather.id === id ? 'on' : ''}" data-w="${id}">${n}</button>`).join('')}</div>
      <div class="lbl"><span>Time of day</span><b id="pzH">${this.fmtHour(env.hour)}</b></div><input class="range" id="pzHour" type="range" min="0" max="24" step="0.25" value="${env.hour}">
      <div class="lbl"><span>Volume</span><b></b></div><input class="range" id="pzVol" type="range" min="0" max="1" step="0.05" value="${this.sfx.vol}">
      <div class="row" style="margin-top:12px"><button class="pill ${this.fp ? '' : 'on'}" id="pzTP">3rd person</button><button class="pill ${this.fp ? 'on' : ''}" id="pzFP">1st person</button></div>
      <div class="btns"><button class="btn pri" id="pzResume">Resume</button><button class="btn" id="pzRestart">Restart</button><button class="btn red" id="pzMenu">Return to menu</button></div>`;
    $('pzW').onclick = (e) => { const id = e.target.dataset && e.target.dataset.w; if (!id) return; env.setWeather(id); S.cfg.weather = id; [...$('pzW').children].forEach((b) => b.classList.toggle('on', b.dataset.w === id)); this.sfx.click(); };
    $('pzHour').oninput = (e) => { const h = +e.target.value; env.setHour(h); S.cfg.hour = h; $('pzH').textContent = this.fmtHour(h); };
    $('pzVol').oninput = (e) => this.sfx.setVolume(+e.target.value);
    $('pzTP').onclick = () => { this.setFirstPerson(false); this.buildPause(); }; $('pzFP').onclick = () => { this.setFirstPerson(true); this.buildPause(); };
    $('pzResume').onclick = () => { this.sfx.click(); this.resume(); };
    $('pzRestart').onclick = () => { $('pause').classList.add('hidden'); if (this.sfx.ctx) this.sfx.ctx.resume(); this.start(S.cfg); };
    $('pzMenu').onclick = () => { $('pause').classList.add('hidden'); this.sfx.click(); this.toMenu(); };
  }
  fmtHour(h) { const hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60); const ap = hh >= 12 ? 'PM' : 'AM'; return `${((hh + 11) % 12) + 1}:${mm < 10 ? '0' : ''}${mm} ${ap}`; }
  toMenu() {
    if (this.sfx.ctx) this.sfx.ctx.resume();
    $('pause').classList.add('hidden'); $('results').classList.add('hidden'); $('hud').classList.add('hidden');
    $('tsClock').classList.remove('on'); $('tsInv').style.opacity = 0; $('tsText').classList.remove('on'); document.body.classList.remove('frozen');
    this.endSession(); this.state = 'menu'; $('menu').classList.remove('hidden');
    if (this.sfx.ready) { this.sfx.worldFilter.frequency.value = 20000; this.sfx.worldBus.gain.value = 1; for (const k of Object.values(this.sfx.loops)) k.g.gain.value = 0; }
    this.onMenuRequest && this.onMenuRequest();
  }
}
