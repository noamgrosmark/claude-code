import * as THREE from 'three';
import { clamp, smooth, wrapPi } from './util.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
export const G = 9.81;

// scratch
const _f = new V3(), _u = new V3(), _l = new V3(), _fg = new V3(), _lg = new V3();
const _A = new V3(), _C = new V3(), _n = new V3(), _n2 = new V3(), _r = new V3(), _vA = new V3();
const _F = new V3(), _tq = new V3(), _tmp = new V3(), _tmp2 = new V3(), _fw = new V3(), _lw = new V3();
const _qi = new Q(), _dq = new Q(), _surf = { mu: 1, crr: 0.03, mud: 0, kind: 0 };

export const SURF = { DIRT: 0, GRASS: 1, MUD: 2, SAND: 3 };

// Smooth sign: braking forces fade out near standstill
const sg = (v) => clamp(v / 0.6, -1, 1);

export class Bike {
  constructor(spec) {
    this.spec = spec;
    this.pos = new V3(); this.vel = new V3(); this.q = new Q(); this.w = new V3();
    this.mass = spec.mass;
    this.I = new V3(spec.mass * 0.42, spec.mass * 0.30, spec.mass * 0.22); // pitch(x), yaw(y), roll(z)
    this.anchorY = 0.10;
    this.zF = 0.72; this.zR = -0.72;
    this.lmax = [this.anchorY + 0.70 + spec.sag - spec.rF, this.anchorY + 0.70 + spec.sag - spec.rR];
    this.lmin = [this.lmax[0] - spec.travel, this.lmax[1] - spec.travel];
    this.lrest = [this.lmax[0] - spec.sag, this.lmax[1] - spec.sag];
    this.l = [this.lrest[0], this.lrest[1]];       // current wheel extension (anchor → wheel centre)
    this.contact = [false, false];
    this.N = [0, 0];
    this.groundN = new V3(0, 1, 0);
    this.bottomed = [false, false];
    // controls state
    this.steer = 0; this.steerAng = 0;
    this.gear = 0; this.rpm = spec.idle || 0; this.shiftT = 0; this.thrS = 0;
    this.wR = 0; this.slipR = 0; this.slipF = 0; this.wheelAngF = 0; this.wheelAngR = 0;
    this.vlongR = 0; this.vlongF = 0;
    this.surf = { mu: 1, crr: 0.03, mud: 0, kind: 0 };
    this.air = 0; this.grounded = true; this.jumpCd = 0;
    this.crashed = false; this.crashT = 0; this.lastImpact = 0; this.landImpact = 0;
    this.hasLanded = false; this.bottomEvt = 0;
    this.speed = 0; this.fwdSpeed = 0; this.slipAngle = 0; this.lean = 0; this.leanTgt = 0; this.leanVis = 0;
    this.wheelie = 0;
    // flip tracking
    this.flipAcc = 0; this.spinAcc = 0; this._pitchPrev = 0; this._yawPrev = 0; this._hx = 0; this._hz = 1;
    this.airTime = 0;
    this.noCtl = 0;
    this.hard = [
      { l: new V3(0, 0.88, 0.05), head: true },
      { l: new V3(0, 0.42, 0.66) },
      { l: new V3(0, 0.30, -0.98) },
      { l: new V3(0.5, 0.08, 0.0) },
      { l: new V3(-0.5, 0.08, 0.0) },
    ];
    this._buildGears();
  }

  _buildGears() {
    const s = this.spec, R = s.rR, wRed = s.redline * Math.PI / 30;
    this.ratios = [];
    if (s.engine === 'electric') { this.ratios.push(wRed * R / s.vtop); return; }
    for (let i = 0; i < s.gears; i++) {
      const v = s.v1 * Math.pow(s.vtop / s.v1, i / (s.gears - 1));
      this.ratios.push(wRed * R / v);
    }
  }

  reset(x, y, z, yaw, vForward = 0, pitch = 0) {
    this.pos.set(x, y, z);
    this.q.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    _f.set(0, 0, 1).applyQuaternion(this.q);
    this.vel.copy(_f).multiplyScalar(vForward);
    this.w.set(0, 0, 0);
    this.l[0] = this.lrest[0]; this.l[1] = this.lrest[1];
    this.steer = 0; this.steerAng = 0; this.shiftT = 0; this.wR = vForward / this.spec.rR;
    this.gear = 0; { const wRed = this.spec.redline * Math.PI / 30; while (this.gear < this.ratios.length - 1 && (vForward / this.spec.rR) * this.ratios[this.gear] > wRed * 0.9) this.gear++; }
    this.rpm = this.spec.idle || 0;
    this.crashed = false; this.crashT = 0; this.jumpCd = 0; this.air = 0; this.noCtl = 0;
    this.flipAcc = 0; this.spinAcc = 0; this.airTime = 0; this.grounded = true;
  }

