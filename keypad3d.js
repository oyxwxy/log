// 3D 숫자 키패드 — 글 비밀번호는 숫자만 쓰고, 이 키패드를 눌러서 입력해요.
// · 로우폴리 키 12개(1~9, ←, 0, 확인/전체지움). 마우스를 올리면 키가 떠오르고, 누르면 눌려 들어가요.
// · 키보드의 숫자·Backspace·Enter 도 같이 먹어요. 3D를 켤 수 없는 기기에서는 평면 버튼 키패드로 바뀌어요.
// · pinPad({ mode:'set' })    → 비밀번호를 정할 때 (MIN_PW~MAX_PW 자리, 값은 .value 로 읽어요)
//   pinPad({ mode:'unlock', onSubmit(pin) }) → 잠긴 글을 열 때 (확인 키를 누르면 onSubmit, 던지면 흔들리며 다시 입력)
// · 에디터 3단계처럼 화면에서 뺐다 넣는 곳에서도 쓸 수 있게, 화면에서 사라지면 WebGL 을 놓았다가 돌아오면 다시 켜요.
import { h } from './util.js';
import { MIN_PW, MAX_PW } from './lock.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;
const LAYOUT = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];
const P = 1.16; // 키 간격

let THREE;
const loadThree = async () => (THREE ||= await import(/* @vite-ignore */ THREE_URL));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

async function fontsReady() {
  try { await Promise.race([document.fonts.load('84px "DungGeunMo"'), sleep(1500)]); } catch (e) { /* 폰트 없이도 진행 */ }
}

