// 홈 상단의 실제 3D 오브젝트 — 광택 있는 초록 코어 + 핑크 링, 위성들이 정확한 궤도로 계속 돕니다.
// 그 옆에 다이얼 · 슬롯머신이 항성(별)처럼 떠다녀요. 별에 마우스를 올리면 그 별만 셀 단위로 아스키아트로 녹아 바뀌고(stars3d.js 쉐이더),
// 누르면 onOpen('dial' | 'slot') 이 불려서 팝업이 열려요. 행성을 누르면 onOpen('excerpt') — 기본 발췌기예요.
import { RAMP, VERT, FRAG, makeAtlas, makeDial, makeSlot } from './stars3d.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;
const KINDS = ['dial', 'slot'];
const NAMES = [['다이얼', '번호로 글 찾기'], ['슬롯', '랜덤 뽑기']];
const R_CORE = 2.0; // 행성(코어+링) 반지름
const R_STAR = 4.1; // 별 모델의 반지름(모델 단위) — 호버 판정·아스키 변환 범위에 써요

export async function createHero(box, { onOpen = () => {} } = {}) {
  const stub = { ok: false, destroy() {}, pulse() {}, setHover() {} };
  let THREE;
  try { THREE = await import(/* @vite-ignore */ THREE_URL); } catch (e) { return stub; }
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false }); } catch (e) { return stub; }
  box.append(canvas);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0, 0, 10);
  // 코어·궤도는 0번 층, 별(다이얼·슬롯)은 1번 층 — 따로 그려서 별만 아스키로 바꿀 수 있어요. 조명은 두 층 다 비춰요.
  const hemi = new THREE.HemisphereLight(0xffffff, 0xe3f3ec, 1.0);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 4, 5);
  const pg = new THREE.PointLight(GREEN, 40, 0, 2); pg.position.set(-4, -1, 3);
  const pp = new THREE.PointLight(PINK, 40, 0, 2); pp.position.set(4, 2, 3);
  const lights = [hemi, key, pg, pp];
  lights.forEach((l) => { l.layers.enable(1); scene.add(l); });

  // 로우폴리: 광택 없이 면이 살짝 보이는 매트한 재질
  const gloss = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...extra });
  const root = new THREE.Group();
  scene.add(root);

  const core = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), gloss(GREEN));
  root.add(core);
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.09, 8, 40), gloss(PINK));
  band.rotation.x = Math.PI / 2;
  core.add(band);

  // 행성(코어+링) 호버 판정용 보이지 않는 구 — 별 층(1)에 둬서 레이캐스트에 잡혀요
  const coreHit = new THREE.Mesh(new THREE.SphereGeometry(R_CORE, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  coreHit.layers.set(1);
  root.add(coreHit);
  let coreMorph = 0;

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

  // ── 떠다니는 별: 다이얼 · 슬롯 ──
  const dial = makeDial(THREE, gloss);
  const slot = makeSlot(THREE, gloss);
  const stars = [dial, slot].map((m, i) => {
    const holder = new THREE.Group(); holder.add(m.group); scene.add(holder);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(R_STAR, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    holder.add(hit);
    holder.traverse((o) => o.layers.set(1));
    return { m, holder, hit, anchor: new THREE.Vector3(), scale: 0.25, ph: i * 2.1, morph: 0, tip: null };
  });
  stars.forEach((s, i) => {
    s.tip = document.createElement('div');
    s.tip.className = 'hero-tip';
    s.tip.setAttribute('aria-hidden', 'true');
    s.tip.innerHTML = `<b>${NAMES[i][0]}</b><small>${NAMES[i][1]}</small>`;
    box.append(s.tip);
  });

  // ── 합성 쉐이더: 배경층 + 별층 → 호버한 별만 아스키 ──
  const atlas = makeAtlas(THREE);
  const uniforms = {
    uBase: { value: null }, uStars: { value: null }, uSmall: { value: null }, uAtlas: { value: atlas },
    uGrid: { value: new THREE.Vector2(80, 30) }, uC0: { value: new THREE.Vector4(0, 0, 0, 0) }, uC1: { value: new THREE.Vector4(0, 0, 0, 0) }, uC2: { value: new THREE.Vector4(0, 0, 0, 0) },
    uN: { value: RAMP.length }, uTime: { value: 0 }, uDark: { value: 0 }, uAspect: { value: 2 },
  };
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthTest: false })));
  document.fonts?.load('40px "DungGeunMo"').then(() => { const a = makeAtlas(THREE); atlas.dispose(); uniforms.uAtlas.value = a; }).catch(() => {});

  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = -((e.clientY / innerHeight) * 2 - 1); };
  addEventListener('pointermove', onMove, { passive: true });

  let W = 1, H = 1, rtBase = null, rtStars = null, rtSmall = null, wide = true;
  const fit = () => {
    W = box.clientWidth || 1; H = box.clientHeight || 1;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    wide = W / H > 1.3;
    root.position.x = wide ? 2.6 : 0;
    root.scale.setScalar(wide ? 1 : 0.78);

    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = visH * camera.aspect;
    const sc = wide ? 0.3 : 0.24;
    stars.forEach((s) => (s.scale = sc));
    const pad = R_STAR * sc + 0.28 + 0.15; // 별 반지름 + 둥둥 흔들리는 폭 + 여유 (화면 밖으로 안 잘리게)
    if (wide) {
      const ax = Math.min(root.position.x + 4.7, visW / 2 - pad);
      stars[0].anchor.set(ax, Math.min(1.5, visH / 2 - pad), 0); stars[1].anchor.set(ax, -Math.min(1.5, visH / 2 - pad), 0);
    } else {
      const ay = -Math.min(1.7, visH / 2 - pad - 0.5);
      stars[0].anchor.set(-visW / 2 + pad, ay, 0); stars[1].anchor.set(visW / 2 - pad, ay, 0);
    }
    stars.forEach((s) => s.holder.position.copy(s.anchor));

    const cw = W < 520 ? 6 : 7, ch = cw * 2;
    const cols = Math.ceil(W / cw), rows = Math.ceil(H / ch);
    uniforms.uGrid.value.set(cols, rows);
    uniforms.uAspect.value = W / H;
    rtBase?.dispose(); rtStars?.dispose(); rtSmall?.dispose();
    const rw = Math.round(W * dpr), rh = Math.round(H * dpr);
    rtBase = new THREE.WebGLRenderTarget(rw, rh, { samples: 4 });
    rtStars = new THREE.WebGLRenderTarget(rw, rh, { samples: 4 });
    rtSmall = new THREE.WebGLRenderTarget(cols * 2, rows * 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    uniforms.uBase.value = rtBase.texture; uniforms.uStars.value = rtStars.texture; uniforms.uSmall.value = rtSmall.texture;
  };
  const ro = new ResizeObserver(fit); ro.observe(box); fit();

  // ── 호버 · 클릭 ──
  const ray = new THREE.Raycaster(); ray.layers.set(1);
  const ndc = new THREE.Vector2();
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [...stars.map((s) => s.hit), coreHit];
    const hit = ray.intersectObjects(targets, false)[0];
    return hit ? targets.indexOf(hit.object) : -1; // 0 다이얼 · 1 슬롯 · 2 행성
  };
  let hov = -1, ptr = 'mouse', hoverFromDom = -1;
  const setHov = (i) => { hov = i; canvas.style.cursor = i >= 0 ? 'pointer' : ''; };
  const onCanvasMove = (e) => { ptr = e.pointerType; if (e.pointerType !== 'touch') setHov(pick(e)); };
  const onCanvasLeave = () => { if (hoverFromDom < 0) setHov(-1); };
  const onCanvasDown = (e) => { ptr = e.pointerType; };
  const onCanvasClick = (e) => {
    const i = pick(e);
    if (i < 0) return;
    if (i === 2) { punch = 1; onOpen('excerpt'); return; } // 행성은 통통 튀고, 기본 발췌기(발췌 이미지 만들기)가 열려요
    if (ptr === 'touch') { setHov(i); setTimeout(() => { if (!dead) { onOpen(KINDS[i]); setHov(-1); } }, 380); }
    else onOpen(KINDS[i]);
  };
  canvas.addEventListener('pointermove', onCanvasMove);
  canvas.addEventListener('pointerleave', onCanvasLeave);
  canvas.addEventListener('pointerdown', onCanvasDown);
  canvas.addEventListener('click', onCanvasClick);

  let visible = true;
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting)); io.observe(box);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, dead = false, punch = 0, prev = performance.now();
  const t0 = prev;
  const v3 = new THREE.Vector3();
  const loop = (now) => {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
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

    // 별: 제자리 근처에서 둥둥 떠다니고, 포인터 쪽으로 살짝 기울어요
    stars.forEach((s, i) => {
      s.holder.position.set(
        s.anchor.x + Math.sin(t * 0.55 + s.ph) * 0.28,
        s.anchor.y + Math.sin(t * 0.85 + s.ph * 1.3) * 0.26,
        s.anchor.z);
      s.holder.scale.setScalar(s.scale * (1 + (hov === i ? 0.06 : 0)));
      s.m.inner.rotation.y = mouse.x * 0.4 + Math.sin(t * 0.5 + s.ph) * 0.18;
      s.m.inner.rotation.x = -mouse.y * 0.25 + Math.sin(t * 0.4 + s.ph) * 0.08;
      s.morph = reduce ? (hov === i ? 1 : 0) : s.morph + ((hov === i ? 1 : 0) - s.morph) * (1 - Math.exp(-dt * (hov === i ? 4.2 : 6)));
      if (s.morph < 0.002) s.morph = 0;
    });
    // 행성: 호버하면 별 층으로 옮겨 그려서 그 부분만 아스키로 녹아요 (평소엔 궤도와 같은 층이라 앞뒤가 정확해요)
    coreMorph = reduce ? (hov === 2 ? 1 : 0) : coreMorph + ((hov === 2 ? 1 : 0) - coreMorph) * (1 - Math.exp(-dt * (hov === 2 ? 4.2 : 6)));
    if (coreMorph < 0.002) coreMorph = 0;
    const coreLayer = coreMorph > 0 ? 1 : 0;
    if (core.layers.mask !== (1 << coreLayer)) core.traverse((o) => o.layers.set(coreLayer));

    // 다이얼: 가끔 원판이 슬쩍 돌아가요 / 슬롯: 릴이 돌고 레버가 당겨져요
    const cyc = t % 6;
    dial.disc.rotation.z = cyc < 1.2 ? -Math.sin((cyc / 1.2) * Math.PI) * 0.7 : 0;
    dial.rim.material.color.setHex(Math.floor(t * 0.7) % 2 ? PINK : GREEN);
    slot.reels.forEach((r, j) => { r.rotation.x = t * (1.4 + j * 0.55) * (hov === 1 ? 2.2 : 1); });
    const lc = (t + 1.5) % 5;
    slot.lever.rotation.x = lc < 0.35 ? (lc / 0.35) * 1.9 : lc < 0.7 ? 1.9 : lc < 1.3 ? 1.9 * (1 - (lc - 0.7) / 0.6) : 0;
    slot.bulbs.forEach((b, j) => { b.material.emissiveIntensity = Math.floor(t * 1.8 + j) % 3 === 0 ? 1.4 : 0.25; });

    // 화면 위 위치(원 영역·이름표) 계산 — 변환은 이 원 안에서만 일어나요
    scene.updateMatrixWorld(true);
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    stars.forEach((s, i) => {
      v3.copy(s.holder.position).project(camera);
      const cx = v3.x * 0.5 + 0.5, cy = v3.y * 0.5 + 0.5;
      const rad = (R_STAR * s.scale * 1.08) / visH;
      (i === 0 ? uniforms.uC0 : uniforms.uC1).value.set(cx, cy, rad, s.morph);
      const above = wide && i === 0; // 넓은 화면: 다이얼 이름표는 위, 슬롯은 아래 — 둘이 겹치지 않게
      const sy = above ? (1 - cy) * H - rad * H - 4 : (1 - cy) * H + rad * H + 4;
      const tx = Math.min(Math.max(cx * W, 56), W - 56); // 이름표가 화면 밖으로 안 잘리게
      s.tip.style.transform = `translate(${tx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, ${above ? '-100%' : '0'})`;
      s.tip.classList.toggle('on', hov === i);
    });
    // 행성 원 영역
    core.getWorldPosition(v3); v3.project(camera);
    uniforms.uC2.value.set(v3.x * 0.5 + 0.5, v3.y * 0.5 + 0.5, (R_CORE * root.scale.x * 1.05) / visH, coreMorph);
    uniforms.uTime.value = t;
    uniforms.uDark.value = document.documentElement.dataset.theme === 'dark' ? 1 : 0;

    camera.layers.set(0); renderer.setRenderTarget(rtBase); renderer.clear(); renderer.render(scene, camera);
    camera.layers.set(1); renderer.setRenderTarget(rtStars); renderer.clear(); renderer.render(scene, camera);
    if (stars[0].morph > 0 || stars[1].morph > 0 || coreMorph > 0) { renderer.setRenderTarget(rtSmall); renderer.clear(); renderer.render(scene, camera); }
    renderer.setRenderTarget(null); renderer.clear(); renderer.render(quadScene, quadCam);
  };
  raf = requestAnimationFrame(loop);

  return {
    ok: true,
    pulse() { punch = 1; },
    setHover(i) { hoverFromDom = i; setHov(i); }, // 키보드 포커스용
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener('pointermove', onMove);
      stars.forEach((s) => s.tip.remove());
      scene.traverse((o) => { o.geometry?.dispose(); const ms = o.material; (Array.isArray(ms) ? ms : ms ? [ms] : []).forEach((x) => { x.map?.dispose(); x.dispose(); }); });
      atlas.dispose(); rtBase?.dispose(); rtStars?.dispose(); rtSmall?.dispose();
      renderer.dispose(); canvas.remove();
    },
  };
}