  forward(out = new V3()) { return out.set(0, 0, 1).applyQuaternion(this.q); }
  up(out = new V3()) { return out.set(0, 1, 0).applyQuaternion(this.q); }

  // ---- engine ----
  _engineForce(rpm, thr) {
    const s = this.spec;
    if (s.engine === 'electric') {
      // constant torque to base speed, then constant power
      const wBase = s.peakRpm * Math.PI / 30, w = Math.max(rpm * Math.PI / 30, 1);
      const Tmax = s.powerW / wBase * 1.15;
      const T = Math.min(Tmax, s.powerW / w * 1.0);
      return T * thr;
    }
    const x = rpm / s.peakRpm;
    const shape = x * (1.5 - 0.5 * x * x) * (0.35 + 0.65 * smooth(0.1, 0.45, x));
    const P = s.powerW * Math.max(shape, 0.05);
    const w = Math.max(rpm, 1500) * Math.PI / 30;
    return (P / w) * thr; // engine torque
  }

  step(dt, inp, W, env) {
    const s = this.spec, m = this.mass, q = this.q;
    const wet = env ? env.wet : 0;
    this.jumpCd -= dt;
    if (this.crashed) { this.crashT += dt; inp = NO_INPUT; }
    if (this.noCtl > 0) { this.noCtl -= dt; inp = NO_INPUT; }

    _f.set(0, 0, 1).applyQuaternion(q);
    _u.set(0, 1, 0).applyQuaternion(q);
    _l.set(1, 0, 0).applyQuaternion(q);

    const force = _F.set(0, -m * G, 0);
    const torque = _tq.set(0, 0, 0);
    const addAt = (Fv, rv) => { force.add(Fv); torque.add(_tmp2.copy(rv).cross(Fv)); };

    // aero drag
    const speed = this.vel.length(); this.speed = speed;
    force.addScaledVector(this.vel, -0.5 * 1.2 * s.cdA * speed);

    // controls
    const thr = this.crashed ? 0 : clamp(inp.thr, 0, 1), brk = clamp(inp.brake, 0, 1);
    this.fwdSpeed = this.vel.dot(_f);
    const vs = Math.max(Math.abs(this.fwdSpeed), 1);
    // steering lock shrinks with speed so full lock stays near the grip limit instead of spinning the bike out
    const maxSteer = Math.min(0.48, Math.atan(1.44 * 2.0 * Math.max(this.surf.mu, 0.5) * G / (vs * vs)));
    this.maxSteerNow = maxSteer;
    const steerTarget = clamp(inp.steer, -1, 1);
    const sr = Math.abs(steerTarget) < 0.01 ? 7 : 5;
    this.steer += clamp(steerTarget - this.steer, -sr * dt, sr * dt);
    this.steerAng = this.steer * maxSteer;
    if (inp.hb && this.grounded) this.steerAng = clamp(this.steerAng + 0.9 * Math.atan2(this.vel.dot(_l), Math.max(Math.abs(this.fwdSpeed), 3)), -0.6, 0.6); // counter-steer assist while sliding

    // ---- wheels ----
    let contacts = 0; const gn = this.groundN.set(0, 0, 0);
    let drive = 0;
    // gearbox & engine rpm
    const vR = this.vlongR;
    const ratio = this.ratios[this.gear];
    const wRear = Math.max(0, Math.min(this.wR, Math.abs(vR) / s.rR + 8)); // rear wheel rad/s (can exceed ground speed when spinning)
    let rpmW = wRear * ratio * 30 / Math.PI;
    if (s.engine !== 'electric') {
      this.shiftT -= dt;
      if (this.shiftT <= 0) {
        const topG = this.ratios.length - 1;
        if (((thr > 0.2 && rpmW > s.redline * 0.93) || rpmW > s.redline * 1.0) && this.gear < topG) { this.gear++; this.shiftT = 0.14; this.shiftEvt = 1; }
        else if (this.gear > 0 && rpmW < s.redline * (brk > 0.3 ? 0.55 : 0.4) * (this.ratios[this.gear] / this.ratios[this.gear - 1])) { this.gear--; this.shiftT = 0.08; }
      }
      let target = Math.max(s.idle, rpmW);
      if (this.gear === 0 || rpmW < s.redline * 0.3) target = Math.max(target, s.idle + thr * s.redline * 0.55 * smooth(0, 1, 1 - rpmW / (s.redline * 0.55)));
      if (this.shiftT > 0) target = Math.max(s.idle, target * 0.72);
      target = Math.min(target, s.redline * 1.01);
      const k = target > this.rpm ? (thr > 0.1 ? 16 : 8) : 7;
      this.rpm += (target - this.rpm) * Math.min(1, k * dt);
    } else {
      this.rpm = rpmW;
    }
    this.thrS += (thr - this.thrS) * Math.min(1, 12 * dt);
    const limiter = s.engine !== 'electric' && this.rpm > s.redline * 0.985;
    const evTaper = s.engine === 'electric' ? 1 - smooth(0.95, 1.02, this.rpm / s.redline) : 1;
    if (thr > 0 && this.shiftT <= 0 && !limiter) {
      const Te = this._engineForce(this.rpm, thr) * evTaper;
      drive = Te * ratio / s.rR * 0.9;
    } else if (thr === 0 && s.engine !== 'electric') {
      drive = -this.rpm / s.redline * ratio / this.ratios[this.ratios.length - 1] * 55; // engine braking
    }

    for (let i = 0; i < 2; i++) {
      const Rw = i === 0 ? s.rF : s.rR, zi = i === 0 ? this.zF : this.zR;
      _A.set(0, this.anchorY, zi).applyQuaternion(q).add(this.pos);
      // two-pass ground intersection
      let g = W.height(_A.x, _A.z); W.normal(_A.x, _A.z, _n);
      let upn = Math.max(0.25, _u.dot(_n));
      let lw = ((_A.y - g) * _n.y - Rw) / upn;
      _C.copy(_A).addScaledVector(_u, -clamp(lw, 0, this.lmax[i]));
      W.surface(_C.x, _C.z, _surf);
      const sink = _surf.mud * 0.07;
      g = W.height(_C.x, _C.z) - sink; W.normal(_C.x, _C.z, _n2);
      upn = Math.max(0.25, _u.dot(_n2));
      lw = ((_A.x - _C.x) * _n2.x + (_A.y - g) * _n2.y + (_A.z - _C.z) * _n2.z - Rw) / upn;
      const wh = this.contact;
      if (lw < this.lmax[i]) {
        // ---- suspension ----
        const x = this.lmax[i] - lw;
        const k = i === 0 ? s.kF : s.kR;
        _r.copy(_A).sub(this.pos);
        _vA.copy(this.w).cross(_r).add(this.vel);
        let rate = -_vA.dot(_n2) / upn; // compression speed
        rate = clamp(rate, -9, 9);
        const xe = Math.min(x, s.travel);
        let Fs = k * xe + 38000 * Math.pow(xe, 3) * (k / 7000);
        let Fd = (rate > 0 ? s.cC : s.cR) * rate * (i === 0 ? 0.9 : 1);
        let over = 0;
        if (x > s.travel) { over = x - s.travel; Fs += 70000 * over; Fd += 2500 * Math.max(rate, 0); this.bottomed[i] = true; this.bottomEvt = Math.max(this.bottomEvt, Math.max(rate, 0)); }
        let Fn = Fs + Fd; if (Fn < 0) Fn = 0; if (Fn > 26000) Fn = 26000;
        this.l[i] = Math.max(lw, this.lmin[i] - 0.03);
        this.N[i] = Fn; this.contact[i] = true; contacts++;
        gn.add(_n2);
        _tmp.copy(_n2).multiplyScalar(Fn);
        addAt(_tmp, _r);

        // ---- tyre forces ----
        const surf = _surf;
        const wetMu = 1 - 0.18 * wet * (surf.kind === SURF.DIRT ? 1 : 0.6);
        const mu = surf.mu * wetMu;
        this.surf.mu = mu; this.surf.crr = surf.crr; this.surf.mud = surf.mud; this.surf.kind = surf.kind;
        // tangent frame
        _fg.copy(_f).addScaledVector(_n2, -_f.dot(_n2)).normalize();
        _lg.copy(_n2).cross(_fg);
        if (i === 0) {
          const c = Math.cos(this.steerAng), sn = Math.sin(this.steerAng);
          _fw.copy(_fg).multiplyScalar(c).addScaledVector(_lg, sn);
        } else _fw.copy(_fg);
        _lw.copy(_n2).cross(_fw);
        // contact velocity (use lateral lever at CG height → no roll torque)
        _r.set(0, 0, zi).applyQuaternion(q);
        _vA.copy(this.w).cross(_r).add(this.vel);
        const vlong = _vA.dot(_fw), vlat = _vA.dot(_lw);
        const Fmax = mu * Fn;
        let Fx = 0, latMul = 1;
        const crr = surf.crr * (1 + wet * 0.3);
        const mudDrag = surf.mud * (40 + 6 * Math.abs(vlong)); // viscous mud resistance
        if (i === 1) {
          this.vlongR = vlong;
          let cmd = drive;
          if (cmd > 0 && !inp.hb) cmd = Math.min(cmd, Fmax * Math.max(0.45, 1.05 - 0.75 * Math.abs(this.steer))); // traction control: keep lateral grip while turning
          if (brk > 0.05 && !inp.rev) cmd += -sg(vlong) * Math.min(brk * s.brake * 0.45, 0.82 * Fmax); // ABS-style: keeps some lateral grip
          if (inp.hb) { cmd = -sg(vlong) * Fmax * 0.7; latMul = 0.82; }
          if (inp.rev) cmd = -clamp(1400 * (1 - Math.abs(vlong) / 3.6), 0, 1400);
          cmd -= sg(vlong) * (crr * Fn + mudDrag);
          if (thr === 0 && brk < 0.05 && speed < 0.35 && !inp.hb) cmd = -vlong * m * 6;
          let slipping = false;
          if (Math.abs(cmd) > Fmax) { Fx = Math.sign(cmd) * Fmax * 0.9; slipping = Math.abs(drive) > Fmax; }
          else Fx = cmd;
          // wheel spin state
          if (slipping && drive > 0) this.wR += ((drive - Fx) * s.rR / 1.4) * dt;
          else if (inp.hb) this.wR *= Math.max(0, 1 - 10 * dt);
          else this.wR += (vlong / s.rR - this.wR) * Math.min(1, 22 * dt);
          this.wR = clamp(this.wR, -60, vlong / s.rR + 26);
          this.slipR = this.wR * s.rR - vlong;
          if (inp.hb) this.slipR = -Math.abs(vlong) * 0.8;
        } else {
          this.vlongF = vlong;
          let cmd = 0;
          if (brk > 0.05 && !inp.rev) cmd += -sg(vlong) * Math.min(brk * s.brake * 0.55, 0.82 * Fmax);
          cmd -= sg(vlong) * (crr * Fn + mudDrag * 0.7);
          if (Math.abs(cmd) > Fmax) Fx = Math.sign(cmd) * Fmax * 0.95; else Fx = cmd;
          this.slipF = brk > 0.3 && Math.abs(cmd) > 0.8 * Fmax ? vlong : 0;
        }
        const avail = Math.sqrt(Math.max(Fmax * Fmax - Fx * Fx, (0.22 * Fmax) ** 2)) * latMul * (i === 0 ? 0.92 : 1.12); // slight understeer bias: limit = front push, not a spin
        const Fy = -avail * Math.tanh(18 * vlat / (Math.abs(vlong) + 2.0));
        if (i === 1) this.latR = vlat;
        // apply: longitudinal at lever height, lateral at CG height
        _tmp.copy(_fw).multiplyScalar(Fx);
        _r.set(0, -0.5, zi).applyQuaternion(q);
        addAt(_tmp, _r);
        _tmp.copy(_lw).multiplyScalar(Fy);
        _r.set(0, 0, zi).applyQuaternion(q);
        addAt(_tmp, _r);
      } else {
        this.l[i] = this.lmax[i]; this.N[i] = 0; this.contact[i] = false; this.bottomed[i] = false;
        if (i === 1) { this.wR += (thr * 40 - this.wR) * Math.min(1, 2 * dt) * (thr > 0 ? 1 : 0.2); this.wR *= 1 - 0.4 * dt; this.slipR = 0; this.vlongR = this.vel.dot(_f); }
        else { this.vlongF = this.vel.dot(_f); this.slipF = 0; }
      }
    }

    this.grounded = contacts > 0;
    if (contacts) {
      gn.normalize();
      if (this.air > 0.25 && !this.hasLanded) { /* landing handled by game via air/landImpact */ }
    }
    const prevAir = this.air;
    if (contacts === 0) { this.air += dt; this.airTime = this.air; }
    else {
      if (prevAir > 0.3) this.landImpact = Math.max(0, -this.vel.dot(gn)) ;
      this.air = 0;
    }
    if (contacts) this.groundNsm = gn;

    // ---- rider / stabilisers ----
    const cf = contacts / 2;
    if (contacts > 0 && !this.crashed) {
      // physics body stays upright vs. the ground; the visible lean is cosmetic (see leanVis) so suspension geometry stays valid
      const yawRate = this.w.dot(gn);
      let tgt = -Math.atan((this.fwdSpeed * yawRate) / G);
      tgt = clamp(tgt, -0.85, 0.85);
      if (inp.hb) tgt *= 0.6;
      this.leanTgt = tgt;
      _tmp.copy(gn).addScaledVector(_f, -gn.dot(_f)).normalize();
      const th = Math.atan2(_tmp.clone().cross(_u).dot(_f), _tmp.dot(_u));
      const kR = 5200 * cf, cR = 520 * cf;
      const wr = this.w.dot(_f);
      torque.addScaledVector(_f, -kR * th - cR * wr);
      if (inp.hb) torque.addScaledVector(gn, -this.w.dot(gn) * 70 * cf); // keeps handbrake slides controllable
      // pitch assistance: rider shifts weight to settle bike toward the ground slope
      _tmp.copy(gn).addScaledVector(_l, -gn.dot(_l)).normalize();
      const pth = Math.atan2(_tmp.clone().cross(_u).dot(_l), _tmp.dot(_u)); // + = nose-down rel. ground
      const wp = this.w.dot(_l);
      this.wheelie = -pth;
      const assist = clamp((-pth) * 520 - wp * 70, -420, 420) * (cf === 1 ? 1 : 0.4);
      // only fight tilt when the rider isn't deliberately tilting in air
      torque.addScaledVector(_l, assist * -1 * -1);
    }
    // jump
    if (inp.jump && contacts > 0 && this.jumpCd <= 0 && !this.crashed) {
      this.vel.addScaledVector(gn, 3.4);
      this.w.addScaledVector(_l, -0.35);
      this.jumpCd = 0.5; this.jumpEvt = 1;
    }
    // air control
    if (contacts < 2 && !this.crashed) {
      const af = 1 - cf;
      torque.addScaledVector(_l, clamp(inp.pitch, -1, 1) * 300 * af);
      torque.addScaledVector(_f, -clamp(inp.roll, -1, 1) * 140 * af);          // whip / barrel
      torque.addScaledVector(_u, clamp(inp.roll, -1, 1) * 120 * af);
      // damping so it doesn't spin forever and settles when no input
      const damp = 18 * af * (Math.abs(inp.pitch) > 0.1 ? 0.25 : 1);
      torque.addScaledVector(this.w, -damp);
      if (contacts === 0 && Math.abs(inp.pitch) < 0.1 && this.air > 0.2 && Math.abs(this.flipAcc) < 1.2) {
        // gentle self-levelling toward velocity direction
        const vh = Math.hypot(this.vel.x, this.vel.z) + 0.01;
        const slope = Math.atan2(this.vel.y, vh);
        const pitchNow = Math.asin(clamp(_f.y, -1, 1));
        torque.addScaledVector(_l, clamp((pitchNow - slope) * 80, -80, 80)); // nose-down(+) if nose above velocity
      }
    }

    this.leanVis += ((contacts > 0 ? this.leanTgt : 0) - this.leanVis) * Math.min(1, 9 * dt);

    // ---- integrate ----
    this.vel.addScaledVector(force, dt / m);
    // angular: τ_local / I
    _qi.copy(q).invert();
    _tmp.copy(torque).applyQuaternion(_qi);
    _tmp.set(_tmp.x / this.I.x, _tmp.y / this.I.y, _tmp.z / this.I.z).applyQuaternion(q);
    this.w.addScaledVector(_tmp, dt);
    const wl = this.w.length(); if (wl > 11) this.w.multiplyScalar(11 / wl);
    this.pos.addScaledVector(this.vel, dt);
    if (wl > 1e-5) { _dq.setFromAxisAngle(_tmp.copy(this.w).multiplyScalar(1 / wl), wl * dt); q.premultiply(_dq).normalize(); }

    // ---- hard points (crash) ----
    for (const hp of this.hard) {
      _A.copy(hp.l).applyQuaternion(q).add(this.pos);
      const gh = W.height(_A.x, _A.z);
      const d = _A.y - gh;
      if (d < 0) {
        W.normal(_A.x, _A.z, _n);
        _r.copy(_A).sub(this.pos);
        _vA.copy(this.w).cross(_r).add(this.vel);
        const vn = _vA.dot(_n);
        if (vn < 0) {
          _qi.copy(q).invert();
          _tmp.copy(_r).cross(_n);
          _tmp.applyQuaternion(_qi); _tmp.set(_tmp.x / this.I.x, _tmp.y / this.I.y, _tmp.z / this.I.z).applyQuaternion(q);
          const term = _tmp.cross(_r).dot(_n);
          const jn = (-(1 + 0.22) * vn) / (1 / m + term);
          this.vel.addScaledVector(_n, jn / m);
          _tmp2.copy(_r).cross(_n).multiplyScalar(jn);
          _tmp2.applyQuaternion(_qi); _tmp2.set(_tmp2.x / this.I.x, _tmp2.y / this.I.y, _tmp2.z / this.I.z).applyQuaternion(q);
          this.w.add(_tmp2);
          // friction
          _tmp.copy(_vA).addScaledVector(_n, -vn);
          const vt = _tmp.length();
          if (vt > 1e-3) this.vel.addScaledVector(_tmp, -Math.min(0.6 * jn / m, vt * 0.7) / vt);
          this.lastImpact = Math.max(this.lastImpact, -vn);
          if (!this.crashed && (hp.head ? -vn > 1.2 : -vn > 7.5)) { this.crashed = true; this.crashT = 0; this.crashEvt = -vn; }
        }
        this.pos.addScaledVector(_n, -d * 0.6);
      }
    }
    // never sink under terrain
    const gp = W.height(this.pos.x, this.pos.z);
    if (this.pos.y < gp - 0.2) { this.pos.y = gp + 0.6; if (this.vel.y < 0) this.vel.y = 0; }

    // world bounds
    const hb = W.half - 6;
    if (this.pos.x > hb) { this.pos.x = hb; if (this.vel.x > 0) this.vel.x *= -0.3; }
    if (this.pos.x < -hb) { this.pos.x = -hb; if (this.vel.x < 0) this.vel.x *= -0.3; }
    if (this.pos.z > hb) { this.pos.z = hb; if (this.vel.z > 0) this.vel.z *= -0.3; }
    if (this.pos.z < -hb) { this.pos.z = -hb; if (this.vel.z < 0) this.vel.z *= -0.3; }

    // ---- derived: flips, slip, wheel angles ----
    const vh = Math.hypot(this.vel.x, this.vel.z);
    if (contacts > 0) {
      this.flipAcc = 0; this.spinAcc = 0;
      if (vh > 1) { _tmp.copy(this.vel).setY(0).normalize(); this._hx = _tmp.x; this._hz = _tmp.z; }
      this._pitchPrev = null;
      const lat = this.vel.dot(_l.set(1, 0, 0).applyQuaternion(q));
      this.slipAngle = vh > 3 ? Math.atan2(Math.abs(lat), Math.abs(this.vel.dot(_f.set(0, 0, 1).applyQuaternion(q)))) : 0;
    } else {
      _f.set(0, 0, 1).applyQuaternion(q);
      const fh = _f.x * this._hx + _f.z * this._hz;
      const pitch = Math.atan2(_f.y, fh);
      if (this._pitchPrev === null) { this._pitchPrev = pitch; this._yawPrev = Math.atan2(_f.x, _f.z); }
      this.flipAcc += wrapPi(pitch - this._pitchPrev); this._pitchPrev = pitch;
      const yaw = Math.atan2(_f.x, _f.z);
      this.spinAcc += wrapPi(yaw - this._yawPrev); this._yawPrev = yaw;
    }
    this.wheelAngF += (this.contact[0] ? this.vlongF / s.rF : this.vlongF / s.rF * 0.5) * dt;
    this.wheelAngR += this.wR * dt;
  }
}

export const NO_INPUT = { thr: 0, brake: 0, steer: 0, hb: false, pitch: 0, roll: 0, jump: false, rev: false };
