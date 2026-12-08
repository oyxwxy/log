// 입장 컨테이너 — 다이얼(왼쪽 구역)과 슬롯(오른쪽 구역)이 로우폴리 3D로 둥둥 떠 있다가,
// 마우스를 올린 구역의 오브젝트만 셀 단위로 아스키아트(DungGeunMo)로 녹아 바뀌어요. 눌러서 입장하는 건 home.js 의 버튼이 맡아요.
// 장면을 한 번 더 작게 그려서(셀당 2×2 픽셀) 셀마다 밝기·색을 읽고, 쉐이더에서 hover 값(0→1)에 따라 셀을 하나씩 문자로 바꿔요.
import { prefersReducedMotion } from './util.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const RAMP = ' .:-=+*#%@';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;
let THREE;

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uScene; uniform sampler2D uSmall; uniform sampler2D uAtlas;
  uniform vec2 uGrid; uniform vec2 uM; uniform float uN; uniform float uTime; uniform float uDark; uniform float uAspect;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 enc(vec3 c){ return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
  void main(){
    vec4 px = texture2D(uScene, vUv);
    vec3 base = px.a > 0.001 ? px.rgb / px.a : vec3(0.0);
    vec4 outc = vec4(enc(base), px.a);

    vec2 g = vUv * uGrid; vec2 cell = floor(g); vec2 f = fract(g);
    vec2 cuv = (cell + 0.5) / uGrid;
    float zone = cuv.x < 0.5 ? 0.0 : 1.0;
    float m = zone < 0.5 ? uM.x : uM.y;
    if (m > 0.001) {
      vec2 ctr = vec2(zone < 0.5 ? 0.25 : 0.75, 0.5);
      float dist = length(vec2((cuv.x - ctr.x) * uAspect, cuv.y - ctr.y)) / 0.9;
      float th = hash(cell) * 0.45 + dist * 0.85;      // 가운데에서 바깥으로, 셀마다 조금씩 어긋나게 번져요
      float lim = m * 1.45;
      if (th < lim) {
        vec4 s = texture2D(uSmall, cuv);
        if (s.a < 0.12) { outc = vec4(0.0); }
        else {
          vec3 c = s.rgb / s.a;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          float d = clamp(1.0 - l * 0.95, 0.0, 0.999);
          d = clamp(d * 0.65 + 0.35, 0.0, 0.999);       // 밝은 면에도 글자가 보이게 바닥값을 둬요
          float fresh = step(lim - th, 0.28) * step(m, 0.97); // 막 바뀐 셀은 글자가 지글거려요
          float rnd = hash(cell + floor(uTime * 14.0));
          float dd = mix(d, rnd, fresh);
          float idx = 1.0 + floor(dd * (uN - 1.0));
          float a = texture2D(uAtlas, vec2((idx + f.x) / uN, f.y)).r;
          vec3 ink = enc(c);
          ink = mix(ink * 0.55, ink, uDark);
          outc = vec4(ink, clamp(a * 1.3, 0.0, 1.0) * s.a);
        }
      }
    }
    gl_FragColor = outc;
  }`;

function makeAtlas(T) {
  const gw = 48, gh = 96;
  const cv = document.createElement('canvas');
  cv.width = gw * RAMP.length; cv.height = gh;
  const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${Math.round(gh * 0.8)}px "DungGeunMo", "Malgun Gothic", sans-serif`;
  [...RAMP].forEach((ch, i) => x.fillText(ch, i * gw + gw / 2, gh / 2 + gh * 0.04));
  const t = new T.CanvasTexture(cv);
  t.minFilter = t.magFilter = T.LinearFilter; t.generateMipmaps = false;
  return t;
}

