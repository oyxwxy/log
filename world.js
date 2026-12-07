// 3D 월드 — three.js 도형(다이얼 / 슬롯머신 / 접힌 지도 / 메모 링 / 종이학)을 장면에 배치하고,
// 전체 장면을 ASCII 셰이더로 렌더링합니다. 카메라는 선택한 오브젝트로 날아갑니다.
// three.js는 CDN에서 동적으로 불러오며, 실패하면 world.ok === false 로 동작(사이트 자체는 정상).
import { hashStr, clip } from './util.js';
import { accentFor } from './skins.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let THREE;

const GREEN = 0x16c47f;
const PINK = 0xff4d9d;
const RAMP = ' .:-=+*#%@';
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const normDeg = (d) => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };

export const STUB = {
  ok: false, handlers: {}, ascii: true,
  setData() {}, focus() {}, setAscii() {}, pullSlot() {}, pulse() {},
  down: () => false, move: () => '', up() {}, leave() {},
};

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uAtlas;
uniform vec2 uGrid;
uniform float uN;
uniform float uTime;
float lum(vec3 c){ return dot(pow(c, vec3(0.4545)), vec3(0.299, 0.587, 0.114)); }
void main(){
  vec2 g = vUv * uGrid;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec2 px = 1.0 / uGrid;
  vec2 cuv = (cell + 0.5) * px;
  vec3 c = texture2D(uScene, cuv).rgb;
  float l = lum(c);
  float lr = lum(texture2D(uScene, cuv + vec2(px.x, 0.0)).rgb);
  float ll = lum(texture2D(uScene, cuv - vec2(px.x, 0.0)).rgb);
  float lu = lum(texture2D(uScene, cuv + vec2(0.0, px.y)).rgb);
  float ld = lum(texture2D(uScene, cuv - vec2(0.0, px.y)).rgb);
  float edge = max(max(abs(l - lr), abs(l - ll)), max(abs(l - lu), abs(l - ld)));
  float ink = clamp(max((1.0 - l) * 0.85, edge * 2.4), 0.0, 0.999);
  float n = fract(sin(dot(cell, vec2(12.9898, 78.233)) + floor(uTime * 5.0)) * 43758.5453);
  ink = clamp(ink + (n - 0.5) * 0.05 * step(0.06, ink), 0.0, 0.999);
  float idx = floor(ink * uN);
  float a = texture2D(uAtlas, vec2((idx + f.x) / uN, f.y)).r;
  a *= step(0.7 / uN, ink);
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  vec3 hue = mx > 0.001 ? c / mx : vec3(0.0);
  float sat = smoothstep(0.08, 0.4, mx - mn);
  vec3 col = mix(vec3(0.10, 0.11, 0.11), hue * 0.82, sat);
  gl_FragColor = vec4(col, a);
}`;

export async function createWorld(canvas, labelsEl) {
  try {
    THREE = await import(/* @vite-ignore */ THREE_URL);
  } catch (e) {
    canvas.style.display = 'none';
    return STUB;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.style.display = 'none';
    return STUB;
  }
  renderer.setClearColor(0x000000, 0);

  const world = { ok: true, handlers: {}, ascii: true };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xffffff);
  scene.fog = new THREE.Fog(0xffffff, 30, 74);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 140);

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(4, 7, 9);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45);
  fill.position.set(-6, -2, 4);
  scene.add(fill);
  const cursorLight = new THREE.PointLight(0xffffff, 18, 0, 2);
  cursorLight.position.set(0, 0, 8);
  scene.add(cursorLight);

  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, ...o });
  const metal = (color = 0xcfd2cf) => std(color, { metalness: 0.55, roughness: 0.36 });
  const accentOf = (p) => new THREE.Color(accentFor(p));
  const pastel = (c) => c.clone().lerp(new THREE.Color(0xffffff), 0.5);

  // ───────────── ASCII 패스 ─────────────
  function makeAtlas() {
    const gw = 32, gh = 64;
    const cv = document.createElement('canvas');
    cv.width = gw * RAMP.length; cv.height = gh;
    const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `${Math.round(gh * 0.82)}px NeoDunggeunmo, ui-monospace, Menlo, Consolas, monospace`;
    [...RAMP].forEach((ch, i) => x.fillText(ch, i * gw + gw / 2, gh / 2 + 2));
    const tex = new THREE.CanvasTexture(cv);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }
  const uniforms = {
    uScene: { value: null }, uAtlas: { value: makeAtlas() },
    uGrid: { value: new THREE.Vector2(100, 50) }, uN: { value: RAMP.length }, uTime: { value: 0 },
  };
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest: false })));
  document.fonts?.load('32px NeoDunggeunmo').then(() => { uniforms.uAtlas.value = makeAtlas(); }).catch(() => {});

  let rt = null, W = 1, H = 1;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    const cw = W < 700 ? 5 : 7;
    const cols = Math.ceil(W / cw), rows = Math.ceil(H / (cw * 2));
    uniforms.uGrid.value.set(cols, rows);
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(cols * 2, rows * 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    uniforms.uScene.value = rt.texture;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  // ───────────── 트윈 ─────────────
  const tweens = [];
  function tween(dur, apply, { from = 0, to = 1, easing = ease, done } = {}) {
    tweens.push({ t0: performance.now(), dur, from, to, easing, apply, done });
  }
  function stepTweens(now) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      const k = clamp((now - tw.t0) / tw.dur, 0, 1);
      tw.apply(tw.from + (tw.to - tw.from) * tw.easing(k));
      if (k >= 1) { tweens.splice(i, 1); tw.done?.(); }
    }
  }

  // ───────────── 환경: 바닥 격자 / 먼지 / 종이학 ─────────────
  const grid = (() => {
    const pts = [];
    const S = 3.2, N = 24;
    for (let i = -N; i <= N; i++) {
      pts.push(-N * S, 0, i * S, N * S, 0, i * S);
      pts.push(i * S, 0, -N * S, i * S, 0, N * S);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe9e9e9 }));
    m.position.y = -3.6;
    scene.add(m);
    return m;
  })();

  const DUST = 80;
  const dust = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.075), std(0xffffff), DUST);
  const dustData = [];
  const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < DUST; i++) {
    dustData.push({ x: (Math.random() - 0.5) * 56, y: -3 + Math.random() * 13, z: -22 + Math.random() * 38, v: 0.12 + Math.random() * 0.3, p: Math.random() * 6 });
    dust.setColorAt(i, new THREE.Color(i % 2 ? PINK : GREEN));
  }
  scene.add(dust);

  function makeCrane(color) {
    const mat = std(color, { flatShading: true, side: THREE.DoubleSide, roughness: 0.7 });
    const tri = (...v) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
      g.computeVertexNormals();
      return g;
    };
    const F = [0, 0.1, 0.9], K = [0, 0.1, -0.9], U = [0, 0.38, 0], D = [0, -0.28, 0], L = [0.2, 0.08, 0], R = [-0.2, 0.08, 0];
    const bodyTris = [[U, F, L], [U, L, K], [U, K, R], [U, R, F], [D, F, L], [D, L, K], [D, K, R], [D, R, F]];
    const parts = [...bodyTris,
      [[0.05, 0.1, 0.85], [-0.05, 0.1, 0.85], [0, 0.95, 1.3]],
      [[0, 0.95, 1.3], [0, 0.85, 1.58], [0.04, 0.9, 1.3]],
      [[0.05, 0.1, -0.85], [-0.05, 0.1, -0.85], [0, 0.62, -1.65]]];
    const g = new THREE.Group();
    const pos = [];
    parts.forEach((t) => t.forEach((p) => pos.push(...p)));
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.computeVertexNormals();
    g.add(new THREE.Mesh(bg, mat));
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      0.05, 0, 0.5, 0.05, 0, -0.5, 1.5, 0.05, -0.3,
      0.05, 0, 0.5, 1.5, 0.05, -0.3, 1.1, 0, 0.4], 3));
    wingGeo.computeVertexNormals();
    const wl = new THREE.Group(); wl.position.y = 0.3; wl.add(new THREE.Mesh(wingGeo, mat));
    const wr = new THREE.Group(); wr.position.y = 0.3; wr.scale.x = -1; wr.add(new THREE.Mesh(wingGeo, mat));
    g.add(wl, wr);
    g.userData = { wl, wr };
    return g;
  }
  const cranes = [GREEN, PINK, 0xdddddd, GREEN, PINK].map((c, i) => {
    const m = makeCrane(c);
    m.scale.setScalar(0.9 + (i % 3) * 0.25);
    scene.add(m);
    return { m, a: i * 1.3, sp: 0.07 + i * 0.012, rx: 15 + i * 2.2, rz: 11 + (i % 2) * 5, y: 1 + i * 1.3, ph: i * 2 };
  });

  // ───────────── 오브젝트 공통 ─────────────
  const interactive = [];
  const labels = [];
  function mkLabel(cls) {
    const el = document.createElement('span');
    el.className = 'lab ' + (cls || '');
    labelsEl.append(el);
    return el;
  }
  const attractions = {};
  function addAttraction(name, group, pos, o = {}) {
    group.position.copy(pos);
    scene.add(group);
    attractions[name] = { name, group, base: pos.clone(), phase: Math.random() * 6, tiltX: o.tiltX || 0, radius: o.radius || 3, lookY: o.lookY || 0 };
  }
  const reg = (mesh, data) => { mesh.userData = { ...mesh.userData, ...data }; interactive.push(mesh); return mesh; };

  // ───────────── 다이얼 ─────────────
  const STOP = -40;
  const needOf = (n) => 55 + 30 * (n - 1);
  const thetaOf = (n) => STOP + needOf(n);
  const dial = { rot: 0, drag: null, busy: false, wheel: null, plates: [], rings: [], posts: [], swirl: null, labels: [] };
  (function buildDial() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.34, 72), metal(0xd9dcd8));
    base.rotation.x = Math.PI / 2;
    g.add(base);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.09, 14, 96), metal(0xb4b7b3));
    rim.position.z = 0.17;
    g.add(rim);
    const wheel = new THREE.Group();
    wheel.position.z = 0.2;
    g.add(wheel);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.34, 2.34, 0.1, 72), metal(0xe6e8e4));
    disc.rotation.x = Math.PI / 2;
    wheel.add(disc);
    for (let n = 1; n <= 10; n++) {
      const th = thetaOf(n) * DEG;
      const x = Math.cos(th) * 1.64, y = Math.sin(th) * 1.64;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.16, 32), std(0xffffff, { roughness: 0.6 }));
      plate.rotation.x = Math.PI / 2;
      plate.position.set(x, y, 0.07);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.05, 10, 32), std(0x252a28));
      ring.position.set(x, y, 0.15);
      wheel.add(plate, ring);
      reg(plate, { attr: 'dial', kind: 'hole', n });
      dial.plates.push(plate);
      dial.rings.push(ring);
      const lab = mkLabel('num');
      lab.textContent = String(n === 10 ? 0 : n);
      dial.labels.push({ el: lab, mesh: plate, attr: 'dial' });
    }
    dial.wheel = wheel;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.32, 56), std(GREEN, { roughness: 0.4 }));
    core.rotation.x = Math.PI / 2;
    core.position.z = 0.34;
    g.add(core);
    const sp = [];
    for (let i = 0; i <= 220; i++) {
      const t = i / 220, a = t * Math.PI * 2 * 2.6, r = 0.07 + t * 0.78;
      sp.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    const swirl = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 300, 0.065, 8, false), std(0x0a3d2c));
    swirl.position.z = 0.52;
    g.add(swirl);
    dial.swirl = swirl;
    const arc = [];
    for (let i = 0; i <= 12; i++) {
      const a = (-20 - i * 3.6) * DEG;
      arc.push(new THREE.Vector3(Math.cos(a) * 2.42, Math.sin(a) * 2.42, 0.34));
    }
    const stop = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 24, 0.11, 10, false), metal(0xa9acaa));
    g.add(stop);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), metal(0xa9acaa));
    cap.position.copy(arc[arc.length - 1]);
    g.add(cap);
    addAttraction('dial', g, new THREE.Vector3(0, 0, 0), { tiltX: -0.16, radius: 3.0 });
  })();

  function dialSetPosts(arr) {
    dial.posts = arr.slice(0, 10);
    dial.plates.forEach((pl, i) => {
      const on = !!dial.posts[i];
      pl.userData.active = on;
      pl.material.color.set(on ? 0xffffff : 0xcfd2cf);
      dial.rings[i].material.color.set(on ? 0x252a28 : 0xb4b7b3);
    });
  }
  const dialCenter = () => attractions.dial.group.getWorldPosition(new THREE.Vector3());
  function screenOf(v) {
    const p = v.clone().project(camera);
    return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H };
  }
  const dialAngle = (x, y) => {
    const c = screenOf(dialCenter());
    return (Math.atan2(c.y - y, x - c.x) * 180) / Math.PI;
  };
  function dialFinish(n) {
    const need = needOf(n);
    dial.busy = true;
    world.pulse();
    tween((need / 360) * 1100 + 260, (v) => (dial.rot = v), {
      from: dial.rot, to: 0, easing: (k) => k,
      done() { dial.busy = false; world.handlers.open?.(dial.posts[n - 1]); },
    });
  }
  function dialAuto(n) {
    dial.busy = true;
    const need = needOf(n);
    tween(Math.max(420, need * 3.4), (v) => (dial.rot = v), { from: dial.rot, to: need, done() { dial.busy = false; dialFinish(n); } });
  }

  // ───────────── 슬롯머신 ─────────────
  const slot = { reels: [], items: [[], [], []], posts: [], busy: false, lever: null, leverMeshes: [] };
  const SEG = 8, SEGA = (Math.PI * 2) / SEG;
  function reelTexture(items) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 256;
    const x = cv.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 256);
    items.forEach((p, j) => {
      const cx = j * 128 + 64, cy = 128;
      if (j > 0) { x.fillStyle = '#e4e4e4'; x.fillRect(j * 128 - 1, 0, 2, 256); }
      if (p) {
        x.fillStyle = j % 2 ? '#ff4d9d' : '#16c47f';
        x.beginPath();
        x.moveTo(cx, cy + 46);
        x.bezierCurveTo(cx - 70, cy - 6, cx - 38, cy - 54, cx, cy - 22);
        x.bezierCurveTo(cx + 38, cy - 54, cx + 70, cy - 6, cx, cy + 46);
        x.fill();
      } else {
        x.fillStyle = '#9a9a9a';
        x.fillRect(cx - 26, cy - 3, 52, 6);
      }
    });
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  (function buildSlot() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 1.7), metal(0xd6d8d4));
    body.position.y = -0.2;
    g.add(body);
    const half = new THREE.Shape();
    half.moveTo(1.6, 0);
    half.absarc(0, 0, 1.6, 0, Math.PI, false);
    const domeGeo = new THREE.ExtrudeGeometry(half, { depth: 1.7, bevelEnabled: false });
    domeGeo.translate(0, 0, -0.85);
    const dome = new THREE.Mesh(domeGeo, metal(0xd6d8d4));
    dome.position.y = 1.4;
    g.add(dome);
    const face = new THREE.Shape();
    face.moveTo(1.36, 0);
    face.absarc(0, 0, 1.36, 0, Math.PI, false);
    const faceM = new THREE.Mesh(new THREE.ShapeGeometry(face), std(PINK, { roughness: 0.4 }));
    faceM.position.set(0, 1.4, 0.87);
    g.add(faceM);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.12, 0.5), std(0x222625));
    win.position.set(0, 0.25, 0.7);
    g.add(win);
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.z = Math.PI / 2;
      pivot.position.set((i - 1) * 0.88, 0.25, 0.78);
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.55 });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.78, 40), mat);
      pivot.add(m);
      g.add(pivot);
      slot.reels.push({ mesh: m, mat, spin: 0 });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 20), std(i % 2 ? PINK : GREEN));
      btn.rotation.x = Math.PI / 2;
      btn.position.set((i - 1) * 0.88, -0.78, 0.88);
      g.add(btn);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.55, 0.1), std(0xffffff));
    plate.position.set(0, -1.35, 0.88);
    g.add(plate);
    const lv = new THREE.Group();
    lv.position.set(1.72, -0.4, 0.1);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 12), metal(0xa9acaa));
    rod.position.y = 0.8;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 16), std(GREEN, { roughness: 0.35 }));
    knob.position.y = 1.65;
    lv.add(rod, knob);
    g.add(lv);
    reg(rod, { attr: 'slot', kind: 'lever' });
    reg(knob, { attr: 'slot', kind: 'lever' });
    slot.lever = lv;
    addAttraction('slot', g, new THREE.Vector3(11, 0, -4), { tiltX: -0.1, radius: 3.0, lookY: 0.3 });
  })();

  function slotRoll() {
    for (let i = 0; i < 3; i++) {
      const pool = slot.posts;
      slot.items[i] = Array.from({ length: SEG }, () => (pool.length ? pool[Math.floor(Math.random() * pool.length)] : null));
      slot.reels[i].mat.map?.dispose();
      slot.reels[i].mat.map = reelTexture(slot.items[i]);
      slot.reels[i].mat.needsUpdate = true;
    }
  }
  function pullSlot() {
    if (slot.busy) return;
    slot.busy = true;
    world.handlers.slot?.(null);
    world.pulse();
    tween(380, (v) => (slot.lever.rotation.x = v), { from: 0, to: 1.25, easing: (k) => Math.sin(k * Math.PI), });
    slotRoll();
    let done = 0;
    const results = [];
    slot.reels.forEach((r, i) => {
      const pick = Math.floor(Math.random() * SEG);
      results[i] = slot.items[i][pick];
      const start = r.mesh.rotation.y;
      const target = -(pick + 0.5) * SEGA - Math.PI * 2 * (4 + i * 2);
      const from = start % (Math.PI * 2);
      tween(1500 + i * 650, (v) => (r.mesh.rotation.y = v), {
        from, to: target, easing: (k) => 1 - Math.pow(1 - k, 3),
        done() { if (++done === 3) { slot.busy = false; world.handlers.slot?.(results); } },
      });
    });
  }
  world.pullSlot = pullSlot;

  // ───────────── 접힌 지도 (길 표시 없음, 핀만) ─────────────
  const map = { posts: [], pinGroup: null, labels: [], pins: [] };
  const MAPPOS = new THREE.Vector3(-11, 0, -4);
  const foldZ = (x) => 0.435 * Math.cos((Math.PI * (x + 2.7)) / 1.8);
  (function buildMap() {
    const g = new THREE.Group();
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 640;
    const x = cv.getContext('2d');
    x.fillStyle = '#f7f7f5'; x.fillRect(0, 0, 256, 640);
    x.strokeStyle = '#d9d9d6'; x.lineWidth = 2;
    for (let yy = 32; yy < 640; yy += 64) for (let xx = 32; xx < 256; xx += 64) {
      x.beginPath(); x.moveTo(xx - 6, yy); x.lineTo(xx + 6, yy); x.moveTo(xx, yy - 6); x.lineTo(xx, yy + 6); x.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = std(0xffffff, { map: tex, side: THREE.DoubleSide, roughness: 0.85 });
    const th = 0.45;
    [-1, 0, 1].forEach((k, i) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 5.2), mat);
      p.position.x = k * 1.8;
      p.rotation.y = i % 2 === 0 ? th : -th;
      g.add(p);
    });
    map.pinGroup = new THREE.Group();
    g.add(map.pinGroup);
    addAttraction('map', g, MAPPOS, { tiltX: -0.12, radius: 3.3 });
  })();
  function mapSetPosts(arr) {
    map.posts = arr.slice(0, 8);
    map.pins.forEach((m) => { const i = interactive.indexOf(m); if (i >= 0) interactive.splice(i, 1); });
    map.pins = [];
    map.pinGroup.clear();
    map.labels.forEach((l) => l.el.remove());
    map.labels = [];
    map.posts.forEach((p, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = col ? 1.15 : -1.15, y = 1.85 - row * 1.2 + (col ? 0 : 0);
      const z = foldZ(x) + 0.02;
      const c = accentOf(p);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), std(0x333838));
      stem.position.set(x, y, z + 0.28);
      stem.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), std(c, { roughness: 0.35 }));
      head.position.set(x, y, z + 0.6);
      map.pinGroup.add(stem, head);
      reg(head, { attr: 'map', kind: 'pin', post: p });
      reg(stem, { attr: 'map', kind: 'pin', post: p });
      map.pins.push(head, stem);
      const el = mkLabel('pin');
      el.textContent = `${String(i + 1).padStart(2, '0')} ${clip(p.title, 14)}`;
      el.style.setProperty('--c', '#' + c.getHexString());
      map.labels.push({ el, mesh: head, attr: 'map', dx: 18 });
    });
  }

  // ───────────── 메모 링 ─────────────
  const ring = { group: null, notes: [], posts: [], vel: 0, labels: [], drag: null };
  (function buildRing() {
    const g = new THREE.Group();
    ring.group = g;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const n = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 0.06), std(0xf1f1ef, { roughness: 0.8 }));
      n.position.set(Math.sin(a) * 3.7, 0, Math.cos(a) * 3.7);
      n.rotation.y = a;
      g.add(n);
      reg(n, { attr: 'ring', kind: 'note', idx: i });
      ring.notes.push(n);
      const el = mkLabel('note');
      ring.labels.push({ el, mesh: n, attr: 'ring', ring: true });
    }
    addAttraction('ring', g, new THREE.Vector3(0, 5.8, -15), { radius: 4.6 });
  })();
  function ringSetPosts(arr) {
    ring.posts = arr.slice(0, 12);
    ring.notes.forEach((n, i) => {
      const p = ring.posts[i];
      n.userData.active = !!p;
      n.userData.post = p || null;
      n.material.color.copy(p ? pastel(accentOf(p)) : new THREE.Color(0xeeeeec));
      ring.labels[i].el.textContent = p ? clip(p.title, 12) : '';
    });
  }

  // ───────────── 데이터 ─────────────
  world.setData = (kind, arr) => {
    arr = arr || [];
    if (kind === 'dial') dialSetPosts(arr);
    else if (kind === 'map') mapSetPosts(arr);
    else if (kind === 'ring') ringSetPosts(arr);
    else if (kind === 'slot') { slot.posts = arr.slice(0, 60); slotRoll(); }
  };
  slotRoll();

  // ───────────── 카메라 포커스 ─────────────
  let focusName = 'away', focusOpts = {};
  let camPos = new THREE.Vector3(0, 7, 44), camLook = new THREE.Vector3(0, 0, -4);
  function focusTarget() {
    const a = attractions[focusName];
    if (!a) return { pos: new THREE.Vector3(0, 3, 27), look: new THREE.Vector3(0, 0.5, -4) };
    const vf = camera.fov * DEG;
    const fit = Math.max(a.radius / Math.tan(vf / 2), a.radius / (Math.tan(vf / 2) * Math.max(0.35, camera.aspect))) * 1.7;
    const side = focusOpts.side && camera.aspect > 1.2 ? 3.6 : 0;
    const p = a.base;
    return {
      pos: new THREE.Vector3(p.x - side, p.y + 0.8, p.z + fit),
      look: new THREE.Vector3(p.x - side, p.y - 0.15 - a.radius * 0.1 + a.lookY, p.z),
    };
  }
  world.focus = (name, opts = {}) => {
    focusName = name;
    focusOpts = opts;
    world.handlers.hover?.(null);
    dial.drag = null; ring.drag = null;
  };

  // ───────────── 포인터 ─────────────
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(x, y) {
    ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const list = interactive.filter((o) => o.userData.attr === focusName && o.userData.active !== false);
    return ray.intersectObjects(list, false)[0]?.object || null;
  }
  const openPost = (p) => { if (!p) return; world.pulse(); world.handlers.open?.(p); };
  world.down = (x, y) => {
    const o = pick(x, y);
    if (focusName === 'dial') {
      if (o?.userData.kind === 'hole' && !dial.busy && dial.posts[o.userData.n - 1]) {
        const n = o.userData.n;
        dial.drag = { n, need: needOf(n), last: dialAngle(x, y), x, y, moved: 0 };
        return true;
      }
    } else if (focusName === 'slot') {
      if (o?.userData.kind === 'lever') { pullSlot(); return true; }
    } else if (focusName === 'map') {
      if (o?.userData.kind === 'pin') { ring.drag = { kind: 'pin', post: o.userData.post, x, y, moved: 0 }; return true; }
    } else if (focusName === 'ring') {
      ring.drag = { kind: 'ring', x, last: x, moved: 0, post: o?.userData.post || null };
      return true;
    }
    return false;
  };
  world.move = (x, y) => {
    mouse.x = (x / W) * 2 - 1; mouse.y = -((y / H) * 2 - 1);
    if (dial.drag) {
      const d = dial.drag;
      d.moved = Math.max(d.moved, Math.hypot(x - d.x, y - d.y));
      const a = dialAngle(x, y);
      const delta = normDeg(d.last - a);
      d.last = a;
      dial.rot = clamp(dial.rot + delta, 0, d.need);
      return 'grabbing';
    }
    if (ring.drag) {
      const d = ring.drag;
      d.moved = Math.max(d.moved, Math.abs(x - d.x), Math.abs(y - d.y));
      if (d.kind === 'ring') { ring.vel = (x - d.last) * 0.012; ring.group.rotation.y += ring.vel; d.last = x; }
      return 'grabbing';
    }
    const o = pick(x, y);
    let cur = '';
    let info = null;
    if (o) {
      const k = o.userData.kind;
      if (k === 'hole') { const p = dial.posts[o.userData.n - 1]; if (p) { cur = 'grab'; info = p; } }
      else if (k === 'lever') cur = 'pointer';
      else if (k === 'pin' || k === 'note') { cur = 'pointer'; info = o.userData.post; }
    } else if (focusName === 'ring') cur = 'grab';
    world.handlers.hover?.(info ? { post: info, x, y } : null);
    return cur;
  };
  world.up = (x, y) => {
    if (dial.drag) {
      const d = dial.drag;
      dial.drag = null;
      if (d.moved < 6) return dialAuto(d.n);
      if (dial.rot >= d.need - 10) return dialFinish(d.n);
      dial.busy = true;
      tween(260 + dial.rot * 2, (v) => (dial.rot = v), { from: dial.rot, to: 0, easing: (k) => k, done() { dial.busy = false; } });
      return;
    }
    if (ring.drag) {
      const d = ring.drag;
      ring.drag = null;
      if (d.moved < 6 && d.post) openPost(d.post);
    }
  };
  world.leave = () => { world.handlers.hover?.(null); };
  world.pulse = () => { pulseT = 1; };
  let pulseT = 0;

  world.setAscii = (on) => { world.ascii = !!on; };

  // ───────────── 라벨 ─────────────
  const wp = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  function updateLabels() {
    const all = [...dial.labels, ...map.labels, ...ring.labels];
    for (const l of all) {
      const show = l.attr === focusName;
      if (!show) { if (l.shown) { l.el.style.opacity = 0; l.shown = false; } continue; }
      l.mesh.getWorldPosition(wp);
      let vis = 1;
      if (l.ring) {
        const n = new THREE.Vector3(0, 0, 1).applyQuaternion(l.mesh.getWorldQuaternion(new THREE.Quaternion()));
        camDir.copy(camera.position).sub(wp).normalize();
        vis = clamp((n.dot(camDir) - 0.45) * 3, 0, 1);
        if (!ring.posts[ring.notes.indexOf(l.mesh)]) vis = 0;
      }
      if (l.attr === 'dial' && !dial.posts[dial.plates.indexOf(l.mesh)]) vis = 0.25;
      const s = screenOf(wp);
      l.el.style.opacity = vis;
      l.el.style.transform = `translate(${(s.x + (l.dx || 0)).toFixed(1)}px, ${s.y.toFixed(1)}px) translate(${l.dx ? '0' : '-50%'}, -50%)`;
      l.shown = true;
    }
  }

  // ───────────── 루프 ─────────────
  let t = 0, last = performance.now();
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const amp = reduce ? 0.3 : 1;
  const flap = new THREE.Vector3();

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    stepTweens(now);

    mouse.sx = damp(mouse.sx, mouse.x, 4, dt);
    mouse.sy = damp(mouse.sy, mouse.y, 4, dt);

    const ft = focusTarget();
    camPos.x = damp(camPos.x, ft.pos.x, 2.3, dt);
    camPos.y = damp(camPos.y, ft.pos.y, 2.3, dt);
    camPos.z = damp(camPos.z, ft.pos.z, 2.3, dt);
    camLook.x = damp(camLook.x, ft.look.x, 2.8, dt);
    camLook.y = damp(camLook.y, ft.look.y, 2.8, dt);
    camLook.z = damp(camLook.z, ft.look.z, 2.8, dt);
    camera.position.set(camPos.x + mouse.sx * 0.9 * amp, camPos.y + mouse.sy * 0.5 * amp + Math.sin(t * 0.5) * 0.12 * amp, camPos.z);
    camera.lookAt(camLook);

    pulseT = Math.max(0, pulseT - dt * 3);
    for (const a of Object.values(attractions)) {
      const f = a.name === focusName;
      a.group.position.y = a.base.y + Math.sin(t * 0.8 + a.phase) * 0.17 * amp;
      a.group.rotation.x = a.tiltX + (f ? -mouse.sy * 0.1 : 0) * amp;
      const ry = Math.sin(t * 0.45 + a.phase) * 0.1 * amp + (f ? mouse.sx * 0.2 * amp : 0);
      if (a.name !== 'ring') a.group.rotation.y = ry;
      a.group.scale.setScalar(1 + (f ? pulseT * 0.06 : 0));
    }

    dial.wheel.rotation.z = -dial.rot * DEG;
    dial.swirl.rotation.z = t * 0.5;

    if (!ring.drag || ring.drag.kind !== 'ring') {
      ring.vel = damp(ring.vel, 0, 1.6, dt);
      ring.group.rotation.y += ring.vel + dt * 0.16 * amp;
    }
    slot.reels.forEach((r) => { if (!slot.busy) r.mesh.rotation.y += Math.sin(t + r.mesh.id) * 0.0008; });
    map.pinGroup.children.forEach((c, i) => { if (c.geometry.type === 'SphereGeometry') c.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.06 * amp); });

    cranes.forEach((c) => {
      const a = c.a + t * c.sp;
      const px = Math.cos(a) * c.rx, pz = Math.sin(a) * c.rz - 6, py = c.y + Math.sin(a * 2 + c.ph) * 0.9;
      const nx = Math.cos(a + 0.02) * c.rx, nz = Math.sin(a + 0.02) * c.rz - 6, ny = c.y + Math.sin((a + 0.02) * 2 + c.ph) * 0.9;
      c.m.position.set(px, py, pz);
      c.m.lookAt(nx, ny, nz);
      const f = Math.sin(t * 5 + c.ph) * 0.6 * amp;
      c.m.userData.wl.rotation.z = f;
      c.m.userData.wr.rotation.z = -f;
    });

    for (let i = 0; i < DUST; i++) {
      const d = dustData[i];
      d.y += d.v * dt;
      if (d.y > 11) d.y = -3.2;
      tmpV.set(d.x + Math.sin(t * 0.4 + d.p) * 0.5, d.y, d.z);
      tmpQ.setFromEuler(new THREE.Euler(t * 0.6 + d.p, t * 0.4, 0));
      tmpM.compose(tmpV, tmpQ, tmpS);
      dust.setMatrixAt(i, tmpM);
    }
    dust.instanceMatrix.needsUpdate = true;
    grid.position.z = (t * 0.7) % 3.2;

    cursorLight.position.set(camera.position.x + mouse.sx * 9, camera.position.y + mouse.sy * 5, camera.position.z - 8);
    uniforms.uTime.value = t;

    if (world.ascii) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(quadScene, quadCam);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    updateLabels();
  }

  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(resize, 120); });
  resize();
  requestAnimationFrame(frame);
  return world;
}
