// ASCII 3D 월드 — 화면 전체에 깔리는 배경.
// 색이 있는 3D 오브젝트들이 궤도를 따라 계속 떠다니고, 셀마다 밝기에 맞는 문자(DungGeunMo)로 찍힙니다.
// 초록·핑크 포인트 컬러는 그대로 글자 색이 됩니다. three.js는 CDN에서 동적으로 불러오며, 실패해도 사이트는 동작합니다.
import { prefersReducedMotion } from './util.js';
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let THREE;
const RAMP = ' .:-=+*#%@';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uScene; uniform sampler2D uAtlas;
  uniform vec2 uGrid; uniform float uN; uniform float uTime;
  void main(){
    vec2 g = vUv * uGrid; vec2 cell = floor(g); vec2 f = fract(g);
    vec4 s = texture2D(uScene, (cell + 0.5) / uGrid);
    if (s.a < 0.1) discard;
    vec3 c = s.rgb / max(s.a, 0.001);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    float d = clamp(1.0 - l * 1.1, 0.0, 0.999);
    float n = fract(sin(dot(cell, vec2(12.9898, 78.233)) + floor(uTime * 2.0)) * 43758.5453);
    d = clamp(d + (n - 0.5) * 0.1, 0.0, 0.999);
    float idx = 1.0 + floor(d * (uN - 1.0));
    float a = texture2D(uAtlas, vec2((idx + f.x) / uN, f.y)).r;
    vec3 col = mix(vec3(dot(c, vec3(0.333))), c, 1.5);
    gl_FragColor = vec4(col * 0.92, a * 0.95);
  }`;

function makeAtlas() {
  const gw = 48, gh = 96;
  const cv = document.createElement('canvas');
  cv.width = gw * RAMP.length; cv.height = gh;
  const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${Math.round(gh * 0.8)}px "DungGeunMo", ui-monospace, Menlo, Consolas, monospace`;
  [...RAMP].forEach((ch, i) => x.fillText(ch, i * gw + gw / 2, gh / 2 + gh * 0.04));
  const t = new THREE.CanvasTexture(cv);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}

const STUB = { setShape() {}, setTheme() {}, pulse() {}, resize() {}, ok: false };

export async function createAsciiBg(canvas) {
  try { THREE = await import(/* @vite-ignore */ THREE_URL); } catch (e) { canvas.style.display = 'none'; return STUB; }
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' }); }
  catch (e) { canvas.style.display = 'none'; return STUB; }
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.set(0, 0, 9);
  const holder = new THREE.Group();
  scene.add(holder);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(-4, -2, -3); scene.add(rim);

  const mat = (c, flat) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.05, flatShading: !!flat });
  // 궤도(타원)를 따라 천천히 도는 오브젝트들 — 모두 같은 규칙의 궤도라 배치는 가지런합니다.
  const items = [
    [new THREE.TorusKnotGeometry(0.9, 0.28, 160, 24, 2, 3), GREEN, 0, 5.2, 2.6, 0.10, 0.0, -2, 0.30],
    [new THREE.IcosahedronGeometry(1.1, 1), PINK, 1, 5.8, 2.9, 0.08, 2.1, -3, 0.22],
    [new THREE.TorusGeometry(1.1, 0.34, 20, 64), GREEN, 0, 4.6, 2.2, 0.12, 4.2, -1, 0.34],
    [new THREE.OctahedronGeometry(1.0, 0), PINK, 1, 6.2, 2.4, 0.09, 1.0, -4, 0.28],
    [new THREE.SphereGeometry(0.85, 32, 20), GREEN, 0, 3.8, 1.9, 0.14, 3.1, 0, 0.16],
    [new THREE.TorusGeometry(1.6, 0.16, 16, 80), PINK, 0, 5.0, 2.0, 0.07, 5.3, -2, 0.40],
  ].map(([g, c, flat, ax, ay, sp, ph, z, spin]) => {
    const m = new THREE.Mesh(g, mat(c, flat));
    holder.add(m);
    return { m, ax, ay, sp, ph, z, spin };
  });

  const atlas = makeAtlas();
  const uniforms = {
    uScene: { value: null }, uAtlas: { value: atlas },
    uGrid: { value: new THREE.Vector2(100, 50) }, uN: { value: RAMP.length }, uTime: { value: 0 },
  };
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest: false })));

  let rt = null, W = 1, H = 1, needs = true;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    const cw = W < 640 ? 9 : 11, ch = Math.round(cw * 2);
    const cols = Math.ceil(W / cw), rows = Math.ceil(H / ch);
    uniforms.uGrid.value.set(cols, rows);
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(cols * 2, rows * 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    uniforms.uScene.value = rt.texture;
    camera.aspect = W / H;
    camera.position.z = 9 / Math.min(1, (W / H) * 0.9);
    camera.updateProjectionMatrix();
    needs = true;
  }

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / W) * 2 - 1; mouse.ty = -((e.clientY / H) * 2 - 1); }, { passive: true });
  let scrollY = 0;
  window.addEventListener('scroll', () => (scrollY = window.scrollY), { passive: true });
  let punch = 0;
  const reduce = prefersReducedMotion();
  let last = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (reduce && !needs) return;
    if (now - last < 33 && !needs) return;
    last = now;
    const t = reduce ? 0 : now / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
    items.forEach((o, i) => {
      o.m.position.set(
        Math.cos(t * o.sp + o.ph) * o.ax + mouse.x * (0.6 + i * 0.15),
        Math.sin(t * o.sp * 1.3 + o.ph) * o.ay - scrollY * 0.0016 * (1 + i * 0.1) + mouse.y * 0.5,
        o.z + Math.sin(t * o.sp * 0.7 + o.ph) * 1.6
      );
      o.m.rotation.x = t * o.spin;
      o.m.rotation.y = t * o.spin * 1.3;
      o.m.scale.setScalar(1 + punch * 0.18);
    });
    punch *= 0.9;
    uniforms.uTime.value = t;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(quadScene, quadCam);
    needs = false;
  }

  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(resize, 120); });
  document.fonts?.load('40px "DungGeunMo"').then(() => { const f = makeAtlas(); uniforms.uAtlas.value = f; atlas.dispose(); needs = true; }).catch(() => {});
  resize();
  requestAnimationFrame(frame);
  return { setShape() {}, setTheme() {}, pulse() { punch = 1; }, resize, ok: true };
}