function canvasTex(T, w, hh, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  draw(cv.getContext('2d'), w, hh);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const easeIn = (v, target, dt, k) => v + (target - v) * (1 - Math.exp(-dt * k));

export async function createGate(stage) {
  const stub = { ok: false, setHover() {}, destroy() {} };
  let T;
  try { T = THREE ||= await import(/* @vite-ignore */ THREE_URL); } catch (e) { return stub; }
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { return stub; }
  renderer.setClearColor(0x000000, 0);
  stage.prepend(canvas);
  try { await Promise.race([document.fonts.load('40px "DungGeunMo"'), new Promise((r) => setTimeout(r, 1600))]); } catch (e) { /* noop */ }

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.1, 80);
  camera.position.set(0, 0, 14);
  scene.add(new T.HemisphereLight(0xffffff, 0xe3f3ec, 1.0));
  const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 6); scene.add(key);
  const pg = new T.PointLight(GREEN, 40, 0, 2); pg.position.set(-5, -1, 5); scene.add(pg);
  const pp = new T.PointLight(PINK, 40, 0, 2); pp.position.set(5, 2, 5); scene.add(pp);
  const gloss = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...o });

  /* ───── 왼쪽 구역: 다이얼 ───── */
  const dialG = new T.Group(); scene.add(dialG);
  const dialIn = new T.Group(); dialG.add(dialIn);
  const R_DISC = 3.0, R_HOLE = 0.46, R_RING = 2.15, STOP = -Math.PI / 3, STEP = Math.PI / 6;
  const holeAng = (k) => STOP + (k + 1) * STEP;
  const dBase = new T.Mesh(new T.CylinderGeometry(3.45, 3.45, 0.5, 30), gloss(0xf2f5f3));
  dBase.rotation.x = Math.PI / 2; dBase.position.z = -0.55; dialIn.add(dBase);
  const dBack = new T.Mesh(new T.CircleGeometry(R_DISC, 48), new T.MeshBasicMaterial({
    map: canvasTex(T, 512, 512, (g) => {
      g.fillStyle = '#eef3f0'; g.fillRect(0, 0, 512, 512);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '56px "DungGeunMo", "Malgun Gothic", sans-serif';
      for (let k = 0; k < 10; k++) {
        const a = holeAng(k);
        g.fillStyle = k % 2 ? '#d6246f' : '#0b8f55';
        g.fillText(String((k + 1) % 10), 256 + Math.cos(a) * (R_RING / R_DISC) * 256, 256 - Math.sin(a) * (R_RING / R_DISC) * 256 + 3);
      }
    }),
  }));
  dBack.position.z = -0.28; dialIn.add(dBack);
  const sh = new T.Shape(); sh.absarc(0, 0, R_DISC, 0, Math.PI * 2, false);
  for (let k = 0; k < 10; k++) {
    const hp = new T.Path();
    hp.absarc(Math.cos(holeAng(k)) * R_RING, Math.sin(holeAng(k)) * R_RING, R_HOLE, 0, Math.PI * 2, true);
    sh.holes.push(hp);
  }
  const disc = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 14 }), gloss(0xdfe8e3));
  disc.position.z = -0.1; dialIn.add(disc);
  const cap = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.2, 20), gloss(GREEN));
  cap.rotation.x = Math.PI / 2; cap.position.z = 0.24; dialIn.add(cap);
  const stopper = new T.Mesh(new T.BoxGeometry(0.55, 0.16, 0.4), gloss(PINK));
  stopper.position.set(Math.cos(STOP) * 3.1, Math.sin(STOP) * 3.1, 0.1); stopper.rotation.z = STOP; dialIn.add(stopper);
  const rim = new T.Mesh(new T.TorusGeometry(3.3, 0.04, 6, 40), new T.MeshBasicMaterial({ color: GREEN }));
  rim.position.z = 0.05; dialIn.add(rim);

  /* ───── 오른쪽 구역: 슬롯머신 ───── */
  const slotG = new T.Group(); scene.add(slotG);
  const slotIn = new T.Group(); slotG.add(slotIn);
  const sw = 2.2, shh = 2.7, sr = 0.6;
  const ss = new T.Shape();
  ss.moveTo(-sw + sr, -shh); ss.lineTo(sw - sr, -shh); ss.quadraticCurveTo(sw, -shh, sw, -shh + sr); ss.lineTo(sw, shh - sr); ss.quadraticCurveTo(sw, shh, sw - sr, shh);
  ss.lineTo(-sw + sr, shh); ss.quadraticCurveTo(-sw, shh, -sw, shh - sr); ss.lineTo(-sw, -shh + sr); ss.quadraticCurveTo(-sw, -shh, -sw + sr, -shh);
  const bodyGeo = new T.ExtrudeGeometry(ss, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 5 });
  bodyGeo.translate(0, 0, -0.7);
  const sBody = new T.Mesh(bodyGeo, gloss(0xf4f7f5)); sBody.position.y = -0.2; slotIn.add(sBody);
  const dome = new T.Mesh(new T.SphereGeometry(2.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), gloss(GREEN));
  dome.scale.z = 0.75; dome.position.y = 2.45; slotIn.add(dome);
  const bulbs = [];
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), new T.MeshStandardMaterial({ color: 0xffffff, emissive: i % 2 ? PINK : GREEN, emissiveIntensity: 0.6 }));
    m.position.set(-1.6 + i * 0.4, 2.0, 0.9); slotIn.add(m); bulbs.push(m);
  }
  const win = new T.Mesh(new T.BoxGeometry(3.7, 1.75, 0.1), new T.MeshStandardMaterial({ color: 0x14201b, roughness: 0.6 }));
  win.position.set(0, 0.35, 0.85); slotIn.add(win);
  const frameM = gloss(PINK);
  [[0, 1.3, 3.95, 0.14], [0, -0.6, 3.95, 0.14]].forEach(([x, y, fw, fh]) => { const f = new T.Mesh(new T.BoxGeometry(fw, fh, 0.4), frameM); f.position.set(x, y, 1.0); slotIn.add(f); });
  [-1.92, 1.92].forEach((x) => { const f = new T.Mesh(new T.BoxGeometry(0.14, 1.9, 0.4), frameM); f.position.set(x, 0.35, 1.0); slotIn.add(f); });
  const GLYPHS = ['7', '♥', '★', '◆', '▲', '7', '♥', '★'];
  const reelTex = canvasTex(T, 512, 128, (g, W, Hh) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '72px "DungGeunMo", "Malgun Gothic", sans-serif';
    GLYPHS.forEach((ch, i) => { g.fillStyle = i % 2 ? '#d6246f' : '#0b8f55'; g.fillText(ch, i * 64 + 32, Hh / 2 + 4); });
  });
  const reels = [];
  for (let k = 0; k < 3; k++) {
    const r = new T.Mesh(new T.CylinderGeometry(0.82, 0.82, 1.05, 16), new T.MeshStandardMaterial({ map: reelTex, roughness: 0.5 }));
    r.rotation.z = Math.PI / 2; r.position.set((k - 1) * 1.15, 0.35, 0.55);
    slotIn.add(r); reels.push(r);
  }
  const lever = new T.Group(); lever.position.set(2.65, 0.4, 0.2); slotIn.add(lever);
  const arm = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 1.7, 8), new T.MeshStandardMaterial({ color: 0xcfd6d2, metalness: 0.2, roughness: 0.6, flatShading: true }));
  arm.position.y = 0.85; lever.add(arm);
  const ball = new T.Mesh(new T.SphereGeometry(0.3, 12, 8), gloss(PINK)); ball.position.y = 1.75; lever.add(ball);

  /* ───── 쉐이더 합성 ───── */
  const atlas = makeAtlas(T);
  const uniforms = {
    uScene: { value: null }, uSmall: { value: null }, uAtlas: { value: atlas },
    uGrid: { value: new T.Vector2(80, 20) }, uM: { value: new T.Vector2(0, 0) }, uN: { value: RAMP.length },
    uTime: { value: 0 }, uDark: { value: 0 }, uAspect: { value: 2 },
  };
  const quadScene = new T.Scene();
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest: false })));

  let rtFull = null, rtSmall = null, W = 1, Hh = 1, visW = 1, visH = 1;
  function fit() {
    W = stage.clientWidth || 1; Hh = stage.clientHeight || 1;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, Hh, false);
    const cw = W < 520 ? 6 : 8, ch = cw * 2;
    const cols = Math.ceil(W / cw), rows = Math.ceil(Hh / ch);
    uniforms.uGrid.value.set(cols, rows);
    uniforms.uAspect.value = W / Hh;
    rtFull?.dispose(); rtSmall?.dispose();
    rtFull = new T.WebGLRenderTarget(Math.round(W * dpr), Math.round(Hh * dpr), { samples: 4 });
    rtSmall = new T.WebGLRenderTarget(cols * 2, rows * 2, { minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    uniforms.uScene.value = rtFull.texture; uniforms.uSmall.value = rtSmall.texture;
    camera.aspect = W / Hh; camera.updateProjectionMatrix();
    visH = 2 * camera.position.z * Math.tan(T.MathUtils.degToRad(camera.fov / 2)); visW = visH * camera.aspect;
    const size = Math.min(visH * 0.8, (visW / 2) * 0.88);
    dialG.position.x = -visW / 4; slotG.position.x = visW / 4;
    dialG.scale.setScalar(size / 7.0); slotG.scale.setScalar(size / 8.0);
  }
  const ro = new ResizeObserver(fit); ro.observe(stage); fit();
  document.fonts?.load('40px "DungGeunMo"').then(() => { const a = makeAtlas(T); uniforms.uAtlas.value = a; atlas.dispose(); }).catch(() => {});

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => {
    const r = stage.getBoundingClientRect();
    mouse.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.4, 1.4);
    mouse.ty = clamp(-(((e.clientY - r.top) / r.height) * 2 - 1), -1.4, 1.4);
  };
  addEventListener('pointermove', onMove, { passive: true });
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

  const reduce = prefersReducedMotion();
  let hov = -1, m0 = 0, m1 = 0, raf = 0, dead = false, visible = true;
  const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting)); io.observe(stage);
  let prev = performance.now();
  const t0 = prev;
  const loop = (now) => {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (!visible || document.hidden) return;
    const t = reduce ? 0 : (now - t0) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.07; mouse.y += (mouse.ty - mouse.y) * 0.07;
    m0 = reduce ? (hov === 0 ? 1 : 0) : easeIn(m0, hov === 0 ? 1 : 0, dt, hov === 0 ? 4.2 : 6);
    m1 = reduce ? (hov === 1 ? 1 : 0) : easeIn(m1, hov === 1 ? 1 : 0, dt, hov === 1 ? 4.2 : 6);
    if (m0 < 0.002) m0 = 0; if (m1 < 0.002) m1 = 0;

    // 다이얼: 둥둥 떠서 포인터 쪽으로 기울고, 가끔 원판이 슬쩍 돌아가요
    const dz = mouse.x - -0.5, sz = mouse.x - 0.5;
    dialIn.rotation.y = clamp(dz, -1, 1) * 0.4 + Math.sin(t * 0.5) * 0.08;
    dialIn.rotation.x = -mouse.y * 0.25 + Math.sin(t * 0.4) * 0.05;
    dialG.position.y = Math.sin(t * 0.9) * 0.18;
    const cyc = t % 6;
    disc.rotation.z = cyc < 1.2 ? -Math.sin((cyc / 1.2) * Math.PI) * 0.7 : 0;
    rim.material.color.setHex(Math.floor(t * 0.7) % 2 ? PINK : GREEN);

    // 슬롯: 릴이 계속 돌고, 레버가 주기적으로 당겨져요
    slotIn.rotation.y = clamp(sz, -1, 1) * 0.35 + Math.sin(t * 0.5 + 1) * 0.08;
    slotIn.rotation.x = -mouse.y * 0.18;
    slotG.position.y = Math.sin(t * 0.9 + 1.4) * 0.16;
    reels.forEach((r, k) => { r.rotation.x = t * (1.4 + k * 0.55) * (hov === 1 ? 2.2 : 1); });
    const lc = (t + 1.5) % 5;
    lever.rotation.x = lc < 0.35 ? (lc / 0.35) * 1.9 : lc < 0.7 ? 1.9 : lc < 1.3 ? 1.9 * (1 - (lc - 0.7) / 0.6) : 0;
    bulbs.forEach((b, i) => { b.material.emissiveIntensity = Math.floor(t * 1.8 + i) % 3 === 0 ? 1.4 : 0.25; });

    uniforms.uM.value.set(m0, m1);
    uniforms.uTime.value = t;
    uniforms.uDark.value = document.documentElement.dataset.theme === 'dark' ? 1 : 0;

    renderer.setRenderTarget(rtFull); renderer.clear(); renderer.render(scene, camera);
    if (m0 > 0 || m1 > 0) { renderer.setRenderTarget(rtSmall); renderer.clear(); renderer.render(scene, camera); }
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(quadScene, quadCam);
  };
  raf = requestAnimationFrame(loop);

  return {
    ok: true,
    setHover(i) { hov = i; },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener('pointermove', onMove);
      scene.traverse((o) => { o.geometry?.dispose(); const ms = o.material; (Array.isArray(ms) ? ms : ms ? [ms] : []).forEach((x) => { x.map?.dispose(); x.dispose(); }); });
      atlas.dispose(); rtFull?.dispose(); rtSmall?.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
