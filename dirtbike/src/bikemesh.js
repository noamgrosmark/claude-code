import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skinTexture, plateTexture } from './skins.js';

const Yaxis = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
function orient(mesh, a, b) {
  _d.copy(b).sub(a); const len = _d.length() || 1e-4;
  mesh.position.copy(a).addScaledVector(_d, 0.5);
  mesh.quaternion.setFromUnitVectors(Yaxis, _d.multiplyScalar(1 / len));
  mesh.scale.y = len;
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);


// Extruded side-profile bodywork (z forward, y up). UVs are projected from the side so liveries read as graphics on the panel.
function panel(pts, width, bevel = 0.025) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.rotateY(-Math.PI / 2); g.translate(0, 0, 0); // shape x -> z, depth -> x
  g.computeBoundingBox(); g.translate((g.boundingBox.max.x + g.boundingBox.min.x) / -2, 0, 0);
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + 1.1) / 1.7, (p.getY(i) + 0.1) / 0.6);
  g.computeVertexNormals(); return g;
}
// ---- shared geometry ----
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
const sphere = new THREE.SphereGeometry(1, 16, 12);
const cone = new THREE.ConeGeometry(1, 1, 10);
const boxG = new THREE.BoxGeometry(1, 1, 1);
const tireCache = new Map();

function tireGeometry(R, studs) {
  const key = R + (studs ? 's' : '');
  if (tireCache.has(key)) return tireCache.get(key);
  const parts = [];
  const tube = 0.085;
  const t = new THREE.TorusGeometry(R - tube, tube, 10, 32); t.rotateY(Math.PI / 2); parts.push(t);
  const n = 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const side of [-1, 1]) {
      const k = new THREE.BoxGeometry(0.032, 0.03, 0.034);
      k.rotateX(side * 0.3);
      k.translate(side * 0.04 * (i % 2 ? 1 : 0.35), R - 0.002, 0);
      k.rotateX(a); parts.push(k);
    }
  }
  const g = mergeGeometries(parts); tireCache.set(key, g); return g;
}
function spokeGeometry(R) {
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const c = new THREE.CylinderGeometry(0.005, 0.005, R - 0.12, 4); c.translate(0, (R - 0.12) / 2 + 0.03, 0);
    c.rotateZ(i % 2 ? 0.06 : -0.06); c.rotateX((i / 16) * Math.PI * 2); parts.push(c);
  }
  return mergeGeometries(parts);
}
function studGeometry(R) {
  const parts = [];
  for (let i = 0; i < 26; i++) { const c = new THREE.ConeGeometry(0.022, 0.12, 6); c.translate(0, R + 0.045, 0); c.rotateX((i / 26) * Math.PI * 2); parts.push(c); }
  return mergeGeometries(parts);
}


