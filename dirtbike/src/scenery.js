import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import texDirt from './tex/dirt.jpg';
import texMud from './tex/mud.jpg';
import texSand from './tex/sand.jpg';
import texGrass from './tex/grass.jpg';
import texGravel from './tex/gravel.jpg';
import { rng, makeNoise, smooth, clamp } from './util.js';

function colorize(geo, hex, jitter = 0, seed = 1) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, arr = new Float32Array(n * 3), r = rng(seed);
  for (let i = 0; i < n; i++) { const j = 1 + (r() - 0.5) * jitter; arr[i * 3] = c.r * j; arr[i * 3 + 1] = c.g * j; arr[i * 3 + 2] = c.b * j; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return geo;
}
const strip = (g) => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); return g; };

export function detailTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const r = rng(4);
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) { const v = 150 + r() * 105; g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.4})`; g.beginPath(); g.arc(r() * 256, r() * 256, 0.6 + r() * 2.4, 0, 7); g.fill(); }
  for (let i = 0; i < 180; i++) { g.fillStyle = `rgba(80,80,80,${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * 256, r() * 256, 1 + r() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildTerrain(W) {
  const { N, cell, half, H, COL } = W;
  const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i; pos[k * 3] = -half + i * cell; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = -half + j * cell;
    uv[k * 2] = (i * cell) / 9; uv[k * 2 + 1] = (j * cell) / 9;
  }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6); let p = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(COL, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
  const off = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) off[k] = smooth(W.halfW, W.halfW + 5, W.D[k]) * (W.park ? 1 : 1);
  g.setAttribute('aOff', new THREE.BufferAttribute(off, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 0.96, metalness: 0 });
  const lat = new Float32Array(N * N); for (let k = 0; k < N * N; k++) lat[k] = W.park ? 99 : W.LAT[k];
  g.setAttribute('aLat', new THREE.BufferAttribute(lat, 1));
  const mudA = new Float32Array(N * N); for (let k = 0; k < N * N; k++) mudA[k] = W.M[k];
  g.setAttribute('aMud', new THREE.BufferAttribute(mudA, 1));
  const ld = (u) => { const t = new THREE.TextureLoader().load(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const groundSrc = { desert: texSand, forest: texGrass, quarry: texGravel, badlands: texGrass, park: texGrass }[W.def.theme] || texGrass;
  const T = { tDirt: { value: ld(texDirt) }, tMud: { value: ld(texMud) }, tGround: { value: ld(groundSrc) } };
  const uniforms = { uSnow: { value: 0 }, uWet: { value: 0 } };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = uniforms.uSnow; sh.uniforms.uWet = uniforms.uWet; Object.assign(sh.uniforms, T);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOff; attribute float aLat; attribute float aMud; varying float vOff; varying float vLat; varying float vMud;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOff = aOff; vLat = aLat; vMud = aMud;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOff; varying float vLat; varying float vMud; uniform float uSnow; uniform float uWet; uniform sampler2D tDirt; uniform sampler2D tMud; uniform sampler2D tGround;\nvec3 smp(sampler2D t, vec2 u){ return mix(texture2D(t, u).rgb, texture2D(t, u * 0.173 + vec2(0.31, 0.17)).rgb, 0.45); }')
      .replace('#include <map_fragment>', `vec2 tuv = vMapUv * 2.2; vec3 sg = smp(tGround, tuv); vec3 sd = smp(tDirt, tuv); vec3 sm = smp(tMud, tuv);
        vec3 tcol = mix(sg, sd, 1.0 - vOff); tcol = mix(tcol, sm, smoothstep(0.08, 0.55, vMud)); diffuseColor.rgb *= tcol * 1.9;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float onTrack = 1.0 - vOff; float al = abs(vLat);
        float rut = exp(-pow((al - 1.15) / 0.3, 2.0)) + exp(-pow((al - 2.9) / 0.35, 2.0)) * 0.6;
        float cen = exp(-pow(al / 0.7, 2.0));
        diffuseColor.rgb *= 1.0 - 0.3 * rut * onTrack * step(al, 6.0);
        diffuseColor.rgb *= 1.0 + 0.06 * cen * onTrack;
        diffuseColor.rgb *= 1.0 - uWet * 0.3; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86,0.9,0.98), uSnow * mix(0.3, 0.92, vOff));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.6, uWet * 0.8);');
  };
  const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, mat };
}

// --- scenery geometries ---
function pineGeo() {
  const parts = [];
  parts.push(colorize(strip(new THREE.CylinderGeometry(0.22, 0.4, 2.4, 6)).translate(0, 1.2, 0), 0x4b3320, 0.1, 2));
  const sizes = [[2.5, 3.0, 2.2], [2.0, 2.8, 4.1], [1.5, 2.6, 5.9], [0.95, 2.3, 7.5]];
  sizes.forEach(([r, h, y], i) => parts.push(colorize(strip(new THREE.ConeGeometry(r, h, 7)).translate(0, y, 0), i % 2 ? 0x2f5a2e : 0x264f29, 0.12, 3 + i)));
  return mergeGeometries(parts);
}
function broadleafGeo() {
  const parts = [colorize(strip(new THREE.CylinderGeometry(0.2, 0.34, 3.2, 6)).translate(0, 1.6, 0), 0x5a4330, 0.1, 4)];
  const blobs = [[0, 4.6, 0, 2.3], [1.4, 3.8, 0.4, 1.6], [-1.3, 4.0, -0.5, 1.7], [0.3, 5.7, 0.6, 1.5], [0.2, 3.7, -1.5, 1.5]];
  blobs.forEach(([x, y, z, r], i) => parts.push(colorize(strip(new THREE.IcosahedronGeometry(r, 1)).translate(x, y, z), [0x4f8a3a, 0x5a9a42, 0x437a32, 0x68a84a, 0x4a8236][i % 5], 0.16, 7 + i)));
  return mergeGeometries(parts);
}
function cactusGeo() {
  const parts = [];
  const c = 0x4f8a43;
  parts.push(colorize(strip(new THREE.CapsuleGeometry(0.38, 3.2, 3, 8)).translate(0, 2.0, 0), c, 0.1, 1));
  parts.push(colorize(strip(new THREE.CapsuleGeometry(0.24, 1.1, 3, 8)).rotateZ(Math.PI / 2).translate(0.75, 2.2, 0), c, 0.1, 2));
  parts.push(colorize(strip(new THREE.CapsuleGeometry(0.22, 1.2, 3, 8)).translate(1.3, 2.9, 0), c, 0.1, 3));
  parts.push(colorize(strip(new THREE.CapsuleGeometry(0.22, 0.9, 3, 8)).rotateZ(Math.PI / 2).translate(-0.6, 1.5, 0), c, 0.1, 4));
  parts.push(colorize(strip(new THREE.CapsuleGeometry(0.2, 1.0, 3, 8)).translate(-1.05, 2.1, 0), c, 0.1, 5));
  return mergeGeometries(parts);
}
function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 2); const n = makeNoise(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const d = 1 + 0.28 * n(x * 1.7 + 3, z * 1.7 + y) + 0.12 * n(x * 4, y * 4 + z); p.setXYZ(i, x * d, y * d * 0.8, z * d); }
  g.computeVertexNormals(); return g;
}
function boxColored(w, h, d, hex) { return colorize(strip(new THREE.BoxGeometry(w, h, d)), hex, 0.06); }
function barrelGeo(hex) { return colorize(strip(new THREE.CylinderGeometry(0.45, 0.45, 1.0, 10)).translate(0, 0.5, 0), hex, 0.05); }
function coneGeo() { return mergeGeometries([colorize(strip(new THREE.ConeGeometry(0.28, 0.7, 10)).translate(0, 0.45, 0), 0xff6a00), colorize(strip(new THREE.BoxGeometry(0.7, 0.05, 0.7)).translate(0, 0.03, 0), 0x222222), colorize(strip(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 10)).translate(0, 0.45, 0), 0xffffff)]); }
function butteGeo(seed) {
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 8, 1); const p = g.attributes.position, col = new Float32Array(p.count * 3), r = rng(seed);
  const cs = [0xb5603a, 0xc8764a, 0x9c4f30, 0xd9a073, 0xa85a38, 0xc07a52, 0x8a4529, 0xcf8a5e];
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5, c = new THREE.Color(cs[Math.min(7, Math.floor(y * 8))]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function bale() { return colorize(strip(new THREE.BoxGeometry(1.5, 0.9, 0.9)).translate(0, 0.45, 0), 0xd5b565, 0.12, 9); }
function tireStack() {
  const parts = []; for (let i = 0; i < 4; i++) parts.push(colorize(strip(new THREE.TorusGeometry(0.45, 0.17, 6, 12)).rotateX(Math.PI / 2).translate(0, 0.18 + i * 0.32, 0), i % 2 ? 0x1c1c1e : 0xe8e8e8, 0.05));
  return mergeGeometries(parts);
}

export function buildScenery(W, quality = 1) {
  const group = new THREE.Group();
  const { half, def } = W;
  const r = rng(def.seed * 17 + 5);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(W.theme.rock), roughness: 1, flatShading: true });
  const shadowClose = quality >= 1;
  const makeInst = (geo, material, items, shadow = true) => {
    if (!items.length) return null;
    const m = new THREE.InstancedMesh(geo, material, items.length); const o = new THREE.Object3D(), col = new THREE.Color();
    items.forEach((it, i) => { o.position.set(it.x, it.y, it.z); o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0); o.scale.set(it.sx ?? it.s, it.sy ?? it.s, it.sz ?? it.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (it.c !== undefined) { col.setHex(it.c); m.setColorAt(i, col); } });
    m.instanceMatrix.needsUpdate = true; m.castShadow = shadow && shadowClose; m.receiveShadow = false; m.frustumCulled = false; group.add(m); return m;
  };
  const farFromTrack = (x, z, minD) => { const d = W.sampleGrid(W.D, x, z); return d > minD; };
  const place = (count, minD, maxD, filter) => {
    const out = []; let tries = 0;
    while (out.length < count && tries++ < count * 40) {
      const x = (r() * 2 - 1) * (half - 20), z = (r() * 2 - 1) * (half - 20);
      const d = W.sampleGrid(W.D, x, z);
      if (d < minD || d > maxD) continue;
      if (filter && !filter(x, z)) continue;
      out.push({ x, z, y: W.height(x, z) });
    }
    return out;
  };
  const postM0 = new THREE.MeshStandardMaterial({ color: 0xdddddd });
  const solids = (items, rad) => items.forEach((it) => W.addObstacle({ x: it.x, z: it.z, r: rad(it), kind: 'solid' }));

  if (def.theme === 'forest') {
    const n = Math.floor(900 * quality);
    const trees = place(n, W.halfW + 5, 999, (x, z) => W.sampleGrid(W.M, x, z) < 0.5 && Math.max(Math.abs(x), Math.abs(z)) < half - 30).map((p) => ({ ...p, s: 0.8 + r() * 0.9, ry: r() * 6, c: [0xffffff, 0xe0f0d0, 0xcfe6c0, 0xf0ffe8][Math.floor(r() * 4)] }));
    const split = trees.filter((_, i) => i % 3), broad = trees.filter((_, i) => !(i % 3)).map((t) => ({ ...t, s: t.s * 1.1 }));
    makeInst(pineGeo(), mat, split); solids(split, (t) => 0.55 * t.s); makeInst(broadleafGeo(), mat, broad); solids(broad, (t) => 0.5 * t.s);
    const rocks = place(120, W.halfW + 5, 80).map((p) => ({ ...p, s: 0.7 + r() * 1.4, ry: r() * 6 })); makeInst(rockGeo(5), rockMat, rocks); solids(rocks, (t) => 0.9 * t.s);
    // fallen logs
    const logs = place(40, W.halfW + 4, 60).map((p) => ({ ...p, y: p.y + 0.25, sx: 0.35, sy: 3 + r() * 3, sz: 0.35, rz: Math.PI / 2, ry: r() * 6, c: 0xffffff }));
    const lg = colorize(strip(new THREE.CylinderGeometry(1, 1, 1, 7)), 0x5a3e26, 0.1);
    makeInst(lg, mat, logs);
    logs.forEach((l) => W.addObstacle({ x: l.x, z: l.z, r: 0.9, kind: 'solid' }));
  } else if (def.theme === 'desert') {
    const cacti = place(260, W.halfW + 5, 999, (x, z) => Math.max(Math.abs(x), Math.abs(z)) < half - 30).map((p) => ({ ...p, s: 0.8 + r() * 0.8, ry: r() * 6, c: 0xffffff }));
    makeInst(cactusGeo(), mat, cacti); solids(cacti, (t) => 0.6 * t.s);
    const rocks = place(260, W.halfW + 4, 120).map((p) => ({ ...p, s: 0.8 + r() * 2.4, ry: r() * 6 })); makeInst(rockGeo(9), rockMat, rocks); solids(rocks, (t) => 0.9 * t.s);
    const bushes = place(500, W.halfW + 3, 999).map((p) => ({ ...p, sx: 0.7 + r() * 0.6, sy: 0.4 + r() * 0.3, sz: 0.7 + r() * 0.6, c: [0x8a7a3e, 0x6f7a3a, 0x9a8a50][Math.floor(r() * 3)] }));
    makeInst(colorize(strip(new THREE.IcosahedronGeometry(1, 1)), 0xffffff, 0.2), mat, bushes, false);
    // far buttes
    const buttes = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2 + r() * 0.3, rr = half - 26 + r() * 10; const w = 35 + r() * 60, h = 28 + r() * 50; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; buttes.push({ x, z, y: W.height(x, z) + h / 2 - 6, sx: w, sy: h, sz: w * (0.6 + r() * 0.5), ry: r() * 3 }); }
    makeInst(butteGeo(2), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), buttes, false);
  } else if (def.theme === 'badlands') {
    const rocks = place(380, W.halfW + 4, 140).map((p) => ({ ...p, s: 0.8 + r() * 3.0, ry: r() * 6 })); makeInst(rockGeo(21), rockMat, rocks); solids(rocks, (t) => 0.95 * t.s);
    const scrub = place(700, W.halfW + 3, 999).map((p) => ({ ...p, sx: 0.6 + r() * 0.6, sy: 0.4 + r() * 0.3, sz: 0.6 + r() * 0.6, c: [0x6f7a3a, 0x8a8a4a, 0x5f6a32][Math.floor(r() * 3)] }));
    makeInst(colorize(strip(new THREE.IcosahedronGeometry(1, 1)), 0xffffff, 0.2), mat, scrub, false);
    const logs = place(30, W.halfW + 3.5, 14).map((p) => ({ ...p, y: p.y + 0.3, sx: 0.4, sy: 3 + r() * 3, sz: 0.4, rz: Math.PI / 2, ry: r() * 6, c: 0xffffff }));
    makeInst(colorize(strip(new THREE.CylinderGeometry(1, 1, 1, 7)), 0x6b5a46, 0.1), mat, logs); logs.forEach((l) => W.addObstacle({ x: l.x, z: l.z, r: 0.9, kind: 'solid' }));
    const buttes = []; for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 + r() * 0.3, rr = half - 28 + r() * 10, w = 40 + r() * 60, h = 22 + r() * 40, x = Math.cos(a) * rr, z = Math.sin(a) * rr; buttes.push({ x, z, y: W.height(x, z) + h / 2 - 6, sx: w, sy: h, sz: w * (0.6 + r() * 0.5), ry: r() * 3 }); }
    makeInst(butteGeo(7), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, color: 0xc8c4bc }), buttes, false);
    // spectators clustered at the jumps, tyre walls at the corners, sponsor banners
    const crowd = []; const cols = [0xd23a1c, 0x2a63b8, 0xe0b020, 0x3a9a4a, 0xf0f0f0, 0x222222, 0xc040a0];
    for (const j of W.jumps) for (let k = 0; k < 14; k++) { const side = k % 2 ? 1 : -1, s = j.s0 + j.up + (r() * (j.gap + j.land)), p = W.at(s, side * (W.halfW + 4 + r() * 4)); crowd.push({ x: p.x, z: p.z, y: W.height(p.x, p.z), s: 0.9 + r() * 0.2, ry: Math.atan2(-side * p.tz, side * p.tx) + (r() - 0.5), c: cols[Math.floor(r() * cols.length)] }); }
    for (let k = 0; k < 90; k++) { const side = r() < 0.5 ? 1 : -1, p = W.at(r() * W.L, side * (W.halfW + 4.5 + r() * 5)); crowd.push({ x: p.x, z: p.z, y: W.height(p.x, p.z), s: 0.9 + r() * 0.2, ry: r() * 6, c: cols[Math.floor(r() * cols.length)] }); }
    const person = mergeGeometries([colorize(strip(new THREE.CapsuleGeometry(0.22, 0.7, 3, 8)).translate(0, 1.0, 0), 0xffffff), colorize(strip(new THREE.SphereGeometry(0.15, 8, 6)).translate(0, 1.7, 0), 0xe0b090)]);
    makeInst(person, mat, crowd, false);
    const bannerTex = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#ff6a1a'; g.fillRect(0, 0, 512, 14); g.fillRect(0, 114, 512, 14); g.fillStyle = '#fff'; g.font = 'bold 70px Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HARD ENDURO', 256, 66); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const bm = new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.8 });
    for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, p = W.at((k + 0.5) / 16 * W.L, side * (W.halfW + 3.4)); const b = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), bm); b.position.set(p.x, W.height(p.x, p.z) + 1.5, p.z); b.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2 * 0; for (const dx of [-2.4, 2.4]) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), postM0); pl.position.set(dx, -0.4, 0); b.add(pl); } group.add(b); }
    // hazard tape along both edges
    const tc = document.createElement('canvas'); tc.width = 64; tc.height = 16; const tg = tc.getContext('2d'); tg.fillStyle = '#ffc21a'; tg.fillRect(0, 0, 64, 16); tg.fillStyle = '#111'; for (let i = -1; i < 5; i++) { tg.beginPath(); tg.moveTo(i * 16, 0); tg.lineTo(i * 16 + 8, 0); tg.lineTo(i * 16 + 16, 16); tg.lineTo(i * 16 + 8, 16); tg.fill(); }
    const tex2 = new THREE.CanvasTexture(tc); tex2.wrapS = THREE.RepeatWrapping; tex2.colorSpace = THREE.SRGBColorSpace; tex2.repeat.set(1, 1);
    for (const side of [-1, 1]) {
      const pos = [], uv = [], idx = []; let n = 0;
      for (let s = 0; s <= W.L; s += 2) { const p = W.at(s, side * (W.halfW + 1.1)), y = W.height(p.x, p.z) + 0.95; pos.push(p.x, y, p.z, p.x, y + 0.12, p.z); uv.push(s / 8, 0, s / 8, 1); if (n) idx.push((n - 1) * 2, (n - 1) * 2 + 1, n * 2, n * 2 + 1, n * 2, (n - 1) * 2 + 1); n++; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex2, side: THREE.DoubleSide })));
    }
  } else if (def.theme === 'quarry') {
    const rocks = place(300, W.halfW + 4, 130).map((p) => ({ ...p, s: 1 + r() * 3.2, ry: r() * 6 })); makeInst(rockGeo(13), rockMat, rocks); solids(rocks, (t) => 0.95 * t.s);
    const barrels = place(70, W.halfW + 3.5, 18).map((p) => ({ ...p, s: 1, ry: r() * 6, c: [0xd23a1c, 0x2a63b8, 0xe0b020, 0x3a3a3a][Math.floor(r() * 4)] })); makeInst(barrelGeo(0xffffff), mat, barrels); solids(barrels, () => 0.5);
    const conts = place(14, W.halfW + 14, 120).map((p) => ({ ...p, y: p.y + 1.3, s: 1, ry: Math.floor(r() * 4) * 1.57, c: [0x2c6fa8, 0xb8442a, 0x3b8a4e, 0xd6a02a][Math.floor(r() * 4)] }));
    makeInst(boxColored(6.1, 2.6, 2.44, 0xffffff), mat, conts); conts.forEach((c) => W.addObstacle({ x: c.x, z: c.z, r: 3.1, kind: 'solid' }));
    const piles = place(16, 30, 140).map((p) => ({ ...p, sx: 9 + r() * 8, sy: 6 + r() * 6, sz: 9 + r() * 8, y: p.y + 1, c: [0x8a8279, 0x9c8c78, 0x6f685f][Math.floor(r() * 3)] }));
    makeInst(colorize(strip(new THREE.ConeGeometry(1, 1, 9)), 0xffffff, 0.15), mat, piles, false);
    const pines = place(120, W.halfW + 10, 999).map((p) => ({ ...p, s: 0.8 + r() * 0.5, ry: r() * 6, c: 0xffffff })); makeInst(pineGeo(), mat, pines); solids(pines, (t) => 0.55 * t.s);
  } else if (def.theme === 'park') {
    const cones = []; const dr = def.drift;
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; cones.push({ x: dr.x + Math.cos(a) * dr.r, z: dr.z + Math.sin(a) * dr.r, s: 1 }); }
    for (let k = 0; k < 14; k++) { cones.push({ x: dr.x + (k - 6.5) * 4.4, z: dr.z + (k % 2 ? 3 : -3), s: 1 }); }
    cones.forEach((c) => { c.y = W.height(c.x, c.z); }); makeInst(coneGeo(), mat, cones);
    const tires = []; for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2; const rr = def.arena - 4; const x = Math.cos(a) * rr, z = Math.sin(a) * rr; const sq = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const px = Math.cos(a) / sq * (def.arena - 6), pz = Math.sin(a) / sq * (def.arena - 6); tires.push({ x: px, z: pz, y: W.height(px, pz), s: 1.4, ry: r() * 6 }); }
    makeInst(tireStack(), mat, tires); tires.forEach((t) => W.addObstacle({ x: t.x, z: t.z, r: 0.8, kind: 'solid' }));
    const flags = []; const pole = colorize(strip(new THREE.CylinderGeometry(0.06, 0.08, 7, 6)).translate(0, 3.5, 0), 0xdddddd);
    const flagG = colorize(strip(new THREE.PlaneGeometry(2.2, 1.2)).translate(1.1, 6.2, 0), 0xffffff); flagG.attributes.color.array.forEach((_, i, a) => { a[i] = 1; });
    for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2; const sq = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const px = Math.cos(a) / sq * (def.arena - 14), pz = Math.sin(a) / sq * (def.arena - 14); flags.push({ x: px, z: pz, y: W.height(px, pz), s: 1, ry: r() * 6, c: [0xff3d3d, 0x3da0ff, 0xffd23d, 0x3dff7a, 0xff3dd0][k % 5] }); }
    makeInst(pole, mat, flags); const fm = makeInst(flagG, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), flags.map((f) => ({ ...f, y: f.y })), false);
    const rocks = place(30, 999, 999, (x, z) => Math.max(Math.abs(x), Math.abs(z)) > def.arena + 14 && Math.max(Math.abs(x), Math.abs(z)) < half - 20).map((p) => ({ ...p, s: 2 + r() * 4, ry: r() * 6 })); makeInst(rockGeo(3), rockMat, rocks);
    const trees = place(160, 999, 999, (x, z) => Math.max(Math.abs(x), Math.abs(z)) > def.arena + 18 && Math.max(Math.abs(x), Math.abs(z)) < half - 20).map((p) => ({ ...p, s: 0.9 + r() * 0.8, ry: r() * 6, c: 0xffffff })); makeInst(pineGeo(), mat, trees.filter((_, i) => i % 2)); makeInst(broadleafGeo(), mat, trees.filter((_, i) => !(i % 2)));
  }

  // ---- grass tufts & pebbles for ground-level realism ----
  {
    const gc = document.createElement('canvas'); gc.width = 128; gc.height = 64; const gg = gc.getContext('2d'); const gr = rng(99);
    const mc = document.createElement('canvas'); mc.width = 128; mc.height = 64; const mg = mc.getContext('2d');
    const grd = mg.createLinearGradient(0, 64, 0, 0); grd.addColorStop(0, '#6f8f3a'); grd.addColorStop(1, '#d6e08a'); mg.fillStyle = grd; mg.fillRect(0, 0, 128, 64);
    gg.fillStyle = '#000'; gg.fillRect(0, 0, 128, 64);
    for (let b = 0; b < 26; b++) { const x = 8 + gr() * 112, h = 26 + gr() * 34, lean = (gr() - 0.5) * 22; gg.strokeStyle = '#fff'; gg.lineWidth = 2 + gr() * 2; gg.lineCap = 'round'; gg.beginPath(); gg.moveTo(x, 64); gg.quadraticCurveTo(x + lean * 0.3, 64 - h * 0.6, x + lean, 64 - h); gg.stroke(); }
    const gt = new THREE.CanvasTexture(mc); gt.colorSpace = THREE.SRGBColorSpace; const ga = new THREE.CanvasTexture(gc);
    const quad = (rot) => { const q = new THREE.PlaneGeometry(1.2, 0.6); q.translate(0, 0.3, 0); q.rotateY(rot); const nn = q.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); return q; };
    const gg2 = mergeGeometries([quad(0), quad(Math.PI / 2), quad(Math.PI / 4)]);
    const tint = { desert: 0xcdb46a, forest: 0x5f8a3f, quarry: 0x8f9a62, badlands: 0x8a9650, park: 0x7aa850 }[def.theme] || 0x7aa850;
    const dens = { desert: 3500, forest: 9000, quarry: 2200, badlands: 6500, park: 7000 }[def.theme] || 4000;
    const tufts = place(Math.floor(dens * Math.min(1, quality + 0.3)), W.halfW + 1.2, W.park ? 999 : 38, (x, z) => W.sampleGrid(W.M, x, z) < 0.35 && (!W.park || Math.max(Math.abs(x), Math.abs(z)) > def.arena + 4)).map((p) => ({ ...p, sx: 0.7 + r() * 1.1, sy: 0.6 + r() * 0.9, sz: 0.7 + r() * 1.1, ry: r() * 6, c: [0xffffff, 0xe8e8d0, 0xd0e0b0, 0xf0ffe0][Math.floor(r() * 4)] }));
    makeInst(gg2, new THREE.MeshBasicMaterial({ map: gt, alphaMap: ga, color: new THREE.Color(tint).multiplyScalar(0.8), alphaTest: 0.5, side: THREE.DoubleSide }), tufts, false);
    const peb = place(1400, W.halfW - 1, W.halfW + 14).map((p) => ({ ...p, s: 0.07 + r() * 0.16, sy: 0.05 + r() * 0.09, ry: r() * 6 }));
    makeInst(rockGeo(31), rockMat, peb.map((q) => ({ ...q, sx: q.s, sz: q.s })), false);
  }
  // edge posts and corner barriers on race tracks
  const cl = W.cl;
  if (!W.park && def.theme !== 'badlands') {
    const posts = [];
    const pst = new THREE.Object3D();
    for (let s = 6; s < W.L; s += 14) for (const side of [-1, 1]) {
      const p = W.at(s, side * (W.halfW + 1.6)); posts.push({ x: p.x, z: p.z, y: W.height(p.x, p.z), s: 1, c: Math.floor(s / 14) % 2 ? 0xff3a2a : 0xffffff });
    }
    makeInst(colorize(strip(new THREE.BoxGeometry(0.12, 1.2, 0.12)).translate(0, 0.6, 0), 0xffffff), mat, posts, false);
    const bales = [];
    for (let i = 0; i < cl.n; i += 1) {
      const k = cl.curv[i]; if (Math.abs(k) < 0.03) continue; const s = i * cl.ds; if (Math.floor(s / 2.4) !== Math.floor((s - cl.ds) / 2.4) || true) { if (i % 2) continue; }
      const side = k > 0 ? -1 : 1;
      const p = W.at(s, side * (W.halfW + 3.2)); const ang = Math.atan2(p.tx, p.tz);
      bales.push({ x: p.x, z: p.z, y: W.height(p.x, p.z), s: 1, ry: ang, c: 0xffffff });
      W.addObstacle({ x: p.x, z: p.z, r: 1.0, kind: 'bale' });
    }
    makeInst(bale(), mat, bales);
  }

  // start / finish gantry
  const sp = W.at(0, 0), gw = W.halfW + 1.8, gantry = new THREE.Group();
  const postM = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.4 });
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 7, 8), postM); m.position.set(sx * gw, 3.5, 0); m.castShadow = true; gantry.add(m); }
  const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 128; const bg = bc.getContext('2d');
  bg.fillStyle = '#0d0f14'; bg.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 64; i++) for (let j = 0; j < 2; j++) { bg.fillStyle = (i + j) % 2 ? '#fff' : '#111'; bg.fillRect(i * 16, j * 16, 16, 16); }
  for (let i = 0; i < 64; i++) for (let j = 0; j < 2; j++) { bg.fillStyle = (i + j) % 2 ? '#fff' : '#111'; bg.fillRect(i * 16, 96 + j * 16, 16, 16); }
  bg.fillStyle = '#ffcf1a'; bg.font = 'bold 66px Impact, "Arial Black", sans-serif'; bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.fillText('START · FINISH', 512, 66);
  const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(gw * 2 + 0.6, 1.5, 0.35), new THREE.MeshStandardMaterial({ map: btex, roughness: 0.6 })); beam.position.set(0, 6.9, 0); beam.castShadow = true; gantry.add(beam);
  gantry.position.set(sp.x, W.height(sp.x, sp.z), sp.z); gantry.rotation.y = Math.atan2(sp.tx, sp.tz) ; group.add(gantry);
  // checkered start line ribbon
  const lc = document.createElement('canvas'); lc.width = 256; lc.height = 32; const lg = lc.getContext('2d');
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { lg.fillStyle = (i + j) % 2 ? '#fff' : '#111'; lg.fillRect(i * 8, j * 8, 8, 8); }
  const ltex = new THREE.CanvasTexture(lc); ltex.colorSpace = THREE.SRGBColorSpace; ltex.magFilter = THREE.NearestFilter;
  const segs = 24, lgeo = new THREE.PlaneGeometry(W.halfW * 2.2, 1.2, segs, 1); const lp = lgeo.attributes.position;
  const tx = sp.tx, tz = sp.tz;
  for (let i = 0; i < lp.count; i++) { const lx = lp.getX(i), ly = lp.getY(i); const x = sp.x + tz * (-lx) + tx * ly, z = sp.z - tx * (-lx) + tz * ly; lp.setXYZ(i, x, W.height(x, z) + 0.05, z); }
  lgeo.computeVertexNormals();
  const line = new THREE.Mesh(lgeo, new THREE.MeshStandardMaterial({ map: ltex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })); line.receiveShadow = true; group.add(line);
  // flip winding if face points down
  lgeo.computeBoundingSphere(); if (lgeo.attributes.normal.getY(0) < 0) { const idx = lgeo.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } lgeo.index.needsUpdate = true; lgeo.computeVertexNormals(); }
  return group;
}

// --- tyre tracks (instanced decals) ---
export function createTracks(max = 1600) {
  const g = new THREE.PlaneGeometry(0.22, 0.9); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const inst = new THREE.InstancedMesh(g, m, max); inst.frustumCulled = false; inst.count = max;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < max; i++) { inst.setMatrixAt(i, zero); inst.setColorAt(i, new THREE.Color(0x000000)); }
  let head = 0; const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), c = new THREE.Color();
  return {
    mesh: inst,
    stamp(x, y, z, n, yaw, colorHex, scale = 1) {
      o.position.set(x, y + 0.035, z); q.setFromUnitVectors(up, n); q2.setFromAxisAngle(up, yaw); o.quaternion.copy(q).multiply(q2); o.scale.set(scale, 1, 1); o.updateMatrix();
      inst.setMatrixAt(head, o.matrix); c.setHex(colorHex); inst.setColorAt(head, c); head = (head + 1) % max;
      inst.instanceMatrix.needsUpdate = true; inst.instanceColor.needsUpdate = true;
    },
  };
}
