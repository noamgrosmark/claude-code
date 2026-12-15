import * as THREE from 'three';
import { clamp } from './util.js';

const vert = `
attribute float aSize; attribute float aAlpha; attribute vec3 aCol; varying float vA; varying vec3 vC; uniform float uScale;
void main(){ vA = aAlpha; vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`;
const frag = `
varying float vA; varying vec3 vC; uniform float uLight; uniform float uAdd;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.05, d) * vA; if (a < 0.01) discard; vec3 col = mix(vC * uLight, vC, uAdd); gl_FragColor = vec4(col, a); }`;

// Pool of billboard points. owner: 1 = keeps moving while the world is time-stopped.
export class Particles {
  constructor(scene, cap, additive) {
    this.cap = cap; this.i = 0;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3); this.size = new Float32Array(cap); this.alpha = new Float32Array(cap);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap); this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap);
    this.a0 = new Float32Array(cap); this.grav = new Float32Array(cap); this.drag = new Float32Array(cap); this.owner = new Uint8Array(cap);
    this.uniforms = { uScale: { value: 600 }, uLight: { value: 1 }, uAdd: { value: additive ? 1 : 0 } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uniforms, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 1, owner = 0) {
    const k = this.i; this.i = (this.i + 1) % this.cap;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z; this.vel[k * 3] = vx; this.vel[k * 3 + 1] = vy; this.vel[k * 3 + 2] = vz;
    this.life[k] = life; this.max[k] = life; this.s0[k] = s0; this.s1[k] = s1; this.col[k * 3] = r; this.col[k * 3 + 1] = g; this.col[k * 3 + 2] = b;
    this.a0[k] = a; this.grav[k] = grav; this.drag[k] = drag; this.owner[k] = owner; this.alpha[k] = a; this.size[k] = s0;
  }
  update(dt, frozen, ground) {
    for (let k = 0; k < this.cap; k++) {
      if (this.life[k] <= 0) { this.alpha[k] = 0; continue; }
      if (frozen && !this.owner[k]) continue;
      const l = this.life[k] -= dt; if (l <= 0) { this.alpha[k] = 0; this.size[k] = 0; continue; }
      const t = 1 - l / this.max[k], d = Math.pow(this.drag[k], dt * 60);
      this.vel[k * 3] *= d; this.vel[k * 3 + 1] = this.vel[k * 3 + 1] * d - this.grav[k] * dt; this.vel[k * 3 + 2] *= d;
      this.pos[k * 3] += this.vel[k * 3] * dt; this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt; this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
      if (ground && this.grav[k] > 0) { const gh = ground(this.pos[k * 3], this.pos[k * 3 + 2]) + 0.04; if (this.pos[k * 3 + 1] < gh) { this.pos[k * 3 + 1] = gh; this.vel[k * 3 + 1] *= -0.2; this.vel[k * 3] *= 0.6; this.vel[k * 3 + 2] *= 0.6; } }
      this.size[k] = this.s0[k] + (this.s1[k] - this.s0[k]) * t;
      this.alpha[k] = this.a0[k] * (t < 0.12 ? t / 0.12 : 1) * (1 - t) ;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true; this.geo.attributes.aAlpha.needsUpdate = true; this.geo.attributes.aCol.needsUpdate = true;
  }
  setScale(h) { this.uniforms.uScale.value = h * 0.9; }
}

// Expanding shock-ring used by the time stop
export function createShock(scene) {
  const grp = new THREE.Group(); grp.visible = false; scene.add(grp);
  const mk = (geo, color) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); grp.add(m); return m; };
  const sphere = mk(new THREE.SphereGeometry(1, 40, 24), 0xcaff3a); sphere.material.opacity = 0.0;
  const ringH = mk(new THREE.RingGeometry(0.93, 1, 80), 0xfff27a); ringH.rotation.x = -Math.PI / 2;
  const ringV = mk(new THREE.RingGeometry(0.95, 1, 80), 0x9dff5a);
  const ringV2 = mk(new THREE.RingGeometry(0.96, 1, 80), 0xffffff); ringV2.rotation.y = Math.PI / 2;
  return {
    grp, t: 99,
    start(pos) { this.t = 0; grp.visible = true; grp.position.copy(pos); },
    update(dt, camPos) {
      if (this.t > 1.5) { grp.visible = false; return; }
      this.t += dt; const k = this.t / 1.5, e = 1 - Math.pow(1 - clamp(k, 0, 1), 3), r = 1 + e * 260;
      grp.scale.setScalar(r); const a = (1 - k);
      sphere.material.opacity = 0.18 * a * a; ringH.material.opacity = 0.9 * a; ringV.material.opacity = 0.7 * a; ringV2.material.opacity = 0.5 * a;
      ringV.lookAt(camPos); ringV.rotation.z += 0;
    },
  };
}