function jerseyTexture(skin) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
  const alt = lum(skin.suit) > 0.55 ? '#14161c' : '#f3f3f5';
  g.fillStyle = skin.suit; g.fillRect(0, 0, 256, 256);
  g.fillStyle = skin.base; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 70); g.lineTo(128, 120); g.lineTo(0, 70); g.fill();
  g.fillStyle = alt; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(k * 64 + 8, 256); g.lineTo(k * 64 + 40, 256); g.lineTo(k * 64 + 52, 120); g.lineTo(k * 64 + 20, 130); g.fill(); }
  g.fillStyle = alt; g.fillRect(0, 232, 256, 24); g.fillStyle = skin.base; g.fillRect(0, 226, 256, 6);
  g.font = 'bold 22px Impact, sans-serif'; g.fillStyle = alt; g.textAlign = 'center'; g.fillText('DIRT RUSH', 64, 56); g.fillText('DIRT RUSH', 192, 56);
  const t = new THREE.CanvasTexture(g.canvas); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function pantsTexture(skin) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = skin.pants; g.fillRect(0, 0, 128, 128); g.fillStyle = skin.base; g.fillRect(0, 0, 18, 128); g.fillStyle = '#f3f3f5'; g.fillRect(18, 0, 5, 128); g.fillRect(64, 0, 5, 128); g.fillStyle = skin.base; g.fillRect(69, 0, 18, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createBike(spec, skin, opts = {}) {
  const num = opts.number ?? 7;
  const isDay = true;
  const rF = spec.rF, rR = spec.rR;
  const root = new THREE.Group();
  const pivot = new THREE.Group(); pivot.position.y = -0.70; root.add(pivot);
  const body = new THREE.Group(); body.position.y = 0.70; pivot.add(body);

  const tex = skinTexture(skin);
  const mats = {
    plastic: new THREE.MeshStandardMaterial({ map: tex, roughness: skin.rough ?? 0.42, metalness: skin.metalness ?? 0.08, emissive: skin.emissive ? 0xffffff : 0x000000, emissiveMap: skin.emissive ? tex : null, emissiveIntensity: skin.emissive ? skin.emissive * 0.55 : 0, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.3, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.6, metalness: 0.3 }),
    frame: new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.look.frame), roughness: 0.4, metalness: 0.7 }),
    engine: new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.look.engine), roughness: 0.5, metalness: 0.65 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: new THREE.Color(skin.rim), roughness: 0.3, metalness: 0.8, emissive: skin.id === 'fire' ? 0xff4400 : 0x000000, emissiveIntensity: skin.id === 'fire' ? 0.8 : 0 }),
    seat: new THREE.MeshStandardMaterial({ color: new THREE.Color(skin.seat), roughness: skin.id === 'leather' ? 0.55 : 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8a63a, roughness: 0.3, metalness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xfff2c0 }),
    spring: new THREE.MeshStandardMaterial({ color: skin.id === 'blue' ? 0xffd400 : 0xe22a1a, roughness: 0.5, metalness: 0.4 }),
  };
  const add = (parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); m.castShadow = true; parent.add(m); return m;
  };
  const tube = (parent, a, b, r, mat) => { const m = new THREE.Mesh(unitCyl, mat); m.castShadow = true; orient(m, a, b); m.scale.x = m.scale.z = r; parent.add(m); return m; };

  // ================= frame group (scaled by bike size) =================
  const frame = new THREE.Group(); body.add(frame); frame.scale.setScalar(spec.look.size); frame.position.y = -0.15;
  // engine
  if (spec.engine === 'electric') {
    add(frame, boxG, mats.engine, 0, -0.04, 0.05, 0.3, 0.3, 0.6);
    const strip = add(frame, boxG, new THREE.MeshBasicMaterial({ color: 0x35e8ff }), 0.152, -0.04, 0.05, 0.004, 0.08, 0.5); add(frame, boxG, new THREE.MeshBasicMaterial({ color: 0x35e8ff }), -0.152, -0.04, 0.05, 0.004, 0.08, 0.5);
    add(frame, unitCyl, mats.engine, 0, -0.2, -0.25, 0.1, 0.16, 0.1, 0, 0, Math.PI / 2);
  } else {
    add(frame, sphere, mats.engine, 0, -0.14, 0.02, 0.11, 0.1, 0.16); add(frame, unitCyl, mats.engine, 0, -0.13, -0.16, 0.085, 0.13, 0.085, 0, 0, Math.PI / 2); add(frame, boxG, mats.engine, 0, -0.17, -0.02, 0.17, 0.12, 0.3);
    add(frame, boxG, mats.dark, 0, -0.29, 0.02, 0.17, 0.025, 0.6, -0.05); add(frame, boxG, mats.dark, 0, -0.2, 0.37, 0.15, 0.15, 0.03, 0.35); // skid plate / bash guard
    const cylN = spec.cyl;
    for (let i = 0; i < cylN; i++) {
      const x = cylN === 1 ? 0 : (i - 0.5) * 0.19;
      add(frame, unitCyl, mats.engine, x, 0.06, 0.19, 0.09, 0.14, 0.09, -0.35);
      for (let f = 0; f < 4; f++) add(frame, unitCyl, mats.engine, x, 0.0 + f * 0.04, 0.17 + f * 0.012, 0.115, 0.007, 0.115, -0.35);
    }
    add(frame, unitCyl, mats.dark, 0.17, -0.12, -0.02, 0.07, 0.04, 0.07, 0, 0, Math.PI / 2); // clutch cover
  }
  // frame tubes
  const head = v3(0, 0.30, 0.42);
  tube(frame, head, v3(0, 0.30, -0.38), 0.022, mats.frame);
  tube(frame, v3(0.06, 0.28, 0.40), v3(0.1, -0.16, 0.22), 0.02, mats.frame); tube(frame, v3(-0.06, 0.28, 0.40), v3(-0.1, -0.16, 0.22), 0.02, mats.frame);
  tube(frame, v3(0.1, -0.16, 0.22), v3(0.1, -0.2, -0.2), 0.02, mats.frame); tube(frame, v3(-0.1, -0.16, 0.22), v3(-0.1, -0.2, -0.2), 0.02, mats.frame);
  tube(frame, v3(0.08, 0.28, -0.3), v3(0.08, -0.2, -0.22), 0.018, mats.frame); tube(frame, v3(-0.08, 0.28, -0.3), v3(-0.08, -0.2, -0.22), 0.018, mats.frame);
  tube(frame, v3(0.08, 0.3, -0.35), v3(0.07, 0.42, -0.78), 0.017, mats.frame); tube(frame, v3(-0.08, 0.3, -0.35), v3(-0.07, 0.42, -0.78), 0.017, mats.frame);
  // tank + shrouds + seat + fenders (plastics)
  const body1 = panel([[0.46, 0.12], [0.49, 0.3], [0.44, 0.44], [0.3, 0.5], [0.1, 0.5], [-0.06, 0.47], [-0.12, 0.43], [-0.12, 0.3], [0.02, 0.24], [0.22, 0.16]], 0.2, 0.035);
  const tank = new THREE.Mesh(body1, mats.plastic); tank.castShadow = true; tank.scale.z = spec.look.tankLen; frame.add(tank);
  for (const sx of [-1, 1]) { const sh2 = new THREE.Mesh(panel([[0.52, 0.13], [0.52, 0.36], [0.42, 0.47], [0.16, 0.45], [0.1, 0.3], [0.2, 0.14]], 0.09, 0.03), mats.plastic); sh2.position.x = sx * 0.14; sh2.castShadow = true; frame.add(sh2);
    const grill = add(frame, boxG, mats.dark, sx * 0.19, 0.3, 0.44, 0.012, 0.17, 0.1); }
  const seat = new THREE.Mesh(panel([[-0.04, 0.44], [-0.12, 0.485], [-0.55, 0.47], [-0.8, 0.45], [-0.82, 0.41], [-0.1, 0.4]], 0.17, 0.03), mats.seat); seat.castShadow = true; frame.add(seat);
  const tail = new THREE.Mesh(panel([[-0.5, 0.4], [-0.9, 0.44], [-1.1, 0.57], [-1.06, 0.6], [-0.86, 0.5], [-0.5, 0.45]], 0.19, 0.02), mats.plastic); tail.castShadow = true; frame.add(tail);
  const rf = skin.extras.includes('roundplate');
  const plateTx = plateTexture(num, skin.plate, skin.plate === '#111' ? '#fff' : '#111');
  const plateM = new THREE.MeshStandardMaterial({ map: plateTx, roughness: 0.5, side: THREE.DoubleSide });
  for (const sx of [-1, 1]) { const p = add(frame, boxG, plateM, sx * 0.165, 0.3, -0.36, 0.012, 0.2, 0.26); }
  add(frame, boxG, plateM, 0, 0.5, -0.78, 0.2, 0.17, 0.012, -0.2);
  // exhaust
  const ex = new THREE.Vector3(0.12, 0.25, -0.88);
  const exM = new THREE.MeshStandardMaterial({ color: skin.id === 'spikes' ? 0x3a3d44 : 0xb8bcc4, roughness: 0.28, metalness: 0.95 });
  const exTip = new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.4, metalness: 0.9 });
  const pipe = (pts, r) => { for (let i = 0; i < pts.length - 1; i++) { tube(frame, pts[i], pts[i + 1], r, exM); } };
  switch (spec.look.exhaust) {
    case 'expansion': {
      pipe([v3(0.09, 0.02, 0.2), v3(0.2, -0.04, 0.18), v3(0.22, -0.06, 0.0)], 0.022);
      const c = add(frame, unitCyl, exM, 0.22, -0.05, -0.14, 0.085, 0.3, 0.085, Math.PI / 2); c.geometry = new THREE.CylinderGeometry(0.03, 0.09, 1, 12); c.rotation.set(Math.PI / 2, 0, 0);
      pipe([v3(0.22, -0.05, -0.28), v3(0.18, 0.12, -0.62)], 0.03);
      add(frame, unitCyl, exM, 0.16, 0.2, -0.82, 0.05, 0.4, 0.05, 1.35); ex.set(0.15, 0.22, -1.0); break;
    }
    case 'sidewinder': pipe([v3(0.08, 0.04, 0.2), v3(0.19, 0.0, 0.12), v3(0.2, 0.12, -0.2), v3(0.17, 0.22, -0.6)], 0.022);
      add(frame, unitCyl, exM, 0.16, 0.25, -0.78, 0.052, 0.42, 0.052, 1.45); ex.set(0.15, 0.27, -0.98); break;
    case 'high': pipe([v3(0.06, 0.06, 0.22), v3(-0.18, 0.05, 0.14), v3(-0.2, 0.3, -0.1)], 0.026);
      add(frame, unitCyl, exM, -0.18, 0.4, -0.52, 0.058, 0.62, 0.058, 1.28); ex.set(-0.17, 0.5, -0.82); break;
    case 'dual': for (const sx of [-1, 1]) { pipe([v3(sx * 0.1, 0.0, 0.22), v3(sx * 0.2, -0.05, 0.1), v3(sx * 0.22, 0.12, -0.3)], 0.022); add(frame, unitCyl, exM, sx * 0.19, 0.26, -0.7, 0.05, 0.45, 0.05, 1.4); } ex.set(0.17, 0.28, -0.96); break;
    default: break;
  }
  if (spec.look.exhaust !== 'none') add(frame, unitCyl, exTip, ex.x * 0.9, ex.y - 0.01, ex.z + 0.04, 0.045, 0.03, 0.045, Math.PI / 2);
  const exhaustPos = ex.clone();
  // footpegs
  for (const sx of [-1, 1]) add(frame, boxG, mats.metal, sx * 0.21, -0.02, -0.02, 0.12, 0.014, 0.05);

  // ================= front assembly =================
  const rake = 0.47, Lw0 = 0.70;
  const dAxis = v3(0, -Math.cos(rake), Math.sin(rake));
  const WCF = v3(0, 0.10 - (0.80 - rF), 0.72);        // rest wheel centre
  const P = WCF.clone().addScaledVector(dAxis, -Lw0);   // head point
  const headG = new THREE.Group(); headG.position.copy(P); headG.rotation.x = -rake; body.add(headG);
  const steerG = new THREE.Group(); headG.add(steerG);
  tube(frame, v3(0, 0.3, 0.42), P, 0.03, mats.frame);
  // upper stanchions (gold)
  for (const sx of [-1, 1]) { tube(steerG, v3(sx * 0.07, 0, 0), v3(sx * 0.07, -0.42, 0), 0.02, mats.gold); }
  add(steerG, boxG, mats.metal, 0, 0.0, 0, 0.2, 0.025, 0.05); // triple clamp
  // handlebar
  const barY = 0.15;
  tube(steerG, v3(-0.4, barY, -0.03), v3(0.4, barY, -0.03), 0.011, mats.metal);
  for (const sx of [-1, 1]) { tube(steerG, v3(sx * 0.32, barY, -0.03), v3(sx * 0.4, barY, -0.03), 0.017, mats.dark); tube(steerG, v3(sx * 0.2, barY, -0.03), v3(sx * 0.17, barY - 0.04, 0.0), 0.008, mats.metal); }
  add(steerG, boxG, mats.dark, 0, barY + 0.04, 0.0, 0.1, 0.03, 0.04);
  // front number plate
  const fp = new THREE.Mesh(rf ? new THREE.CylinderGeometry(0.1, 0.1, 0.015, 20) : boxG, new THREE.MeshStandardMaterial({ map: plateTx, roughness: 0.5 }));
  if (rf) { fp.rotation.x = Math.PI / 2; fp.scale.set(1, 1, 1); } else fp.scale.set(0.24, 0.2, 0.012);
  fp.position.set(0, 0.07, 0.085); fp.castShadow = true; steerG.add(fp);
  const head_l = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), mats.glow); head_l.position.set(0, 0.13, 0.095); steerG.add(head_l);
  // lower assembly: wheel + lower legs (move along fork axis with suspension)
  const lowerG = new THREE.Group(); steerG.add(lowerG);
  const fWheel = makeWheel(rF, mats, skin, spec, true); lowerG.add(fWheel.group);
  for (const sx of [-1, 1]) { tube(lowerG, v3(sx * 0.07, 0, 0), v3(sx * 0.07, 0.42, 0), 0.026, skin.id === 'spikes' ? mats.dark : mats.metal); }
  // front fender (flat arc over wheel)
  const fg = new THREE.TorusGeometry(rF + 0.045, 0.012, 4, 20, 2.0); fg.rotateZ(Math.PI / 2 - 0.85); fg.rotateY(Math.PI / 2); fg.scale(6, 1, 1);
  const fender = new THREE.Mesh(fg, mats.plastic); fender.castShadow = true; lowerG.add(fender);
  // ================= rear assembly =================
  const pivotPt = v3(0, -0.17, -0.20);
  const rWheelRest = v3(0, 0.10 - (0.80 - rR), -0.72);
  const Ls = rWheelRest.distanceTo(pivotPt);
  const swing = new THREE.Group(); swing.position.copy(pivotPt); body.add(swing);
  const armL = new THREE.Mesh(unitCyl, mats.frame), armR = new THREE.Mesh(unitCyl, mats.frame);
  for (const [m, sx] of [[armL, -1], [armR, 1]]) { m.castShadow = true; m.userData.sx = sx; swing.add(m); }
  const rWheel = makeWheel(rR, mats, skin, spec, false); body.add(rWheel.group);
  const shock = new THREE.Mesh(unitCyl, mats.spring); shock.castShadow = true; body.add(shock);
  const shockRod = new THREE.Mesh(unitCyl, mats.metal); body.add(shockRod);
  const shockTop = v3(0, 0.2, -0.3);
  const chainU = new THREE.Mesh(unitCyl, mats.dark), chainL = new THREE.Mesh(unitCyl, mats.dark); body.add(chainU, chainL);
  add(lowerG, boxG, mats.dark, 0.1, 0.0, 0.05, 0.05, 0.1, 0.07); add(lowerG, boxG, mats.dark, -0.07, 0.1, 0.035, 0.03, 0.16, 0.05); add(lowerG, boxG, mats.dark, 0.07, 0.1, 0.035, 0.03, 0.16, 0.05);
  // rear brake disc & sprocket decorative are in wheel

  // ================= extras =================
  const lights = [], extraAnim = [];
  const ex2 = skin.extras;
  if (true) for (const sx of [-1, 1]) { const hg = add(steerG, boxG, mats.plastic, sx * 0.4, barY + 0.03, 0.04, 0.02, 0.07, 0.14); }
  if (ex2.includes('stinger')) add(frame, cone, mats.dark, 0, 0.42, -1.12, 0.05, 0.4, 0.05, -Math.PI / 2 - 0.15);
  if (ex2.includes('mudflap')) add(frame, boxG, mats.rubber, 0, 0.18, -0.99, 0.18, 0.2, 0.012, 0.1);
  if (ex2.includes('rack')) { add(frame, boxG, mats.dark, 0, 0.47, -0.85, 0.28, 0.02, 0.3); add(frame, boxG, new THREE.MeshStandardMaterial({ color: 0x4d5b2e, roughness: 0.9 }), 0, 0.58, -0.85, 0.25, 0.18, 0.25); }
  if (ex2.includes('disc')) { /* solid wheel discs handled in makeWheel via skin.extras */ }
  if (ex2.includes('underglow')) {
    const gm = new THREE.MeshBasicMaterial({ color: 0x2ff3ff });
    add(body, boxG, gm, 0, -0.34, 0.0, 0.04, 0.012, 1.0); add(body, boxG, new THREE.MeshBasicMaterial({ color: 0xff2fb3 }), 0.14, -0.3, 0.0, 0.012, 0.012, 0.9); add(body, boxG, new THREE.MeshBasicMaterial({ color: 0xff2fb3 }), -0.14, -0.3, 0.0, 0.012, 0.012, 0.9);
  }
  if (ex2.includes('leather')) {
    const lm = new THREE.MeshStandardMaterial({ color: 0x7a4a28, roughness: 0.7 }), strap = new THREE.MeshStandardMaterial({ color: 0x2b1a0e, roughness: 0.6 });
    for (const sx of [-1, 1]) {
      add(frame, boxG, lm, sx * 0.22, 0.34, -0.62, 0.12, 0.2, 0.36); add(frame, boxG, strap, sx * 0.286, 0.34, -0.62, 0.01, 0.2, 0.05); add(frame, boxG, mats.gold, sx * 0.292, 0.3, -0.62, 0.01, 0.03, 0.04);
      for (let k = 0; k < 5; k++) tube(steerG, v3(sx * (0.42 + k * 0.004), barY, -0.03), v3(sx * (0.42 + k * 0.004), barY - 0.14 - (k % 2) * 0.03, -0.03 + (k - 2) * 0.012), 0.004, strap);
    }
    add(frame, boxG, strap, 0, 0.47, -0.32, 0.22, 0.012, 0.05);
  }
  if (ex2.includes('spikes')) {
    const sm = new THREE.MeshStandardMaterial({ color: 0xc8ccd3, roughness: 0.2, metalness: 1 });
    const sp = (parent, x, y, z, h, rx = 0, rz = 0) => { const m = add(parent, cone, sm, x, y, z, 0.022, h, 0.022, rx, 0, rz); return m; };
    for (let k = 0; k < 7; k++) sp(frame, 0, 0.5 + 0.002, 0.45 - k * 0.1, 0.09 + (k % 2) * 0.02, 0.0, 0);
    for (let k = 0; k < 4; k++) for (const sx of [-1, 1]) sp(frame, sx * 0.11, 0.43, -0.9 + k * 0.06, 0.1, 0, -sx * 0.7);
    for (const sx of [-1, 1]) { sp(steerG, sx * 0.4, barY + 0.1, 0.0, 0.12, 0, 0); sp(steerG, sx * 0.45, barY, -0.03, 0.14, 0, -sx * Math.PI / 2); sp(lowerG, sx * 0.07, 0.47, 0.0, 0.09); }
    for (let k = 0; k < 5; k++) { const a = -0.6 + k * 0.3; const R2 = rF + 0.045; const s2 = sp(lowerG, 0, Math.cos(a) * (R2 + 0.04), Math.sin(a) * (R2 + 0.04), 0.1, a, 0); }
    fWheel.addStuds(); rWheel.addStuds();
  }
  if (ex2.includes('christmas')) {
    const colors = [0xff2b2b, 0x2bff5a, 0xffe14a, 0x3aa0ff];
    const pts = [];
    for (let k = 0; k < 10; k++) pts.push(v3(0.16, 0.27 + Math.sin(k) * 0.01, 0.4 - k * 0.1));
    for (let k = 0; k < 10; k++) { const sx = k % 2 ? 1 : -1; const m = add(frame, sphere, new THREE.MeshBasicMaterial({ color: colors[k % 4] }), sx * 0.17, 0.2 + (k % 3) * 0.04, 0.42 - k * 0.12, 0.022, 0.022, 0.022); lights.push({ m, off: k }); }
    // gift on the back
    const box = add(frame, boxG, new THREE.MeshStandardMaterial({ color: 0x1d7a34, roughness: 0.4 }), 0, 0.55, -0.86, 0.22, 0.2, 0.26);
    add(frame, boxG, new THREE.MeshStandardMaterial({ color: 0xffd25a, roughness: 0.3, metalness: 0.6 }), 0, 0.55, -0.86, 0.04, 0.205, 0.265); add(frame, boxG, new THREE.MeshStandardMaterial({ color: 0xffd25a, roughness: 0.3, metalness: 0.6 }), 0, 0.55, -0.86, 0.225, 0.205, 0.04);
    add(frame, sphere, new THREE.MeshStandardMaterial({ color: 0xffd25a }), 0.04, 0.67, -0.86, 0.05, 0.03, 0.05);
    add(frame, sphere, new THREE.MeshStandardMaterial({ color: 0xffd25a }), -0.04, 0.67, -0.86, 0.05, 0.03, 0.05);
    // antlers on front plate
    const antM = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 });
    for (const sx of [-1, 1]) { tube(steerG, v3(sx * 0.1, 0.13, 0.04), v3(sx * 0.18, 0.3, 0.02), 0.012, antM); tube(steerG, v3(sx * 0.15, 0.22, 0.03), v3(sx * 0.1, 0.32, 0.03), 0.009, antM); tube(steerG, v3(sx * 0.17, 0.27, 0.02), v3(sx * 0.26, 0.31, 0.02), 0.009, antM); }
    add(steerG, sphere, new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 0.9 }), 0, 0.15, 0.1, 0.03, 0.03, 0.03);
  }
  if (ex2.includes('flames')) {
    // glowing exhaust tip + brake glow
    add(frame, sphere, new THREE.MeshBasicMaterial({ color: 0xff8a20 }), ex.x, ex.y, ex.z, 0.035, 0.035, 0.035);
  }

  // ================= rider =================
  const rider = new THREE.Group(); body.add(rider);
  const suitM = new THREE.MeshStandardMaterial({ map: jerseyTexture(skin), roughness: skin.id === 'leather' ? 0.5 : 0.8, metalness: skin.id === 'spikes' ? 0.3 : 0 });
  const pantsM = new THREE.MeshStandardMaterial({ map: pantsTexture(skin), roughness: 0.8 });
  const helmM = new THREE.MeshStandardMaterial({ color: new THREE.Color(skin.helmet), roughness: 0.25, metalness: 0.2 });
  const visM = new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 0.1, metalness: 0.6 });
  const gloveM = new THREE.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.7 });
  const bootM = new THREE.MeshStandardMaterial({ color: 0xe9e9ec, roughness: 0.55 });
  // ---- realistic motocross rider: ~1.78m, tapered limbs, 2-bone IK for arms and legs ----
  const hip = v3(0, 0.4, -0.14);
  const L_THIGH = 0.44, L_SHIN = 0.45, L_UP = 0.34, L_FORE = 0.33;
  const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color(skin.base), roughness: 0.6 });
  const padM = new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.5, metalness: 0.2 });
  const skinM = new THREE.MeshStandardMaterial({ color: 0xd9a77f, roughness: 0.8 });
  const goggleM = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.3 });
  const lensM = new THREE.MeshStandardMaterial({ color: 0xff8a1a, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.85 });
  const taper = (parent, mat, r1, r2) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, 1, 12), mat); m.castShadow = true; parent.add(m); return m; };
  const ik = (A, B, l1, l2, pole, out) => {
    const d = B.clone().sub(A), dist = Math.min(d.length(), (l1 + l2) * 0.999), dir = d.normalize();
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    return out.copy(A).addScaledVector(dir, a).addScaledVector(perp, h);
  };
  const legs = new THREE.Group(); rider.add(legs);
  for (const sx of [-1, 1]) {
    const H = v3(sx * 0.115, hip.y, hip.z), peg = v3(sx * 0.21, -0.17, -0.02), ankle = peg.clone().add(v3(0, 0.1, -0.03)), knee = new THREE.Vector3();
    ik(H, ankle, L_THIGH, L_SHIN, v3(sx * 0.35, 0.15, 1), knee);
    orient(taper(legs, pantsM, 0.082, 0.062), H, knee); const t1 = legs.children[legs.children.length - 1]; 
    orient(taper(legs, pantsM, 0.06, 0.05), knee, ankle);
    add(legs, sphere, pantsM, H.x, H.y, H.z, 0.1, 0.1, 0.1);
    add(legs, sphere, padM, knee.x, knee.y + 0.02, knee.z + 0.03, 0.07, 0.085, 0.05);          // knee guard
    const boot = new THREE.Group(); boot.position.copy(ankle); legs.add(boot);
    const bg = panel([[-0.075, -0.17], [0.17, -0.17], [0.205, -0.13], [0.16, -0.095], [0.08, -0.04], [0.075, 0.14], [0.065, 0.22], [-0.07, 0.22], [-0.085, 0.0]], 0.11, 0.02);
    boot.add(new THREE.Mesh(bg, bootM)); for (const yy of [0.0, 0.07, 0.14]) add(boot, boxG, padM, sx * 0.05, yy, 0.06, 0.012, 0.03, 0.1);
    add(boot, boxG, accent, 0, -0.16, 0.04, 0.11, 0.02, 0.2);
  }
  const torsoG = new THREE.Group(); torsoG.position.copy(hip); rider.add(torsoG);
  const upper = new THREE.Group(); torsoG.add(upper);
  const tp = [[0.001, -0.03], [0.14, 0], [0.15, 0.08], [0.125, 0.17], [0.14, 0.27], [0.17, 0.38], [0.165, 0.46], [0.1, 0.51], [0.05, 0.55], [0.001, 0.56]].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(tp, 28), suitM); torso.scale.set(1.25, 1, 0.72); torso.castShadow = true; upper.add(torso);
  const pel = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), pantsM); pel.scale.set(0.17, 0.11, 0.12); pel.position.y = -0.02; upper.add(pel);
  add(upper, boxG, padM, 0, 0.3, 0.092, 0.2, 0.27, 0.02);                                    // chest protector
  add(upper, boxG, accent, 0, 0.16, 0.1, 0.25, 0.04, 0.01);                                  // belt
  for (const sx of [-1, 1]) add(upper, sphere, suitM, sx * 0.215, 0.45, 0.0, 0.08, 0.08, 0.08); // shoulders
  add(upper, boxG, padM, 0, 0.38, -0.12, 0.2, 0.3, 0.08);                                    // backpack
  taper(upper, skinM, 0.045, 0.05).scale.set(1, 0.12, 1); const neck = upper.children[upper.children.length - 1]; neck.position.set(0, 0.54, 0.02);
  add(upper, boxG, accent, 0, 0.36, -0.13, 0.22, 0.3, 0.1); add(upper, boxG, padM, 0, 0.5, -0.12, 0.1, 0.05, 0.06); // hydration pack
  add(upper, boxG, accent, 0, 0.5, 0.04, 0.14, 0.03, 0.1); // collar
  const helmet = new THREE.Group(); helmet.position.set(0, 0.67, 0.045); upper.add(helmet);
  add(helmet, sphere, helmM, 0, 0.0, -0.01, 0.118, 0.125, 0.15);                              // shell
  add(helmet, sphere, helmM, 0, -0.07, 0.07, 0.085, 0.07, 0.085);                            // cheek / chin bar
  add(helmet, boxG, helmM, 0, -0.075, 0.145, 0.08, 0.05, 0.05, -0.3);                        // chin guard front
  add(helmet, boxG, helmM, 0, 0.12, 0.17, 0.17, 0.012, 0.22, -0.35);                        // peak
  add(helmet, boxG, accent, 0, 0.1, 0.0, 0.03, 0.01, 0.3);                                   // centre stripe
  add(helmet, boxG, goggleM, 0, 0.02, 0.06, 0.245, 0.075, 0.11);                             // goggle frame
  add(helmet, boxG, lensM, 0, 0.02, 0.118, 0.19, 0.05, 0.012);                               // lens
  add(helmet, boxG, goggleM, 0, 0.02, -0.04, 0.25, 0.04, 0.02);                              // strap
  if (ex2.includes('christmas')) {
    const hat = add(helmet, cone, new THREE.MeshStandardMaterial({ color: 0xd01418, roughness: 0.8 }), 0, 0.2, -0.05, 0.12, 0.3, 0.12, -0.5);
    add(helmet, unitCyl, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 0, 0.09, 0.0, 0.14, 0.04, 0.14);
    add(helmet, sphere, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 0, 0.3, -0.19, 0.04, 0.04, 0.04);
  }
  if (ex2.includes('spikes')) { const sm = new THREE.MeshStandardMaterial({ color: 0xc8ccd3, metalness: 1, roughness: 0.25 }); for (let k = 0; k < 5; k++) add(helmet, cone, sm, 0, 0.1 - k * 0.0, 0.08 - k * 0.045, 0.02, 0.1, 0.02, -0.2 - k * 0.12); }
  if (ex2.includes('flames')) { add(helmet, cone, new THREE.MeshBasicMaterial({ color: 0xff8a20 }), 0, 0.15, -0.05, 0.05, 0.16, 0.05); add(helmet, cone, new THREE.MeshBasicMaterial({ color: 0xffd23a }), 0, 0.14, -0.05, 0.03, 0.12, 0.03); }
  const arms = [];
  for (const sx of [-1, 1]) {
    const up = taper(rider, suitM, 0.058, 0.047), lo = taper(rider, suitM, 0.045, 0.038);
    const cuff = taper(rider, accent, 0.042, 0.042), hand = new THREE.Mesh(sphere, gloveM), el = new THREE.Mesh(sphere, suitM), fing = new THREE.Mesh(boxG, gloveM);
    hand.scale.set(0.048, 0.042, 0.055); el.scale.setScalar(0.05); fing.scale.set(0.06, 0.035, 0.06);
    for (const m of [hand, el, fing]) { m.castShadow = true; rider.add(m); }
    arms.push({ up, lo, cuff, hand, el, fing, sx });
  }
  // ---- animation state ----
  const steerQ = new THREE.Quaternion(), rakeQ = new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -rake);
  const tmp = v3(0, 0, 0), shoulder = v3(0, 0, 0), elbow = v3(0, 0, 0), grip = v3(0, 0, 0);
  const upAxis = v3(0, 1, 0), xAxis = v3(1, 0, 0);
  const state = { fwdLean: 0, sideLean: 0 };

  function update(b, dt, time) {
    // steering
    steerG.rotation.y = b.steerAng;
    // front wheel: distance along fork axis
    const lF = b.l[0], lR = b.l[1], Lw = Lw0 + (lF - (0.80 - rF)) / Math.cos(rake) ;
    lowerG.position.set(0, -Lw, 0);
    fWheel.spin.rotation.x = b.wheelAngF;
    // rear: swing arm
    const wy = 0.10 - lR; const dy = wy - pivotPt.y; const dz = Math.sqrt(Math.max(0.01, Ls * Ls - dy * dy));
    const wz = pivotPt.z - dz;
    rWheel.group.position.set(0, wy, wz); rWheel.spin.rotation.x = b.wheelAngR;
    tmp.set(0, wy - pivotPt.y, wz - pivotPt.z);
    swing.quaternion.setFromUnitVectors(v3(0, 0, -1), tmp.clone().normalize());
    for (const m of [armL, armR]) { m.position.set(m.userData.sx * 0.085, 0, 0); m.quaternion.setFromUnitVectors(Yaxis, v3(0, 0, -1)); m.position.z = -tmp.length() / 2; m.scale.set(0.018, tmp.length(), 0.018); }
    { const wc = v3(-0.075, wy, wz), s1 = v3(-0.075, -0.23, -0.27); orient(chainU, v3(s1.x, s1.y + 0.1, s1.z), v3(wc.x, wc.y + 0.115, wc.z)); chainU.scale.x = chainU.scale.z = 0.006; orient(chainL, v3(s1.x, s1.y - 0.1, s1.z), v3(wc.x, wc.y - 0.115, wc.z)); chainL.scale.x = chainL.scale.z = 0.006; }
    // shock
    const sb = pivotPt.clone().add(tmp.clone().multiplyScalar(0.55)).add(v3(0, 0.05, 0));
    orient(shock, shockTop, sb); shock.scale.x = shock.scale.z = 0.032;
    orient(shockRod, sb.clone().lerp(shockTop, 0.1), sb.clone().lerp(shockTop, 0.5)); shockRod.scale.x = shockRod.scale.z = 0.014;
    // lean (visual): about ground contact line
    pivot.rotation.z = b.leanVis * (b.grounded === false ? 0.2 : 1);
    // rider pose
    const thr = b.thrS, acc = Math.max(-1, Math.min(1, (b.accelLong || 0) / 8));
    let fl = 0.5 + 0.15 * thr - 0.25 * Math.max(0, -acc) + (b.wheelie ? Math.max(-0.2, Math.min(0.2, -b.wheelie * 0.8)) : 0);
    if (!b.grounded) fl += (b.airPitchIn || 0) * 0.5;
    state.fwdLean += (fl - state.fwdLean) * Math.min(1, 7 * dt);
    torsoG.rotation.x = state.fwdLean;
    upper.rotation.z = -b.leanVis * 0.35;
    helmet.rotation.x = -state.fwdLean * 0.55;
    const ca = Math.cos(state.fwdLean), sa = Math.sin(state.fwdLean);
    steerQ.setFromAxisAngle(upAxis, b.steerAng);
    for (const a of arms) {
      shoulder.set(a.sx * 0.205, 0.43, 0.0);
      shoulder.set(shoulder.x * (1 + 0), hip.y + shoulder.y * ca - shoulder.z * sa, hip.z + shoulder.y * sa + shoulder.z * ca);
      grip.set(a.sx * 0.34, barY, -0.03).applyQuaternion(steerQ).applyQuaternion(rakeQ).add(P);
      ik(shoulder, grip, L_UP, L_FORE, tmp.set(a.sx * 0.3, -0.55, -0.35), elbow);
      orient(a.up, shoulder, elbow); orient(a.lo, elbow, grip);
      a.cuff.position.copy(grip).lerp(elbow, 0.12); a.cuff.quaternion.copy(a.lo.quaternion); a.cuff.scale.set(1, 0.05, 1);
      a.hand.position.copy(grip); a.fing.position.copy(grip).add(tmp.set(0, -0.02, 0.03)); a.el.position.copy(elbow);
    }
    // blinking lights
    for (const l of lights) l.m.material.color.setHex([0xff2b2b, 0x2bff5a, 0xffe14a, 0x3aa0ff][(Math.floor(time * 3) + l.off) % 4]);
    // brake light / head light glow handled outside
  }
  function setFirstPerson(on) { upper.visible = !on; legs.visible = !on; for (const a of arms) { a.up.visible = !on; a.el.visible = !on; } }
  const headLocal = v3(0, 1.25, 0.06);

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, update, setFirstPerson, exhaustPos, wheelF: fWheel, wheelR: rWheel, headLocal, headlight: head_l, helmet, body, pivot };
}

