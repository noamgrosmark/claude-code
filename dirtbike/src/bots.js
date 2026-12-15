import { clamp, rng } from './util.js';
import * as THREE from 'three';
import { G } from './physics.js';

export const BOT_NAMES = ['Rex Dustin', 'Ziggy', 'Mad Mel', 'Turbo Tom', 'Ivy Rut', 'Kaz', 'Boone', 'Nitro Nia', 'Gus', 'Skid Vicious'];
const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _near = { i: 0, s: 0, d: 0, lat: 0 }, _pt = {}, _pt2 = {};

// Estimated take-off speed so a bot clears each jump
export function jumpSpeedFor(j) {
  const slope = (j.e || 1.5) * j.h / j.up, th = Math.atan(slope);
  return Math.sqrt((G * (j.gap + 0.45 * j.land)) / Math.sin(2 * th)) * 1.12;
}

export class BotBrain {
  constructor(skill, seed) {
    this.skill = skill; this.rand = rng(seed); this.lane = 0; this.laneT = 0; this.laneTimer = 2 + this.rand() * 4;
    this.stuck = 0; this.hint = -1; this.s = 0; this.prevIn = null; this.avoid = 0;
  }
  control(dt, bike, W, others, ctx) {
    const inp = { thr: 0, brake: 0, steer: 0, hb: false, pitch: 0, roll: 0, jump: false, rev: false };
    if (bike.crashed) return inp;
    W.nearest(bike.pos.x, bike.pos.z, this.hint, _near);
    if (this.progS === undefined) { this.progS = _near.s; this.progT = 0; } this.hint = _near.i; this.s = _near.s; this._lat = _near.lat;
    const v = Math.max(0.1, bike.fwdSpeed), sk = this.skill * (ctx.rubber || 1);
    // lane choice
    this.laneTimer -= dt; if (this.laneTimer <= 0) { this.laneTimer = 3 + this.rand() * 5; this.laneT = (this.rand() * 2 - 1) * W.halfW * 0.3; }
    // avoid slower bikes ahead
    let avoidTarget = null;
    for (const o of others) {
      if (o.bike === bike) continue;
      const dx = o.bike.pos.x - bike.pos.x, dz = o.bike.pos.z - bike.pos.z, dist = Math.hypot(dx, dz);
      if (dist > 11 || dist < 0.1) continue;
      _f.set(0, 0, 1).applyQuaternion(bike.q); _l.set(1, 0, 0).applyQuaternion(bike.q);
      const ahead = dx * _f.x + dz * _f.z, side = dx * _l.x + dz * _l.z;
      if (ahead > 0 && Math.abs(side) < 2.2) avoidTarget = side > 0 ? -1 : 1;
    }
    if (avoidTarget) this.laneT = clamp(_near.lat + avoidTarget * 2.4, -W.halfW * 0.55, W.halfW * 0.55);
    this.lane += clamp(this.laneT - this.lane, -2.2 * dt, 2.2 * dt);
    // steering toward a look-ahead point on the (offset) centre line
    const ld = clamp(6 + v * 0.5, 7, 26);
    const inJ = W.inJump(this.s, 3);
    const kA = Math.abs(W.curvAt(this.s + ld));
    const lane = (inJ ? this.lane * 0.2 : this.lane) * (1 - clamp((kA - 0.004) / 0.008, 0, 1));
    W.at(this.s + ld, lane, _pt);
    const dx = _pt.x - bike.pos.x, dz = _pt.z - bike.pos.z;
    _f.set(0, 0, 1).applyQuaternion(bike.q); _l.set(1, 0, 0).applyQuaternion(bike.q);
    const ang = Math.atan2(dx * _l.x + dz * _l.z, dx * _f.x + dz * _f.z);
    // pure-pursuit: front-wheel angle needed to arc through the look-ahead point, expressed as a fraction of the available lock
    const dLook = Math.max(5, Math.hypot(dx, dz));
    const want = Math.atan2(2 * 1.44 * Math.sin(ang), dLook) * 1.5; // x1.5: the tyres run a little understeer
    this.steerS = (this.steerS || 0) + (clamp(want / Math.max(0.012, bike.maxSteerNow || 0.2), -1, 1) - (this.steerS || 0)) * Math.min(1, dt * 7);
    inp.steer = bike.grounded ? this.steerS : 0;
    if (bike.grounded && bike.slipAngle > 0.3) { // sliding: point the front wheel along the velocity
      const vl = bike.vel.dot(_l.set(1, 0, 0).applyQuaternion(bike.q)); inp.steer = clamp(vl > 0 ? 1 : -1, -1, 1) * 0.8;
    }
    // speed target: the fastest speed from which we can still brake down to each upcoming corner's limit
    const grip = clamp(bike.surf.mu / 1.15, 0.5, 1) * (1 - ctx.wet * 0.15);
    const aLat = 6.4 * sk * grip, aBrake = 6.2 * Math.min(1, grip + 0.1);
    let vT = bike.spec.vtop * 0.98 * sk, kmax = 0;
    for (let d = 0; d <= 130; d += 5) {
      const k = Math.abs(W.curvAt(this.s + d)); kmax = Math.max(kmax, k);
      const vc = Math.sqrt(aLat / Math.max(k, 1e-4));
      vT = Math.min(vT, Math.sqrt(vc * vc + 2 * aBrake * d));
    }
    this.kmax = kmax;
    // jump approach: hold the speed needed to clear the gap (and no more)
    for (const j of W.jumps) {
      let u = this.s - j.s0; if (u > W.L / 2) u -= W.L; if (u < -W.L / 2) u += W.L;
      if (u > -55 && u < j.up + 2) { const vj = jumpSpeedFor(j); vT = Math.max(Math.min(vT, vj + 2.5), vj - 0.5); if (v > vj + 3.5 && u > -30) { inp.brake = 0.5; } }
    }
    if (W.inWhoops(this.s, 12)) vT = Math.min(vT, 13.5 + 3 * sk);
    this.vT = vT;
    if (bike.grounded) {
      if (v < vT - 0.8) { inp.thr = clamp((vT - v) / 5 + 0.35, 0, 1); }
      else if (v > vT + 2.0 && !inp.brake) { inp.brake = clamp((v - vT) / 9, 0.1, 1); }
      else if (!inp.brake) inp.thr = 0.4;
      if (inp.brake) inp.thr = 0;
      // traction aware: ease off while cornering hard or when the rear is spinning
      inp.thr *= 1 - 0.55 * Math.abs(inp.steer) * clamp(v / 15, 0, 1);
      if (bike.slipR > 3.5) inp.thr *= 0.5;
    } else {
      inp.thr = 0.3;
      const fy = _f.y, pitchNow = Math.asin(clamp(fy, -1, 1)), vh = Math.hypot(bike.vel.x, bike.vel.z) + 0.01;
      const target = Math.atan2(bike.vel.y, vh) * 0.9, wp = bike.w.dot(_l.set(1, 0, 0).applyQuaternion(bike.q));
      inp.pitch = clamp(2.2 * (pitchNow - target) - 0.45 * wp, -1, 1);
    }
    // stuck detection: no real progress along the track for a while
    this.progT = (this.progT || 0) + dt;
    if (this.progT > 5) {
      let d = this.s - this.progS; if (d > W.L / 2) d -= W.L; if (d < -W.L / 2) d += W.L;
      this.stuck = ctx.running && d < 6 ? this.stuck + 1 : 0; this.progS = this.s; this.progT = 0;
    }
    this.needRespawn = this.stuck >= 1;
    return inp;
  }
}
