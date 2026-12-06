// ASCII 3D 배경
// three.js 장면을 저해상도 렌더타깃에 그린 뒤, 셀마다 밝기에 맞는 문자(글리프 아틀라스)를 찍는 풀스크린 셰이더.
// three.js는 CDN에서 동적으로 불러옵니다. (실패해도 사이트는 정상 동작, 배경만 꺼짐)
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
let THREE;
import { prefersReducedMotion } from './util.js';

const RAMP = ' .:-=+*#%@';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uScene;
  uniform sampler2D uAtlas;
  uniform vec2  uGrid;
  uniform float uN;
  uniform float uTime;
  uniform vec3  uLo;
  uniform vec3  uHi;
  void main(){
    vec2 g    = vUv * uGrid;
    vec2 cell = floor(g);
    vec2 f    = fract(g);
    vec2 cuv  = (cell + 0.5) / uGrid;

    vec3 c = texture2D(uScene, cuv).rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    l = clamp(l * 1.15, 0.0, 0.999);

    // 살짝 일렁이는 가장자리 (필름 노이즈 느낌)
    float n = fract(sin(dot(cell, vec2(12.9898, 78.233)) + floor(uTime * 6.0)) * 43758.5453);
    l = clamp(l + (n - 0.5) * 0.06 * step(0.04, l), 0.0, 0.999);

    float idx = floor(l * uN);
    float a = texture2D(uAtlas, vec2((idx + f.x) / uN, f.y)).r;
    a *= step(0.5 / uN, l);

    vec3 col = mix(uLo, uHi, smoothstep(0.1, 0.9, l));
    gl_FragColor = vec4(col, a);
  }
