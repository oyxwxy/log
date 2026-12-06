// 홈 상단의 실제 3D 오브젝트 — 광택 있는 초록 코어 + 핑크 링, 위성들이 정확한 궤도로 계속 돕니다.
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;

export async function createHero(box) {
  let THREE;
  try { THREE = await import(/* @vite-ignore */ THREE_URL); } catch (e) { return { destroy() {}, pulse() {} }; }
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { return { destroy() {}, pulse() {} }; }
  box.append(canvas);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0, 0, 10);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe3f3ec, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 4, 5); scene.add(key);
  const pg = new THREE.PointLight(GREEN, 40, 0, 2); pg.position.set(-4, -1, 3); scene.add(pg);
  const pp = new THREE.PointLight(PINK, 40, 0, 2); pp.position.set(4, 2, 3); scene.add(pp);

  // 로우폴리: 광택 없이 면이 살짝 보이는 매트한 재질
  const gloss = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...extra });
  const root = new THREE.Group();
  scene.add(root);

  const core = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), gloss(GREEN));
  root.add(core);
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.09, 8, 40), gloss(PINK));
  band.rotation.x = Math.PI / 2;
  core.add(band);

  // 궤도 3개: 0° / +60° / -60° 로 대칭 배치 (삐뚤게 흩뿌리지 않음)
  const tilts = [0, Math.PI / 3, -Math.PI / 3];
  const sats = [
    [new THREE.IcosahedronGeometry(0.34, 1), PINK, true],
    [new THREE.OctahedronGeometry(0.36, 0), GREEN, true],
    [new THREE.SphereGeometry(0.28, 12, 8), PINK, true],
  ];
  const orbits = tilts.map((tilt, i) => {
    const tiltG = new THREE.Group(); tiltG.rotation.x = tilt; root.add(tiltG);
    const spinG = new THREE.Group(); tiltG.add(spinG);
    const R = 2.7 + i * 0.55;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 8, 160), new THREE.MeshBasicMaterial({ color: 0xc9d3ce }));
    tiltG.add(ring);
    const [g, c, flat] = sats[i];
    const sat = new THREE.Mesh(g, gloss(c, { flatShading: flat }));
    sat.position.x = R; spinG.add(sat);
    return { spinG, sat, speed: 0.55 - i * 0.12 };
  });

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = -((e.clientY / innerHeight) * 2 - 1); };
  addEventListener('pointermove', onMove, { passive: true });

  let W = 1, H = 1;
  const fit = () => {
    W = box.clientWidth || 1; H = box.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    root.position.x = W / H > 1.3 ? 2.6 : 0;
    root.scale.setScalar(W / H > 1.3 ? 1 : 0.78);
  };
  const ro = new ResizeObserver(fit); ro.observe(box); fit();

  let visible = true;
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting)); io.observe(box);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, dead = false, punch = 0;
  const t0 = performance.now();
  const loop = (now) => {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    const t = reduce ? 0 : (now - t0) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
    core.rotation.y = t * 0.35;
    core.position.y = Math.sin(t * 0.9) * 0.18;
    root.rotation.y = mouse.x * 0.55;
    root.rotation.x = -mouse.y * 0.3;
    orbits.forEach((o, i) => {
      o.spinG.rotation.z = t * o.speed * (i % 2 ? -1 : 1);
      o.sat.rotation.x = t * 1.2; o.sat.rotation.y = t * 0.9;
    });
    band.rotation.z = t * 0.5;
    const k = 1 + punch * 0.12; core.scale.setScalar(k); punch *= 0.9;
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return {
    pulse() { punch = 1; },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener('pointermove', onMove);
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      renderer.dispose(); canvas.remove();
    },
  };
}
