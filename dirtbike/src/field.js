import { clamp, lerp, smooth, makeNoise } from './util.js';
import { buildCenterline } from './centerline.js';
import { jumpHeight, lateralMask, jumpLength } from './ramps.js';

export const SURF = { DIRT: 0, GRASS: 1, MUD: 2, SAND: 3 };
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const THEMES = {
  desert: { dirt: 0xb8814b, dirt2: 0xcb9a64, ground: 0xd8b07a, ground2: 0xc59760, rock: 0xa65f38, mud: 0x4a321e, mu: 0.78, crr: 0.085, kind: SURF.SAND, dust: 0xd9b27c, fog: 0xe6cfa4 },
  forest: { dirt: 0x7b5636, dirt2: 0x8c6641, ground: 0x4d6c33, ground2: 0x3d5a2a, rock: 0x6b6358, mud: 0x35261a, mu: 0.85, crr: 0.07, kind: SURF.GRASS, dust: 0x8a6c4a, fog: 0xb7c5c0 },
  quarry: { dirt: 0x9a6f55, dirt2: 0xad8266, ground: 0x8a8279, ground2: 0x70685f, rock: 0x5c554e, mud: 0x4b3a2d, mu: 0.9, crr: 0.055, kind: SURF.DIRT, dust: 0xb59a86, fog: 0xd9c4b0 },
  badlands: { dirt: 0x8d877b, dirt2: 0xa19b8f, ground: 0x8e9068, ground2: 0x797b58, rock: 0xa39e92, mud: 0x45382a, mu: 0.85, crr: 0.07, kind: SURF.GRASS, dust: 0xbab3a3, fog: 0xd2d6d4 },
  park: { dirt: 0xb4885a, dirt2: 0xc59a6a, ground: 0x6f8f45, ground2: 0x5e7d3a, rock: 0x7a6e60, mud: 0x4a3623, mu: 0.85, crr: 0.07, kind: SURF.GRASS, dust: 0xcaa573, fog: 0xdcd1b6 },
};

const CELL = 2;
const BUCKET = 24;