`;

function makeAtlas() {
  const gw = 48;
  const gh = 96;
  const cv = document.createElement('canvas');
  cv.width = gw * RAMP.length;
  cv.height = gh;
  const x = cv.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `700 ${Math.round(gh * 0.74)}px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`;
  [...RAMP].forEach((ch, i) => x.fillText(ch, i * gw + gw / 2, gh / 2 + gh * 0.04));
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

const solid = (color = 0xffffff, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.08, ...extra });

const SHAPES = {
  // 매듭
  knot() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.36, 200, 28, 2, 3), solid()));
    return g;
  },
  // 자이로(다이얼 느낌의 겹링)
  rings() {
    const g = new THREE.Group();
    [1.75, 1.3, 0.85].forEach((r, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 18, 100), solid());
      m.userData.spin = [0.35 + i * 0.28, 0.25 - i * 0.22, 0.12 + i * 0.05];
      g.add(m);
    });
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.34, 28, 18), solid()));
    return g;
  },
  // 소용돌이 (지도/스월 모티프)
  spiral() {
    const pts = [];
    for (let i = 0; i <= 280; i++) {
      const t = i / 280;
      const a = t * Math.PI * 6.2;
      const r = 0.12 + t * 1.75;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, (t - 0.5) * 0.9));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 420, 0.1, 12, false), solid()));
    return g;
  },
  // 면이 보이는 이십면체 (슬롯/메모)
  ico() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), solid(0xffffff, { flatShading: true, roughness: 0.7 })));
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.95, 1),
      new THREE.MeshBasicMaterial({ color: 0xbfbfbf, wireframe: true })
    );
    g.add(wire);
    return g;
  },
};

const STUB = { setShape() {}, setTheme() {}, pulse() {}, resize() {}, ok: false };

export async function createAsciiBg(canvas) {
  try {
    THREE = await import(/* @vite-ignore */ THREE_URL);
  } catch (e) {
    canvas.style.display = 'none';
    return STUB;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
  } catch (e) {
    canvas.style.display = 'none';
    return STUB;
  }
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.set(0, 0, 6);

  const holder = new THREE.Group();
  scene.add(holder);
  scene.add(new THREE.AmbientLight(0xffffff, 0.32));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2.5, 3, 4);
  scene.add(key);
  const mouseLight = new THREE.PointLight(0xffffff, 14, 0, 2);
  mouseLight.position.set(0, 0, 2.6);
  scene.add(mouseLight);

  // 풀스크린 ASCII 패스
  const atlas = makeAtlas();
  const uniforms = {
    uScene: { value: null },
    uAtlas: { value: atlas },
    uGrid: { value: new THREE.Vector2(100, 50) },
    uN: { value: RAMP.length },
    uTime: { value: 0 },
    uLo: { value: new THREE.Color(0x0e4a45) },
    uHi: { value: new THREE.Color(0x3fb3cc) },
  };
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest: false })
    )
  );

  let rt = null;
  let W = 1;
  let H = 1;
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    const cw = W < 640 ? 8 : 10;
    const ch = Math.round(cw * 1.8);
    const cols = Math.ceil(W / cw);
    const rows = Math.ceil(H / ch);
    uniforms.uGrid.value.set(cols, rows);
    rt?.dispose();
    rt = new THREE.WebGLRenderTarget(cols * 2, rows * 2, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    uniforms.uScene.value = rt.texture;
    camera.aspect = W / H;
    camera.position.z = 6 / Math.min(1, (W / H) * 1.05);
    camera.updateProjectionMatrix();
    holder.position.x = W / H > 1.2 ? 0.9 : 0;
    needsFrame = true;
  }

  // 모양 전환
  let current = null;
  let currentName = '';
  let born = 0;
  function setShape(name) {
    if (!SHAPES[name] || name === currentName) return;
    currentName = name;
    if (current) {
      holder.remove(current);
      current.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose?.();
      });
    }
    current = SHAPES[name]();
    current.scale.setScalar(0.01);
    holder.add(current);
    born = performance.now();
    needsFrame = true;
  }

  function setTheme(theme) {
    if (theme === 'dark') {
      uniforms.uLo.value.set(0x2b8a6e);
      uniforms.uHi.value.set(0x9be8d2);
    } else {
      uniforms.uLo.value.set(0x0e4a45);
      uniforms.uHi.value.set(0x3fb3cc);
    }
    needsFrame = true;
  }

  // 입력
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener(
    'pointermove',
    (e) => {
      mouse.tx = (e.clientX / W) * 2 - 1;
      mouse.ty = -((e.clientY / H) * 2 - 1);
    },
    { passive: true }
  );
  let scrollY = 0;
  window.addEventListener('scroll', () => (scrollY = window.scrollY), { passive: true });

  let punch = 0;
  const pulse = () => (punch = 1);

  // 루프
  let needsFrame = true;
  let last = 0;
  const reduce = prefersReducedMotion();
  const halfH = Math.tan((camera.fov * Math.PI) / 360) * 3.4;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (reduce && !needsFrame) return;
    if (now - last < 33 && !needsFrame) return; // ~30fps
    last = now;
    const t = now / 1000;

    mouse.x += (mouse.tx - mouse.x) * 0.06;
    mouse.y += (mouse.ty - mouse.y) * 0.06;

    if (current) {
      const age = Math.min(1, (now - born) / 700);
      const ease = 1 - Math.pow(1 - age, 3);
      const k = ease * (1 + punch * 0.14);
      current.scale.setScalar(Math.max(0.01, k));
      if (!reduce) {
        current.rotation.y = t * 0.28 + mouse.x * 0.9;
        current.rotation.x = Math.sin(t * 0.21) * 0.35 + mouse.y * -0.6 + scrollY * 0.0012;
        current.children.forEach((c) => {
          if (c.userData.spin) {
            c.rotation.x = t * c.userData.spin[0];
            c.rotation.y = t * c.userData.spin[1];
            c.rotation.z = t * c.userData.spin[2];
          }
        });
      }
    }
    punch *= 0.9;

    mouseLight.position.x = mouse.x * halfH * camera.aspect - holder.position.x;
    mouseLight.position.y = mouse.y * halfH;

    uniforms.uTime.value = t;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(quadScene, quadCam);
    needsFrame = false;
  }

  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(resize, 120);
  });

  // 폰트가 로드된 뒤 글리프 아틀라스를 다시 그려서 IBM Plex Mono로 교체
  document.fonts?.load('700 40px "IBM Plex Mono"').then(() => {
    const fresh = makeAtlas();
    uniforms.uAtlas.value = fresh;
    atlas.dispose();
    needsFrame = true;
  }).catch(() => {});

  resize();
  requestAnimationFrame(frame);
  return { setShape, setTheme, pulse, resize, ok: true };
}
