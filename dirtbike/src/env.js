import * as THREE from 'three';
import { clamp, lerp, smooth, rng } from './util.js';

export const WEATHERS = [
  { id: 'clear', name: 'Clear', cloud: 0.12, fogFar: 1400, rain: 0, snow: 0, wet: 0, dark: 0 },
  { id: 'cloudy', name: 'Overcast', cloud: 0.78, fogFar: 1000, rain: 0, snow: 0, wet: 0, dark: 0.18 },
  { id: 'fog', name: 'Foggy', cloud: 0.55, fogFar: 170, fogNear: 4, rain: 0, snow: 0, wet: 0.15, dark: 0.15 },
  { id: 'rain', name: 'Rain', cloud: 0.92, fogFar: 650, rain: 1, snow: 0, wet: 1, dark: 0.32 },
  { id: 'storm', name: 'Thunderstorm', cloud: 1, fogFar: 420, rain: 1.8, snow: 0, wet: 1, dark: 0.5, lightning: true },
  { id: 'snow', name: 'Snow', cloud: 0.8, fogFar: 520, rain: 0, snow: 1, wet: 0.35, dark: 0.12 },
];

const C = (h) => new THREE.Color(h);
const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const skyFrag = `
varying vec3 vDir;
uniform vec3 uSun, uMoon, uTop, uHor, uGround, uSunCol;
uniform float uCloud, uNight, uTime, uFlash, uDark;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0., 1.);
  vec3 col = mix(uHor, uTop, pow(h, 0.5));
  col = mix(col, uGround, smoothstep(0.0, -0.12, d.y));
  float sd = max(dot(d, uSun), 0.);
  col += uSunCol * (pow(sd, 6.) * 0.22 + pow(sd, 120.) * 0.9 + pow(sd, 3000.) * 6.0) * (1. - uCloud * 0.75);
  float md = max(dot(d, uMoon), 0.);
  col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9994, 0.99965, md) * 1.6 + pow(md, 60.) * 0.12) * uNight * (1. - uCloud * 0.8);
  if (uNight > 0.02 && d.y > 0.0) {
    vec2 sp = d.xz / (d.y + 0.25) * 90.;
    vec2 g = floor(sp); float st = step(0.9965, hash(g)); float tw = 0.6 + 0.4 * sin(uTime * 2.0 + hash(g + 3.) * 20.);
    col += vec3(st * tw) * uNight * (1. - uCloud) * smoothstep(0.0, 0.2, d.y);
  }
  if (d.y > -0.02) {
    vec2 cp = d.xz / (d.y + 0.18) * 0.9 + vec2(uTime * 0.006, uTime * 0.003);
    float c = fbm(cp * 1.4);
    float cov = smoothstep(0.62 - uCloud * 0.42, 0.95 - uCloud * 0.3, c);
    float lit = 0.62 + 0.55 * pow(max(dot(normalize(vec3(d.x, 0.25, d.z)), normalize(vec3(uSun.x, 0.25, uSun.z))), 0.), 2.);
    vec3 cc = mix(uHor * 0.95 + vec3(0.12), vec3(1.0), 0.35) * lit * (1.0 - uDark * 0.75);
    cc = mix(cc, uHor * 0.6, uNight * 0.7);
    col = mix(col, cc, cov * smoothstep(-0.02, 0.15, d.y) * (0.45 + uCloud * 0.55));
  }
  col += vec3(0.85, 0.9, 1.0) * uFlash * (0.4 + 0.6 * h);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment {
  constructor(scene, renderer, trackDef, quality) {
    this.scene = scene; this.renderer = renderer; this.quality = quality;
    this.hour = 12; this.weather = WEATHERS[0]; this.wet = 0; this.snowAmt = 0;
    this.skyBase = trackDef.sky;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.dayF = 1; this.rainAmt = 0;
    this.flash = 0; this.lightningT = 6 + Math.random() * 6; this.onThunder = null;
    // sky dome
    this.skyU = {
      uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uCloud: { value: 0.1 }, uNight: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uDark: { value: 0 },
    };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    // lights
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6b5a46, 0.8); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.6); this.sun.castShadow = quality > 0;
    const sc = this.sun.shadow.camera; sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 420;
    this.sun.shadow.mapSize.set(quality > 1 ? 4096 : 2048, quality > 1 ? 4096 : 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun); scene.add(this.sun.target);
    scene.fog = new THREE.Fog(0xcfe0f0, 80, 1400);
    // weather particles
    this.rain = this._makeRain(); this.snow = this._makeSnow(); scene.add(this.rain.obj); scene.add(this.snow.obj);
    this.terrainUniforms = null;
  }
  _makeRain() {
    const n = this.quality > 0 ? 4200 : 1800, pos = new Float32Array(n * 6), R = 38, Hh = 30, r = rng(4);
    const base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { base[i * 3] = (r() * 2 - 1) * R; base[i * 3 + 1] = r() * Hh; base[i * 3 + 2] = (r() * 2 - 1) * R; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8c8dc, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
    obj.frustumCulled = false; obj.visible = false; return { obj, base, n, R, H: Hh, g };
  }
  _makeSnow() {
    const n = this.quality > 0 ? 3500 : 1500, pos = new Float32Array(n * 3), R = 36, Hh = 26, r = rng(8);
    const base = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) { base[i * 3] = (r() * 2 - 1) * R; base[i * 3 + 1] = r() * Hh; base[i * 3 + 2] = (r() * 2 - 1) * R; ph[i] = r() * 6.28; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const obj = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9, color: 0xffffff, fog: false }));
    obj.frustumCulled = false; obj.visible = false; return { obj, base, n, R, H: Hh, g, ph };
  }
  setHour(h) { this.hour = h; this._applySky(); }
  setWeather(id) { this.weather = WEATHERS.find((w) => w.id === id) || WEATHERS[0]; this._applySky(); }
  _applySky() {
    const t = ((this.hour - 6) / 12) * Math.PI;
    const sd = new THREE.Vector3(Math.cos(t) * 0.9, Math.sin(t) * 0.93, 0.38).normalize();
    const el = sd.y; this.sunDir.copy(sd);
    const w = this.weather;
    const night = smooth(0.06, -0.2, el), dusk = Math.exp(-Math.pow(el / 0.13, 2)), dayF = smooth(-0.05, 0.3, el);
    this.dayF = dayF; this.night = night;
    const dayTop = C(this.skyBase.top), dayHor = C(this.skyBase.hor);
    const top = dayTop.clone().lerp(C(0x04060f), night).lerp(C(0x3a3d76), dusk * 0.55);
    const hor = dayHor.clone().lerp(C(0x0a0f22), night).lerp(C(0xff8f55), dusk * 0.85);
    const gray = C(0x8a929c), grayN = C(0x161a22);
    const mixG = clamp(w.cloud * 0.55 + w.dark, 0, 0.85);
    const gCol = gray.clone().lerp(grayN, night).multiplyScalar(1 - w.dark * 0.6);
    top.lerp(gCol, mixG); hor.lerp(gCol.clone().multiplyScalar(1.15), mixG * 0.9);
    if (w.id === 'snow') hor.lerp(C(0xdfe6ee), 0.3);
    this.skyU.uTop.value.copy(top); this.skyU.uHor.value.copy(hor); this.skyU.uGround.value.copy(hor.clone().multiplyScalar(0.55));
    this.skyU.uSun.value.copy(sd); this.skyU.uMoon.value.copy(sd).multiplyScalar(-1);
    this.skyU.uSunCol.value.copy(C(0xffd9a0).lerp(C(0xffffff), smooth(0.0, 0.5, el)));
    this.skyU.uCloud.value = w.cloud; this.skyU.uNight.value = night; this.skyU.uDark.value = w.dark;
    // lights
    const key = el > -0.08 ? sd : sd.clone().multiplyScalar(-1);
    this.keyDir = key;
    const sunI = 2.5 * smooth(-0.04, 0.2, el) * (1 - w.cloud * 0.72) + 0.0, moonI = 0.95 * clamp((-el - 0.08) / 0.2, 0, 1) * (1 - w.cloud * 0.6);
    this.sun.intensity = Math.max(sunI, moonI);
    this.sun.color.copy(el > -0.08 ? C(0xffa860).lerp(C(0xfff4e0), smooth(0.02, 0.4, el)) : C(0x8fa6ff));
    this.hemi.color.copy(top.clone().lerp(C(0xffffff), 0.3)); this.hemi.groundColor.copy(C(0x6b5a46).lerp(C(0x1a1612), night));
    this.hemi.intensity = this.hemiBase = lerp(0.42, 0.95, dayF) * (1 - w.dark * 0.35) + (w.id === 'snow' ? 0.2 : 0);
    this.sunBase = this.sun.intensity;
    this.scene.fog.color.copy(hor.clone().multiplyScalar(w.id === 'clear' ? 0.97 : 0.9));
    this.scene.fog.near = w.fogNear ?? 120; this.scene.fog.far = w.fogFar * (this.night > 0.5 && w.id === 'clear' ? 0.8 : 1);
    this.renderer.toneMappingExposure = lerp(1.2, 0.88, dayF);
    this.rainAmt = w.rain; this.wet = w.wet; this.snowAmt = w.snow;
    this.rain.obj.visible = w.rain > 0; this.snow.obj.visible = w.snow > 0;
    this.rain.obj.material.opacity = 0.22 + Math.min(0.2, w.rain * 0.12);
    if (this.terrainUniforms) { this.terrainUniforms.uWet.value = w.wet; this.terrainUniforms.uSnow.value = w.snow ? 1 : 0; }
    this.nightFactor = night;
  }
  attachTerrain(mat) { this.terrainUniforms = mat.userData.uniforms; this._applySky(); }
  // frozen: world time stopped (rain/snow/clouds hang in the air)
  update(dt, camera, target, frozen) {
    const sdt = frozen ? 0 : dt;
    this.skyU.uTime.value += sdt;
    this.sky.position.copy(camera.position);
    // shadow light follows target
    this.sun.target.position.copy(target); const k = this.keyDir;
    this.sun.position.copy(target).addScaledVector(k, 200);
    this.sun.target.updateMatrixWorld();
    // snap shadow frustum to texels to prevent shimmering
    const camPos = camera.position;
    // lightning
    if (this.weather.lightning && !frozen) {
      this.lightningT -= dt;
      if (this.lightningT <= 0) { this.flash = 1; this.lightningT = 5 + Math.random() * 9; if (this.onThunder) this.onThunder(0.4 + Math.random() * 2.4); }
    }
    this.flash = Math.max(0, this.flash - dt * 2.4);
    const fl = this.flash > 0 ? (Math.sin(this.flash * 30) > -0.3 ? this.flash : this.flash * 0.3) : 0;
    this.skyU.uFlash.value = fl * 0.7; this.hemi.intensity = (this.hemiBase || 0.8) + fl * 2.2; this.sun.intensity = (this.sunBase || 2) + fl * 4;
    if (this.rain.obj.visible) {
      const r = this.rain, p = r.g.attributes.position.array, sp = 26 + r.n * 0, wind = this.weather.lightning ? 6 : 2;
      for (let i = 0; i < r.n; i++) {
        let y = r.base[i * 3 + 1] - sp * sdt; if (y < 0) y += r.H; r.base[i * 3 + 1] = y;
        let x = r.base[i * 3] - wind * sdt, z = r.base[i * 3 + 2]; r.base[i * 3] = x;
        const cx = camPos.x, cz = camPos.z;
        let dx = x - cx, dz = z - cz; dx = ((dx + r.R) % (2 * r.R) + 2 * r.R) % (2 * r.R) - r.R; dz = ((dz + r.R) % (2 * r.R) + 2 * r.R) % (2 * r.R) - r.R;
        const wx = cx + dx, wz = cz + dz, wy = camPos.y - 8 + y;
        p[i * 6] = wx; p[i * 6 + 1] = wy; p[i * 6 + 2] = wz; p[i * 6 + 3] = wx + wind * 0.02; p[i * 6 + 4] = wy + 0.9; p[i * 6 + 5] = wz;
      }
      r.g.attributes.position.needsUpdate = true;
    }
    if (this.snow.obj.visible) {
      const s = this.snow, p = s.g.attributes.position.array, t = this.skyU.uTime.value;
      for (let i = 0; i < s.n; i++) {
        let y = s.base[i * 3 + 1] - 1.8 * sdt; if (y < 0) y += s.H; s.base[i * 3 + 1] = y;
        const x = s.base[i * 3] + Math.sin(t * 0.7 + s.ph[i]) * 0.4 * sdt * 4, z = s.base[i * 3 + 2]; s.base[i * 3] = x;
        let dx = x - camPos.x, dz = z - camPos.z; dx = ((dx + s.R) % (2 * s.R) + 2 * s.R) % (2 * s.R) - s.R; dz = ((dz + s.R) % (2 * s.R) + 2 * s.R) % (2 * s.R) - s.R;
        p[i * 3] = camPos.x + dx; p[i * 3 + 1] = camPos.y - 7 + y; p[i * 3 + 2] = camPos.z + dz;
      }
      s.g.attributes.position.needsUpdate = true;
    }
  }
}