export function buildField(def) {
  const half = def.half, N = Math.round((half * 2) / CELL) + 1;
  const theme = THEMES[def.theme];
  const noise = makeNoise(def.seed * 101 + 7), noise2 = makeNoise(def.seed * 313 + 3);
  const cl = buildCenterline(def.pts, 2);
  const halfW = def.halfW;
  const park = def.kind === 'park';

  // ---------- design elevation along the centreline ----------
  const hills = (x, z) => {
    if (!def.hillAmp) return 0;
    let h = def.hillAmp * (0.75 * noise.fbm(x / 170 + 11, z / 170 + 5, 3) + 0.25 * noise2.fbm(x / 55, z / 55, 2));
    return h;
  };
  const ring = (x, z) => { const m = Math.max(Math.abs(x), Math.abs(z)); return Math.pow(smooth(half - 120, half - 6, m), 1.4) * 55; };
  const elevDesign = (s) => { const u = s / cl.L; let e = 0; for (const [k, a, p] of def.elev) e += a * Math.sin(2 * Math.PI * k * u + p); return e; };
  const hc = new Float32Array(cl.n), hcs = new Float32Array(cl.n);
  for (let i = 0; i < cl.n; i++) hc[i] = hills(cl.x[i], cl.z[i]) * 0.9 + elevDesign(i * cl.ds);
  for (let i = 0; i < cl.n; i++) { let a = 0; for (let k = -12; k <= 12; k++) a += hc[(i + k + cl.n) % cl.n]; hcs[i] = a / 25; }
  // smoothed curvature for berms
  const kS = new Float32Array(cl.n);
  for (let i = 0; i < cl.n; i++) { let a = 0; for (let k = -6; k <= 6; k++) a += cl.curv[(i + k + cl.n) % cl.n]; kS[i] = a / 13; }

  // buckets
  const bw = Math.ceil((half * 2) / BUCKET) + 1, buckets = new Map();
  for (let i = 0; i < cl.n; i++) {
    const key = Math.floor((cl.x[i] + half) / BUCKET) * bw + Math.floor((cl.z[i] + half) / BUCKET);
    let b = buckets.get(key); if (!b) { b = []; buckets.set(key, b); } b.push(i);
  }
  const nearestRef = (x, z, out, maxD = 50) => {
    const bx = Math.floor((x + half) / BUCKET), bz = Math.floor((z + half) / BUCKET);
    let best = -1, bd = maxD * maxD;
    const R = Math.ceil(maxD / BUCKET);
    for (let ix = bx - R; ix <= bx + R; ix++) for (let iz = bz - R; iz <= bz + R; iz++) {
      const b = buckets.get(ix * bw + iz); if (!b) continue;
      for (const i of b) { const dx = x - cl.x[i], dz = z - cl.z[i], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = i; } }
    }
    if (best < 0) { out.i = -1; out.d = 99; return false; }
    refine(x, z, best, out); return true;
  };
  const refine = (x, z, i, out) => {
    // project on neighbouring segments for a fractional position
    let bestD = 1e9, bestS = 0, bestLat = 0, bi = i;
    for (const j of [(i + cl.n - 1) % cl.n, i]) {
      const j2 = (j + 1) % cl.n, ax = cl.x[j], az = cl.z[j], sx = cl.x[j2] - ax, sz = cl.z[j2] - az;
      const l2 = sx * sx + sz * sz || 1, t = clamp(((x - ax) * sx + (z - az) * sz) / l2, 0, 1);
      const px = ax + sx * t, pz = az + sz * t, dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d; bestS = (j + t) * cl.ds; bi = t > 0.5 ? j2 : j;
        const l = Math.hypot(sx, sz) || 1, tx = sx / l, tz = sz / l;
        bestLat = dx * tz - dz * tx; // left = (tz, -tx)
      }
    }
    out.i = bi; out.s = bestS % cl.L; out.d = bestD; out.lat = bestLat;
  };
  const nearest = (x, z, hint, out) => {
    if (hint >= 0) {
      let best = -1, bd = 1e12;
      for (let k = -30; k <= 60; k++) {
        const i = (hint + k + cl.n * 4) % cl.n, dx = x - cl.x[i], dz = z - cl.z[i], d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
      if (bd < 45 * 45) { refine(x, z, best, out); return out; }
    }
    let best = 0, bd = 1e12;
    for (let i = 0; i < cl.n; i++) { const dx = x - cl.x[i], dz = z - cl.z[i], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = i; } }
    refine(x, z, best, out); return out;
  };

  // ---------- height / mud / colour fields ----------
  const H = new Float32Array(N * N), M = new Float32Array(N * N), D = new Float32Array(N * N), LAT = new Float32Array(N * N);
  const COL = new Float32Array(N * N * 3);
  const tmp = { i: 0, s: 0, d: 0, lat: 0 };
  const cDirt = hex(theme.dirt), cDirt2 = hex(theme.dirt2), cGr = hex(theme.ground), cGr2 = hex(theme.ground2), cRock = hex(theme.rock), cMud = hex(theme.mud);
  const jumps = def.jumps.map((j) => ({ ...j, s0: j.f * cl.L, len: jumpLength(j) }));
  const rampOrient = (def.ramps || []).map((r) => ({ ...r, sy: Math.sin(r.yaw), cy: Math.cos(r.yaw), len: jumpLength(r) }));
  const whoops = (def.whoops || []).map((w) => ({ ...w, s0: w.a * cl.L, len: (w.b - w.a) * cl.L }));
  const muds = (def.mud || []).map((m) => ({ ...m, s0: m.a * cl.L, s1: m.b * cl.L }));
  const wrapU = (s, s0) => { let u = s - s0; if (u > cl.L / 2) u -= cl.L; if (u < -cl.L / 2) u += cl.L; return u; };

  for (let j = 0; j < N; j++) {
    const z = -half + j * CELL;
    for (let i = 0; i < N; i++) {
      const x = -half + i * CELL, idx = j * N + i;
      const found = nearestRef(x, z, tmp, 56);
      const d = found ? tmp.d : 99;
      D[idx] = d; LAT[idx] = found ? tmp.lat : 0;
      let h;
      const hn = park ? 0 : hills(x, z) + ring(x, z);
      let mud = 0;
      let jumpAdd = 0;
      if (park) {
        h = 0.07 * noise.fbm(x / 7, z / 7, 2);
        const m = Math.max(Math.abs(x), Math.abs(z));
        h += smooth(def.arena - 4, def.arena + 38, m) * 11 + Math.pow(smooth(def.arena + 38, half - 4, m), 1.2) * 34;
        for (const b of def.bowls) { const r = Math.hypot(x - b.x, z - b.z); if (r < b.r) h -= b.depth * Math.pow(1 - (r / b.r) ** 2, 1.5) * (r < b.r * 0.2 ? 1 : 1); }
        for (const w of def.whoopRects) {
          const dx = x - w.x, dz = z - w.z, u = dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw), v = dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw);
          if (u > 0 && u < w.len) h += w.amp * smooth(0, 8, u) * (1 - smooth(w.len - 8, w.len, u)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * u) / w.wave)) * lateralMask(v, w.w);
        }
        if (found) for (const jp of jumps) { const u = wrapU(tmp.s, jp.s0); if (u > -2 && u < jp.len + 2) h += jumpHeight(u, tmp.lat, jp, halfW); }
        for (const r of rampOrient) {
          const dx = x - r.x, dz = z - r.z, u = dx * r.sy + dz * r.cy, v = dx * r.cy - dz * r.sy;
          if (u > -3 && u < r.len + 3 && Math.abs(v) < r.w + 4) h += jumpHeight(u, v, r, r.w);
        }
      } else {
        const w = found ? 1 - smooth(halfW + 3, halfW + 28, d) : 0;
        if (found) {
          const ci = tmp.i, s = tmp.s;
          const hCorr = hcs[ci] + 0.07 * noise.fbm(x / 3.2, z / 3.2, 2) + 0.03 * noise2(x / 1.3, z / 1.3);
          let berm = 0;
          const k = kS[ci], ak = Math.abs(k);
          if (ak > 0.008) {
            const o = k > 0 ? -tmp.lat : tmp.lat;
            const amp = clamp(ak * 40, 0, 1.15) * smooth(0.008, 0.02, ak);
            berm = amp * smooth(0.3 * halfW, 0.92 * halfW, o) * (1 - smooth(halfW * 1.0, halfW + 3.5, o));
          }
          h = lerp(hn, hCorr + berm * w, w);
          for (const jp of jumps) { const u = wrapU(s, jp.s0); if (u > -2 && u < jp.len + 2) jumpAdd += jumpHeight(u, tmp.lat, jp, halfW); }
          for (const wp of whoops) {
            const u = wrapU(s, wp.s0);
            if (u > 0 && u < wp.len) jumpAdd += wp.amp * smooth(0, 8, u) * (1 - smooth(wp.len - 8, wp.len, u)) * (0.5 - 0.5 * Math.cos((2 * Math.PI * u) / wp.wave)) * lateralMask(tmp.lat, halfW);
          }
          h += jumpAdd;
          // mud
          if (d < halfW + 4) {
            for (const m of muds) {
              const u = wrapU(s, m.s0), len = m.s1 - m.s0;
              if (u > -6 && u < len + 6) {
                let f = smooth(-6, 4, u) * (1 - smooth(len - 4, len + 6, u));
                if (m.side === 'left') f *= smooth(-halfW * 0.25, halfW * 0.25, tmp.lat); else if (m.side === 'right') f *= smooth(halfW * 0.25, -halfW * 0.25, tmp.lat);
                f *= 0.8 + 0.2 * noise.fbm(x / 5, z / 5, 2) + 0.15;
                mud = Math.max(mud, clamp(f * m.amt * (1 - smooth(halfW, halfW + 4, d)), 0, 1));
              }
            }
            if (def.theme === 'forest' || def.theme === 'badlands') mud = Math.max(mud, smooth(0.5, 0.75, noise.fbm(x / 14 + 40, z / 14, 3)) * 0.8 * (1 - smooth(halfW, halfW + 3, d)));
          }
          if (def.theme === 'forest' && d >= halfW + 3) mud = Math.max(mud, smooth(0.45, 0.8, noise.fbm(x / 30, z / 30 + 20, 3)) * 0.55);
        } else h = hn;
      }
      H[idx] = h; M[idx] = mud;
    }
  }

  // ---------- colours (needs neighbour heights for slope) ----------
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const idx = j * N + i, x = -half + i * CELL, z = -half + j * CELL;
    const d = D[idx], mud = M[idx];
    const nx = H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)], nz = H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i];
    const slope = Math.min(1, Math.hypot(nx, nz) / (2 * CELL) * 1.4);
    const v = 0.5 + 0.5 * noise.fbm(x / 5, z / 5, 4), v2 = noise2.fbm(x / 30, z / 30, 3) * 0.5 + 0.5, v3 = 0.82 + 0.36 * (0.5 + 0.5 * noise2.fbm(x / 11 + 50, z / 11, 3));
    let c0, c1, c2;
    // ground
    let gr = lerp(0, 1, v2);
    const g0 = lerp(cGr[0], cGr2[0], gr), g1 = lerp(cGr[1], cGr2[1], gr), g2 = lerp(cGr[2], cGr2[2], gr);
    // track dirt
    const dirtMix = park ? 1 - smooth(def.arena + 18, def.arena + 42, Math.max(Math.abs(x), Math.abs(z))) : 1 - smooth(halfW - 0.5, halfW + 2.8, d);
    const t0 = lerp(cDirt[0], cDirt2[0], v), t1 = lerp(cDirt[1], cDirt2[1], v), t2 = lerp(cDirt[2], cDirt2[2], v);
    c0 = lerp(g0, t0, dirtMix) * v3; c1 = lerp(g1, t1, dirtMix) * v3; c2 = lerp(g2, t2, dirtMix) * v3;
    // racing groove darkening near centre line
    if (!park && d < halfW) { const gv = (1 - smooth(0, halfW, d)) * 0.08; c0 -= gv; c1 -= gv; c2 -= gv; }
    // rocky steep slopes
    const rk = smooth(0.35, 0.8, slope) * (1 - dirtMix * 0.9) * (park ? 0.35 : 1);
    c0 = lerp(c0, cRock[0] * (0.8 + 0.3 * v), rk); c1 = lerp(c1, cRock[1] * (0.8 + 0.3 * v), rk); c2 = lerp(c2, cRock[2] * (0.8 + 0.3 * v), rk);
    // park drift circle markings
    if (park) {
      const r = Math.hypot(x - def.drift.x, z - def.drift.z);
      const ringMark = Math.max(0, 1 - Math.abs(r - def.drift.r) / 0.9) + Math.max(0, 1 - Math.abs(r - def.drift.r * 0.55) / 0.7) * 0.8;
      c0 = lerp(c0, 0.95, ringMark * 0.8); c1 = lerp(c1, 0.92, ringMark * 0.8); c2 = lerp(c2, 0.85, ringMark * 0.8);
      const rd = Math.abs(d - halfW * 0.6);
      if (d < halfW * 1.1) { const lt = 0.06 * (1 - smooth(0, halfW * 1.1, d)); c0 += lt; c1 += lt; c2 += lt; }
    }
    // mud
    const mm = smooth(0.05, 0.6, mud);
    c0 = lerp(c0, cMud[0] * (0.85 + 0.3 * v), mm); c1 = lerp(c1, cMud[1] * (0.85 + 0.3 * v), mm); c2 = lerp(c2, cMud[2] * (0.85 + 0.3 * v), mm);
    COL[idx * 3] = c0; COL[idx * 3 + 1] = c1; COL[idx * 3 + 2] = c2;
  }

  // ---------- obstacle hash ----------
  const OB = 10, obw = Math.ceil((half * 2) / OB) + 1, obs = new Map();
  const addObstacle = (o) => {
    const key = Math.floor((o.x + half) / OB) * obw + Math.floor((o.z + half) / OB);
    let b = obs.get(key); if (!b) { b = []; obs.set(key, b); } b.push(o);
  };

  const W = {
    def, theme, half, N, cell: CELL, H, M, D, LAT, COL, cl, halfW, park, L: cl.L,
    obstacles: [], addObstacle, clearObstacles() { obs.clear(); },
    hn: hills, noise,
    height(x, z) {
      const fx = (x + half) / CELL, fz = (z + half) / CELL;
      let i = Math.floor(fx), j = Math.floor(fz);
      if (i < 0) i = 0; else if (i > N - 2) i = N - 2; if (j < 0) j = 0; else if (j > N - 2) j = N - 2;
      const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1), b = j * N + i;
      const h00 = H[b], h10 = H[b + 1], h01 = H[b + N], h11 = H[b + N + 1];
      return tx + tz <= 1 ? h00 + (h10 - h00) * tx + (h01 - h00) * tz : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
    },
    normal(x, z, out) {
      const e = 0.8;
      const dx = (W.height(x + e, z) - W.height(x - e, z)) / (2 * e), dz = (W.height(x, z + e) - W.height(x, z - e)) / (2 * e);
      const l = Math.hypot(dx, dz, 1);
      return out.set(-dx / l, 1 / l, -dz / l);
    },
    sampleGrid(arr, x, z) {
      const fx = clamp((x + half) / CELL, 0, N - 1.001), fz = clamp((z + half) / CELL, 0, N - 1.001);
      const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, b = j * N + i;
      return (arr[b] * (1 - tx) + arr[b + 1] * tx) * (1 - tz) + (arr[b + N] * (1 - tx) + arr[b + N + 1] * tx) * tz;
    },
    surface(x, z, out) {
      const mud = W.sampleGrid(M, x, z);
      let tw;
      if (park) { const m = Math.max(Math.abs(x), Math.abs(z)); tw = 1 - smooth(def.arena + 18, def.arena + 42, m); }
      else tw = 1 - smooth(halfW - 0.5, halfW + 2.8, W.sampleGrid(D, x, z));
      let mu = lerp(theme.mu, 1.15, tw), crr = lerp(theme.crr, 0.032, tw), kind = tw > 0.5 ? SURF.DIRT : theme.kind;
      mu = lerp(mu, 0.6, mud); crr = lerp(crr, 0.06, mud);
      if (mud > 0.35) kind = SURF.MUD;
      out.mu = mu; out.crr = crr; out.mud = mud; out.kind = kind;
      return out;
    },
    mudAt: (x, z) => W.sampleGrid(M, x, z),
    nearest,
    // obstacle collision: returns obstacle overlapping circle (x,z,r) or null
    hitObstacle(x, z, r) {
      const bx = Math.floor((x + half) / OB), bz = Math.floor((z + half) / OB);
      for (let ix = bx - 1; ix <= bx + 1; ix++) for (let iz = bz - 1; iz <= bz + 1; iz++) {
        const b = obs.get(ix * obw + iz); if (!b) continue;
        for (const o of b) { const dx = x - o.x, dz = z - o.z, rr = r + o.r; if (dx * dx + dz * dz < rr * rr) return o; }
      }
      return null;
    },
    // point on centreline at arclength s with lateral offset (left +)
    at(s, lat = 0, out = {}) {
      s = ((s % cl.L) + cl.L) % cl.L;
      const f = s / cl.ds, i = Math.floor(f) % cl.n, i2 = (i + 1) % cl.n, t = f - Math.floor(f);
      const cx = lerp(cl.x[i], cl.x[i2], t), cz = lerp(cl.z[i], cl.z[i2], t);
      let tx = lerp(cl.tx[i], cl.tx[i2], t), tz = lerp(cl.tz[i], cl.tz[i2], t); const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      out.x = cx + tz * lat; out.z = cz - tx * lat; out.tx = tx; out.tz = tz; out.yaw = Math.atan2(tx, tz); out.curv = lerp(cl.curv[i], cl.curv[i2], t);
      out.s = s; return out;
    },
    curvAt(s) { s = ((s % cl.L) + cl.L) % cl.L; return cl.curv[Math.floor(s / cl.ds) % cl.n]; },
    jumps, rampOrient, whoops,
    inWhoops(s, margin = 0) { for (const w of whoops) { const u = wrapU(s, w.s0); if (u > -margin && u < w.len + margin) return w; } return null; },
    inJump(s, margin = 0) { for (const j of jumps) { const u = wrapU(s, j.s0); if (u > -margin && u < j.len + margin) return j; } return null; },
    startSlot(k) {
      const row = Math.floor(k / 2), col = k % 2;
      const s = -(8 + row * 5.6 + col * 2.4), lat = col ? -2.3 : 2.3;
      const p = W.at(s, lat); p.y = W.height(p.x, p.z); return p;
    },
  };
  return W;
}