function rrect(T, w, hh, r) {
  const s = new T.Shape();
  const x = -w / 2, y = -hh / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + hh - r); s.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
  s.lineTo(x + r, y + hh); s.quadraticCurveTo(x, y + hh, x, y + hh - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function faceTex(T, text, color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${text.length > 1 ? 44 : 88}px "DungGeunMo", "Malgun Gothic", sans-serif`;
  g.fillText(text, 64, 70);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const labelOf = (id, mode) => (id === 'back' ? '←' : id === 'ok' ? (mode === 'set' ? 'CLR' : 'OK') : id);
const keyOf = (id, mode) => (id === 'ok' && mode === 'set' ? 'clr' : id);

export function pinPad({ mode = 'unlock', min = mode === 'set' ? MIN_PW : 4, max = MAX_PW, onSubmit = null, onChange = null } = {}) {
  let val = '', busy = false, dead = false, shake = 0;
  let gl = null, mounting = false, lostSince = 0;

  const dots = h('div', { class: 'pin-dots', role: 'status', 'aria-live': 'polite' });
  const msg = h('small', { class: 'pin-msg', 'aria-live': 'polite' });
  const note = h('small', { class: 'hint pin-note' });
  const stage = h('div', { class: 'pin-stage' });
  const flatKeys = h('div', { class: 'pin-keys' },
    ...LAYOUT.map((id) => h('button', { type: 'button', class: 'pin-key', 'data-key': id, 'aria-label': id === 'back' ? '한 자리 지우기' : id === 'ok' ? (mode === 'set' ? '모두 지우기' : '열기') : id, onClick() { press(keyOf(id, mode)); } }, labelOf(id, mode))));

  const root = h('div', {
    class: 'pinpad', tabindex: '0', role: 'group', 'aria-label': '숫자 키패드',
    onKeydown(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); gl?.tap(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); press('back'); gl?.tap('back'); }
      else if (e.key === 'Enter' && mode === 'unlock') { e.preventDefault(); press('ok'); gl?.tap('ok'); }
      else if (e.key === 'Escape' && val) { e.preventDefault(); press('clr'); }
    },
  }, dots, msg, stage, flatKeys, mode === 'set' ? note : null);

  const paintDots = () => {
    const n = clamp(Math.max(min, val.length), 1, max);
    dots.replaceChildren(...Array.from({ length: n }, (_, i) => h('i', { class: i < val.length ? 'on' : '' }, i < val.length ? '●' : '○')));
    dots.setAttribute('aria-label', `${val.length}자리 입력됨`);
  };
  const err = (t) => { msg.textContent = t; shake = 1; };
  paintDots();

  function press(key) {
    if (busy || dead) return;
    if (/^\d$/.test(key)) {
      if (val.length >= max) return err(`숫자는 최대 ${max}자리예요.`);
      val += key;
    } else if (key === 'back') val = val.slice(0, -1);
    else if (key === 'clr') val = '';
    else if (key === 'ok') return submit();
    msg.textContent = '';
    paintDots();
    onChange?.(val);
  }

  async function submit() {
    if (busy || !onSubmit) return;
    if (val.length < min) return err(`숫자를 ${min}자리 이상 눌러 주세요.`);
    busy = true; root.classList.add('busy'); msg.textContent = '';
    try { await onSubmit(val); }
    catch (x) {
      err(x?.code === 'app/bad-password' ? '비밀번호가 맞지 않아요.' : (x?.message || '열지 못했어요.'));
      val = ''; paintDots();
    } finally { busy = false; root.classList.remove('busy'); }
  }

  // ── 3D ──
  async function mount() {
    if (gl || mounting || dead) return;
    mounting = true;
    let T;
    try { T = await loadThree(); } catch (e) { mounting = false; root.classList.add('flat'); return; }
    await fontsReady();
    if (dead || !stage.isConnected) { mounting = false; return; }
    const canvas = document.createElement('canvas');
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { mounting = false; root.classList.add('flat'); return; }
    renderer.setClearColor(0x000000, 0);
    stage.append(canvas);

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 0.1, 60);
    scene.add(new T.HemisphereLight(0xffffff, 0xe3f3ec, 1.0));
    const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 6); scene.add(key);
    const pg = new T.PointLight(GREEN, 36, 0, 2); pg.position.set(-5, -1, 4); scene.add(pg);
    const pp = new T.PointLight(PINK, 36, 0, 2); pp.position.set(5, 2, 4); scene.add(pp);

    const pad = new T.Group(); scene.add(pad);
    const matte = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...o });
    const ex = { bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1, curveSegments: 3 };

    const baseW = 3 * P + 0.5, baseH = 4 * P + 0.5;
    const base = new T.Mesh(new T.ExtrudeGeometry(rrect(T, baseW, baseH, 0.5), { depth: 0.3, ...ex }), matte(0xdfe8e3));
    base.position.z = -0.42; pad.add(base);
    const edge = new T.Mesh(new T.ExtrudeGeometry(rrect(T, baseW + 0.16, baseH + 0.16, 0.56), { depth: 0.08, ...ex }), matte(GREEN));
    edge.position.z = -0.52; pad.add(edge);

    const keyGeo = new T.ExtrudeGeometry(rrect(T, 1, 1, 0.24), { depth: 0.3, ...ex });
    const faceGeo = new T.PlaneGeometry(0.8, 0.8);
    const keys = LAYOUT.map((id, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const special = id === 'back' || id === 'ok';
      const mat = matte(id === 'ok' ? 0xdff7ea : id === 'back' ? 0xffe3ef : 0xf6f8f7);
      const m = new T.Mesh(keyGeo, mat);
      m.position.set((col - 1) * P, (1.5 - row) * P, 0);
      const ink = special ? (id === 'ok' ? '#0b8f55' : '#d6246f') : i % 2 ? '#d6246f' : '#0b8f55';
      const face = new T.Mesh(faceGeo, new T.MeshBasicMaterial({ map: faceTex(T, labelOf(id, mode), ink), transparent: true }));
      face.position.z = 0.365;
      m.add(face);
      m.userData = { i, id, hover: 0, press: 0, z: 0, ph: i * 0.55 };
      face.userData = m.userData;
      pad.add(m);
      return m;
    });

    const ray = new T.Raycaster();
    const ndc = new T.Vector2();
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let hover = -1;
    const aim = (e) => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(keys, true)[0] || null;
    };
    const onWinMove = (e) => { mouse.tx = (e.clientX / innerWidth) * 2 - 1; mouse.ty = -((e.clientY / innerHeight) * 2 - 1); };
    const onMove = (e) => { const hit = aim(e); hover = hit && e.pointerType !== 'touch' ? hit.object.userData.i : -1; canvas.style.cursor = hover >= 0 ? 'pointer' : ''; };
    const onLeave = () => { hover = -1; canvas.style.cursor = ''; };
    const onDown = (e) => {
      const hit = aim(e);
      if (!hit) return;
      e.preventDefault();
      const d = hit.object.userData;
      d.press = 1;
      press(keyOf(d.id, mode));
      root.focus({ preventScroll: true });
    };
    addEventListener('pointermove', onWinMove, { passive: true });
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    canvas.addEventListener('pointerdown', onDown);

    const fit = () => {
      const W = stage.clientWidth || 1, Hh = stage.clientHeight || 1;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(W, Hh, false);
      camera.aspect = W / Hh; camera.updateProjectionMatrix();
      const th = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      camera.position.set(0, 0, Math.max(4.7 / 2 / (th * camera.aspect), 5.9 / 2 / th));
      camera.lookAt(0, 0, 0);
    };
    const ro = new ResizeObserver(fit); ro.observe(stage); fit();

    let visible = true;
    const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting)); io.observe(stage);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, prev = performance.now(), stopped = false;
    const t0 = prev;
    const loop = (now) => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      if (!visible || document.hidden || !stage.isConnected) return;
      const t = reduce ? 0 : (now - t0) / 1000;
      mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
      const k = Math.min(1, dt * 14);
      keys.forEach((m) => {
        const d = m.userData;
        d.hover += ((hover === d.i ? 1 : 0) - d.hover) * k;
        d.press *= Math.max(0, 1 - dt * 9);
        d.z += ((d.hover * 0.14 - d.press * 0.2 + Math.sin(t * 1.1 + d.ph) * 0.018) - d.z) * k;
        m.position.z = d.z;
        m.material.emissive.setHex(d.id === 'back' ? PINK : GREEN);
        m.material.emissiveIntensity = d.hover * 0.22 + d.press * 0.5;
      });
      shake *= Math.max(0, 1 - dt * 3.2);
      pad.rotation.y = mouse.x * 0.22 + Math.sin(t * 0.6) * 0.05;
      pad.rotation.x = -mouse.y * 0.16 + Math.sin(t * 0.5) * 0.04;
      pad.position.x = Math.sin(t * 46) * shake * 0.12;
      pad.position.y = Math.sin(t * 0.9) * 0.07;
      edge.material.color.setHex(shake > 0.2 ? PINK : GREEN);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    root.classList.remove('flat');
    gl = {
      tap(id) { const m = keys.find((x) => x.userData.id === id); if (m) m.userData.press = 1; },
      destroy() {
        stopped = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
        removeEventListener('pointermove', onWinMove);
        scene.traverse((o) => { o.geometry?.dispose(); const ms = o.material; (Array.isArray(ms) ? ms : ms ? [ms] : []).forEach((x) => { x.map?.dispose(); x.dispose(); }); });
        renderer.dispose(); canvas.remove();
      },
    };
    mounting = false;
  }

  // 화면에 붙어 있으면 켜고, 4초 넘게 빠져 있으면 WebGL 을 놓아요(돌아오면 다시 켜져요)
  const tick = () => {
    if (dead) return;
    if (stage.isConnected) {
      lostSince = 0;
      if (!gl && !mounting && !root.classList.contains('flat')) mount();
    } else if (gl) {
      lostSince ||= Date.now();
      if (Date.now() - lostSince > 4000) { gl.destroy(); gl = null; lostSince = 0; }
    }
  };
  const life = setInterval(tick, 800);
  setTimeout(tick, 0);

  return {
    el: root,
    get value() { return val; },
    clear() { val = ''; msg.textContent = ''; paintDots(); onChange?.(val); },
    focus() { root.focus({ preventScroll: true }); },
    setNote(t) { note.textContent = t || ''; },
    destroy() { dead = true; clearInterval(life); gl?.destroy(); gl = null; },
  };
}

/** 잠긴 글 열기 화면: 3D 키패드 + (예전 글용) 문자 비밀번호 입력. attempt(pw) 는 틀리면 throw 해요. */
export function unlockPanel({ attempt }) {
  const pad = pinPad({ mode: 'unlock', onSubmit: attempt });
  const txt = h('input', { type: 'password', class: 'pw-in', placeholder: '예전 비밀번호', autocomplete: 'off', 'aria-label': '문자 비밀번호' });
  const txtErr = h('small', { class: 'pw-err' });
  const alt = h('form', {
    class: 'pin-alt-form', hidden: true,
    async onSubmit(e) {
      e.preventDefault();
      if (!txt.value) return;
      try { await attempt(txt.value); }
      catch (x) { txtErr.textContent = x?.code === 'app/bad-password' ? '비밀번호가 맞지 않아요.' : (x?.message || '열지 못했어요.'); txt.select(); }
    },
  }, h('div', { class: 'row-c' }, txt, h('button', { class: 'btn', type: 'submit' }, '열기')), txtErr);
  const toggle = h('button', { type: 'button', class: 'pin-alt', onClick() { alt.hidden = !alt.hidden; if (!alt.hidden) txt.focus(); } }, '숫자가 아닌 예전 비밀번호예요');
  return { el: h('div', { class: 'pin-unlock' }, pad.el, toggle, alt), focus: pad.focus, destroy: pad.destroy };
}