function makeWheel(R, mats, skin, spec, front) {
  const group = new THREE.Group(), spin = new THREE.Group(); group.add(spin);
  const studsOn = skin.extras.includes('spikes');
  const tire = new THREE.Mesh(tireGeometry(R), mats.rubber); tire.castShadow = true; spin.add(tire);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.1, 0.02, 8, 32), mats.rim); rim.rotation.y = Math.PI / 2; spin.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12), mats.metal); hub.rotation.z = Math.PI / 2; spin.add(hub);
  if (skin.extras.includes('disc')) { const d = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R - 0.1, 0.035, 24), mats.rim); d.rotation.z = Math.PI / 2; spin.add(d); }
  else { const sp = new THREE.Mesh(spokeGeometry(R), mats.metal); spin.add(sp); }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 18), skin.extras.includes('redDisc') ? new THREE.MeshStandardMaterial({ color: 0xdd1111, metalness: 0.6, roughness: 0.3 }) : mats.metal);
  disc.rotation.z = Math.PI / 2; disc.position.x = 0.07; spin.add(disc);
  if (!front) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 32), mats.metal); sp.rotation.z = Math.PI / 2; sp.position.x = -0.075; spin.add(sp); const teeth = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.007, 6, 40), mats.dark); teeth.rotation.y = Math.PI / 2; teeth.position.x = -0.075; spin.add(teeth); }
  let studs = null;
  return { group, spin, addStuds() { if (studs) return; studs = new THREE.Mesh(studGeometry(R), new THREE.MeshStandardMaterial({ color: 0xc8ccd3, metalness: 1, roughness: 0.2 })); spin.add(studs); } };
}
