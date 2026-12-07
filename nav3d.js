// 홈의 3D 둘러보기 4종 — 다이얼 · 슬롯머신 · 지도 · 메모.
// 전부 three.js 실제 3D 모델이고, 가만히 있지 않고 계속 움직이며(부유·기울기·점멸), 누르거나 끌어서 글을 엽니다.
import { h, clip, excerpt } from './util.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
export const GREEN = '#1fd17f';
export const PINK = '#ff4f9a';
export const PAGE = { dial: 10, map: 8, memo: 12, slot: 30 };

const hashOf = (str) => [...String(str)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const accentOf = (p) => p.accent || (hashOf(p.authorName || '') % 2 ? PINK : GREEN);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const tint = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const m = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`;
};

let THREE;
const loadThree = async () => (THREE ||= await import(/* @vite-ignore */ THREE_URL));
async function fontsReady() {
  try {
    await Promise.race([
      Promise.all([document.fonts.load('32px "DungGeunMo"'), document.fonts.load('600 32px "Pretendard"'), document.fonts.load('700 32px "GmarketSans"')]),
      sleep(1800),
    ]);
  } catch (e) { /* 폰트 없이도 진행 */ }
}

function wrap(g, text, maxW, maxLines) {
  const lines = [];
  let cur = '';
  const chars = [...String(text)];
  let used = 0;
  for (const ch of chars) {
    used++;
    if (ch === '\n') { lines.push(cur); cur = ''; if (lines.length >= maxLines) break; continue; }
    const t = cur + ch;
    if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = ch; if (lines.length >= maxLines) break; } else cur = t;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (used < chars.length && lines.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/.$/, '…');
  return lines.slice(0, maxLines);
}

function canvasTex(T, w, hgt, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hgt;
  draw(cv.getContext('2d'), w, hgt);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 로우폴리: 광택 없이 면이 살짝 보이는 매트한 재질
const gloss = (T, color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...o });

/* ───────────────────────── 다이얼: 금속 원판을 직접 돌려서 연다 ───────────────────────── */
function dial(c) {
  const { T, scene, posts, go, panel } = c;
  const list = posts.slice(0, PAGE.dial);
  const root = new T.Group(); scene.add(root);
  const DEG = Math.PI / 180;
  // 멈춤쇠는 -40° 위치. n번째 구멍은 멈춤쇠까지 (55 + 30·(n-1))° 돌려야 합니다.
  const STOP = -40 * DEG;
  const need = (k) => (55 + 30 * k) * DEG;
  const holeAng = (k) => STOP + need(k);
  const R_RING = 1.64, R_HOLE = 0.37;

  // 금속 느낌: 환경맵이 없으므로 너무 어둡지 않게 낮은 metalness
  const std = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, ...o });
  const metal = (color) => std(color, { metalness: 0.3, roughness: 0.4 });

  const base = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 0.34, 72), metal(0xd9dcd8));
  base.rotation.x = Math.PI / 2; root.add(base);
  const lip = new T.Mesh(new T.TorusGeometry(2.6, 0.09, 14, 96), metal(0xb4b7b3));
  lip.position.z = 0.17; root.add(lip);
  const rim = new T.Mesh(new T.TorusGeometry(2.82, 0.025, 8, 96), new T.MeshBasicMaterial({ color: 0x1fd17f }));
  rim.position.z = 0.05; root.add(rim);

  const wheel = new T.Group(); wheel.position.z = 0.2; root.add(wheel);
  const disc = new T.Mesh(new T.CylinderGeometry(2.34, 2.34, 0.1, 72), metal(0xe6e8e4));
  disc.rotation.x = Math.PI / 2; wheel.add(disc);

  const plates = [];
  const digitTex = (txt, color) => canvasTex(T, 128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '84px "DungGeunMo", "Malgun Gothic", sans-serif'; g.fillText(txt, 64, 68);
  });
  for (let k = 0; k < 10; k++) {
    const a = holeAng(k), x = Math.cos(a) * R_RING, y = Math.sin(a) * R_RING;
    const on = k < list.length;
    const plate = new T.Mesh(new T.CylinderGeometry(R_HOLE, R_HOLE, 0.16, 32), std(on ? 0xffffff : 0xcfd2cf, { roughness: 0.6 }));
    plate.rotation.x = Math.PI / 2; plate.position.set(x, y, 0.07);
    const ring = new T.Mesh(new T.TorusGeometry(R_HOLE, 0.05, 10, 32), std(on ? 0x252a28 : 0xb4b7b3));
    ring.position.set(x, y, 0.15);
    const num = new T.Mesh(new T.PlaneGeometry(0.56, 0.56),
      new T.MeshBasicMaterial({ map: digitTex(String((k + 1) % 10), on ? (k % 2 ? '#d6246f' : '#0b8f55') : '#9aa09c'), transparent: true }));
    num.position.set(x, y, 0.16);
    wheel.add(plate, ring, num);
    plates.push(plate);
  }

  const core = new T.Mesh(new T.CylinderGeometry(1.02, 1.02, 0.32, 56), std(0x1fd17f, { roughness: 0.4 }));
  core.rotation.x = Math.PI / 2; core.position.z = 0.34; root.add(core);
  const sp = [];
  for (let i = 0; i <= 220; i++) {
    const t = i / 220, a = t * Math.PI * 2 * 2.6, r = 0.07 + t * 0.78;
    sp.push(new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  const swirl = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(sp), 300, 0.065, 8, false), std(0x0a3d2c));
  swirl.position.z = 0.52; root.add(swirl);

  const arc = [];
  for (let i = 0; i <= 12; i++) {
    const a = (-20 - i * 3.6) * DEG;
    arc.push(new T.Vector3(Math.cos(a) * 2.42, Math.sin(a) * 2.42, 0.34));
  }
  root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(arc), 24, 0.11, 10, false), metal(0xa9acaa)));
  const stopCap = new T.Mesh(new T.SphereGeometry(0.13, 12, 10), std(0xff4f9a, { roughness: 0.4 }));
  stopCap.position.copy(arc[arc.length - 1]); root.add(stopCap);

  panel.replaceChildren(
    h('p', { class: 'nav-hint' }, '숫자 버튼을 잡고 분홍색 멈춤쇠까지 돌려 보세요. 눌러도 알아서 돌아가요.'),
    list.length
      ? h('ol', { class: 'dial-index' }, ...list.map((p, k) =>
          h('li', {}, h('a', { href: `/p/${p.id}`, 'data-link': '' }, h('b', {}, String((k + 1) % 10)), clip(p.title, 28)))))
      : h('p', { class: 'nav-hint' }, '아직 글이 없어요.')
  );

  const plane = new T.Plane();
  const tmp = new T.Vector3();
  let state = 'idle', rot = 0, drag = null, fire = null;
  const angleAt = () => {
    if (!c.ray.ray.intersectPlane(plane, tmp)) return null;
    const l = root.worldToLocal(tmp.clone());
    return Math.atan2(l.y, l.x);
  };
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const holeUnder = (l) => {
    let best = -1, bd = R_HOLE + 0.3;
    for (let k = 0; k < list.length; k++) {
      const a = holeAng(k) - rot;
      const d = Math.hypot(l.x - Math.cos(a) * R_RING, l.y - Math.sin(a) * R_RING);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };

  return {
    pickables: [disc, ...plates], fitW: 7.4, fitH: 7.6,
    down(hit) {
      if (!hit || state !== 'idle') return;
      plane.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1).transformDirection(root.matrixWorld), root.getWorldPosition(new T.Vector3()));
      const l = root.worldToLocal(hit.point.clone());
      const k = holeUnder(l);
      if (k < 0) return;
      drag = { k, last: Math.atan2(l.y, l.x), acc: 0 };
      state = 'drag';
    },
    move() {
      if (state !== 'drag' || !drag) return;
      const a = angleAt();
      if (a == null) return;
      drag.acc += -norm(a - drag.last);
      drag.last = a;
      rot = clamp(drag.acc, 0, need(drag.k));
    },
    up() {
      if (state !== 'drag' || !drag) return;
      const { k, acc } = drag;
      if (Math.abs(acc) < 0.12) { state = 'auto'; drag.auto = true; return; }
      if (rot >= need(k) - 0.35) fire = k;
      state = 'back';
      drag = null;
    },
    update(t, dt) {
      if (state === 'auto') {
        rot += dt * 5;
        if (rot >= need(drag.k)) { rot = need(drag.k); fire = drag.k; state = 'back'; drag = null; }
      } else if (state === 'back') {
        rot -= dt * 4.5;
        if (rot <= 0) { rot = 0; state = 'idle'; if (fire != null) { const p = list[fire]; fire = null; if (p) go(p); } }
      } else if (state === 'idle') {
        const m = t % 7;
        rot = m < 0.7 ? Math.sin((m / 0.7) * Math.PI) * 0.2 : 0;
      }
      wheel.rotation.z = -rot;
      swirl.rotation.z = t * 0.5;
      root.rotation.y = c.mouse.x * 0.35 + Math.sin(t * 0.5) * 0.05;
      root.rotation.x = -c.mouse.y * 0.25 + Math.sin(t * 0.4) * 0.04;
      root.position.y = Math.sin(t * 0.9) * 0.1;
      rim.material.color.set(Math.floor(t * 0.7) % 2 ? 0xff4f9a : 0x1fd17f);
    },
  };
}

/* ───────────────────────── 슬롯머신: 레버를 당기면 릴이 돌고 멈춘 글을 연다 ───────────────────────── */
function slot(c) {
  const { T, scene, posts, go, panel } = c;
  const root = new T.Group(); scene.add(root);
  const white = gloss(T, 0xf4f7f5);

  const w = 2.2, hh = 2.7, r = 0.6;
  const s = new T.Shape();
  s.moveTo(-w + r, -hh); s.lineTo(w - r, -hh); s.quadraticCurveTo(w, -hh, w, -hh + r); s.lineTo(w, hh - r); s.quadraticCurveTo(w, hh, w - r, hh);
  s.lineTo(-w + r, hh); s.quadraticCurveTo(-w, hh, -w, hh - r); s.lineTo(-w, -hh + r); s.quadraticCurveTo(-w, -hh, -w + r, -hh);
  const bodyGeo = new T.ExtrudeGeometry(s, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 6 });
  bodyGeo.translate(0, 0, -0.7);
  const body = new T.Mesh(bodyGeo, white); body.position.y = -0.2; root.add(body);

  const dome = new T.Mesh(new T.SphereGeometry(2.2, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), gloss(T, 0x1fd17f));
  dome.scale.z = 0.75; dome.position.y = 2.45; root.add(dome);

  const bulbs = [];
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(new T.SphereGeometry(0.1, 10, 8), new T.MeshStandardMaterial({ color: 0xffffff, emissive: i % 2 ? 0xff4f9a : 0x1fd17f, emissiveIntensity: 0.6 }));
    m.position.set(-1.6 + i * 0.4, 2.0, 0.9); root.add(m); bulbs.push(m);
  }

  const dark = new T.Mesh(new T.BoxGeometry(3.7, 1.75, 0.1), new T.MeshStandardMaterial({ color: 0x14201b, roughness: 0.6 }));
  dark.position.set(0, 0.35, 0.85); root.add(dark);
  const frameM = gloss(T, 0xff4f9a);
  [[0, 1.3, 3.95, 0.14], [0, -0.6, 3.95, 0.14]].forEach(([x, y, fw, fh]) => {
    const f = new T.Mesh(new T.BoxGeometry(fw, fh, 0.4), frameM); f.position.set(x, y, 1.0); root.add(f);
  });
  [-1.92, 1.92].forEach((x) => { const f = new T.Mesh(new T.BoxGeometry(0.14, 1.9, 0.4), frameM); f.position.set(x, 0.35, 1.0); root.add(f); });

  // 릴: 8개 면을 가진 통. 면마다 글 제목이 똑바로 보이도록 평면 8장을 원형으로 배치
  const pool = posts.length ? posts : [];
  const APOTHEM = 0.82;
  const reels = [];
  const label = (p) => canvasTex(T, 256, 160, (g, W, H) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    const acc = p ? accentOf(p) : PINK;
    g.fillStyle = tint(acc, 0.82); g.fillRect(0, 0, W, 14);
    g.fillStyle = acc; g.font = '34px "DungGeunMo", "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', W / 2, 40);
    g.fillStyle = '#111513'; g.font = '600 25px "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    wrap(g, p ? p.title : '꽝', 220, 2).forEach((ln, i, a) => g.fillText(ln, W / 2, 88 + (i - (a.length - 1) / 2) * 30));
  });
  for (let k = 0; k < 3; k++) {
    const grp = new T.Group(); grp.position.set((k - 1) * 1.15, 0.35, 0.55); root.add(grp);
    const segs = [];
    for (let i = 0; i < 8; i++) {
      const p = pool.length ? pool[(k * 5 + i * 3 + hashOf(String(i + k))) % pool.length] : null;
      const holder = new T.Group(); holder.rotation.x = (i * Math.PI) / 4;
      const m = new T.Mesh(new T.PlaneGeometry(1.05, 2 * APOTHEM * Math.tan(Math.PI / 8) + 0.02), new T.MeshStandardMaterial({ map: label(p), roughness: 0.5, side: T.DoubleSide }));
      m.position.z = APOTHEM; holder.add(m); grp.add(holder); segs.push(p);
    }
    reels.push({ grp, segs, A: 0, from: 0, to: 0, dur: 0, t0: 0, spinning: false, sel: 0 });
  }

  const lever = new T.Group(); lever.position.set(2.65, 0.4, 0.2); root.add(lever);
  const arm = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 1.7, 10), new T.MeshStandardMaterial({ color: 0xcfd6d2, metalness: 0.2, roughness: 0.6, flatShading: true }));
  arm.position.y = 0.85; lever.add(arm);
  const ball = new T.Mesh(new T.SphereGeometry(0.3, 14, 10), gloss(T, 0xff4f9a)); ball.position.y = 1.75; lever.add(ball);
  const hub = new T.Mesh(new T.SphereGeometry(0.16, 8, 6), new T.MeshStandardMaterial({ color: 0xcfd6d2, metalness: 0.2, roughness: 0.6, flatShading: true })); lever.add(hub);

  let leverT = -1, spinT = 0, busy = false;
  const status = h('p', { class: 'nav-hint' }, '레버를 당겨 보세요.');
  const results = h('div', { class: 'slot-results' });
  const pullBtn = h('button', { class: 'btn', type: 'button', onClick: () => pull() }, '레버 당기기');
  panel.replaceChildren(status, results, h('div', { class: 'row-c' }, pullBtn));

  function pull() {
    if (busy) return;
    if (!pool.length) { status.textContent = '아직 글이 없어요.'; return; }
    busy = true; pullBtn.disabled = true; results.replaceChildren();
    status.textContent = '…';
    leverT = 0; spinT = 0;
    reels.forEach((rl, k) => {
      rl.sel = Math.floor(Math.random() * 8);
      const base = -(rl.sel * Math.PI) / 4;
      const min = rl.A - Math.PI * 2 * (2 + k);
      rl.from = rl.A;
      rl.to = base + Math.PI * 2 * Math.floor((min - base) / (Math.PI * 2));
      rl.dur = 1.8 + k * 0.6; rl.spinning = true; rl.t0 = null;
    });
  }
  function finish() {
    busy = false; pullBtn.disabled = false; pullBtn.textContent = '다시 당기기';
    const got = reels.map((rl) => rl.segs[rl.sel]).filter(Boolean);
    status.textContent = got.length ? '멈춘 글을 열어 보세요.' : '꽝! 다시 당겨요.';
    results.replaceChildren(...got.map((p) => h('button', { class: 'btn ghost', type: 'button', onClick: () => go(p) }, clip(p.title, 18))));
  }

  return {
    pickables: [ball, arm, body], fitW: 7.0, fitH: 8.6,
    down() { pull(); },
    update(t, dt) {
      if (leverT >= 0) {
        leverT += dt;
        const down = leverT < 0.35 ? easeOut(leverT / 0.35) : leverT < 0.7 ? 1 : Math.max(0, 1 - (leverT - 0.7) / 0.6);
        lever.rotation.x = down * 2.0;
        if (leverT > 1.3) { leverT = -1; lever.rotation.x = 0; }
      }
      if (busy) {
        spinT += dt;
        let alive = false;
        reels.forEach((rl) => {
          if (!rl.spinning) return;
          if (rl.t0 == null) rl.t0 = spinT;
          const p = (spinT - rl.t0) / rl.dur;
          rl.A = rl.from + (rl.to - rl.from) * easeOut(p);
          if (p >= 1) { rl.A = rl.to; rl.spinning = false; } else alive = true;
        });
        if (!alive) finish();
      } else {
        reels.forEach((rl, k) => { rl.A += Math.sin(t * 0.8 + k) * 0.0008; });
      }
      reels.forEach((rl) => { rl.grp.rotation.x = rl.A; });
      bulbs.forEach((b, i) => {
        const on = busy ? Math.floor(t * 8 + i) % 2 : Math.floor(t * 1.6 + i) % 3 === 0;
        b.material.emissiveIntensity = on ? 1.4 : 0.25;
      });
      root.rotation.y = c.mouse.x * 0.3 + Math.sin(t * 0.5) * 0.06;
      root.rotation.x = -c.mouse.y * 0.15;
      root.position.y = Math.sin(t * 0.9) * 0.08 - 0.3;
    },
  };
}

/* ───────────────────────── 지도: 접힌 종이가 펼쳐지고 경로 위 핀을 누른다 ───────────────────────── */
function mapNav(c) {
  const { T, scene, posts, go, panel } = c;
  const list = posts.slice(0, PAGE.map);
  const root = new T.Group(); root.rotation.x = -0.85; scene.add(root);
  const PW = 1.5, NP = 6, SUB = 8, SEG = NP * SUB, W = PW * NP, H = 6;

  const geo = new T.PlaneGeometry(W, H, SEG, 1);
  const pos = geo.attributes.position;
  const sx = []; for (let i = 0; i < pos.count; i++) sx.push(pos.getX(i) + W / 2);
  const setFold = (theta) => {
    const ct = Math.cos(theta), st = Math.sin(theta);
    for (let i = 0; i < pos.count; i++) {
      const sv = sx[i];
      const p = Math.min(NP - 1, Math.floor(sv / PW - 1e-6));
      const lx = sv - p * PW;
      pos.setX(i, sv * ct - (W * ct) / 2);
      pos.setZ(i, (p % 2 === 0 ? lx : PW - lx) * st - (PW * st) / 2);
    }
    pos.needsUpdate = true;
  };
  setFold(1.3);

  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tex = canvasTex(T, 1800, 1200, (g, cw, ch) => {
    g.fillStyle = '#f8fbf9'; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = 'rgba(17,21,19,.07)'; g.lineWidth = 2;
    for (let x = 0; x <= cw; x += 100) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ch); g.stroke(); }
    for (let y = 0; y <= ch; y += 100) { g.beginPath(); g.moveTo(0, y); g.lineTo(cw, y); g.stroke(); }
    for (let b = 0; b < 7; b++) {
      const cx = rnd() * cw, cy = rnd() * ch;
      for (let k = 1; k < 7; k++) {
        g.strokeStyle = b % 2 ? `rgba(255,79,154,${0.34 - k * 0.04})` : `rgba(31,209,127,${0.4 - k * 0.05})`; g.lineWidth = 3;
        g.beginPath(); g.ellipse(cx, cy, k * 46, k * 32, b * 0.5, 0, Math.PI * 2); g.stroke();
      }
    }
    g.fillStyle = 'rgba(17,21,19,.5)'; g.font = '44px "DungGeunMo", "Malgun Gothic", sans-serif';
    g.fillText('N ↑', 70, 110); g.fillText('LOOG MAP · 00°00′', cw - 560, ch - 60);
  });
  const paper = new T.Mesh(geo, new T.MeshStandardMaterial({ map: tex, roughness: 0.85, flatShading: true, side: T.DoubleSide }));
  root.add(paper);

  const n = list.length;
  const pts = list.map((p, i) => new T.Vector3(n > 1 ? -W * 0.4 + (i * W * 0.8) / (n - 1) : 0, Math.sin(i * 1.15) * H * 0.28, 0.03));
  let tube = null;
  if (n > 1) {
    tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 220, 0.035, 6, false), new T.MeshBasicMaterial({ color: 0xff4f9a }));
    tube.geometry.setDrawRange(0, 0); root.add(tube);
  }
  const pins = list.map((p, i) => {
    const acc = accentOf(p);
    const g = new T.Group(); g.position.copy(pts[i]); g.scale.setScalar(0.001);
    const cone = new T.Mesh(new T.ConeGeometry(0.2, 0.6, 8).rotateX(-Math.PI / 2), gloss(T, acc)); cone.position.z = 0.3;
    const head = new T.Mesh(new T.SphereGeometry(0.28, 12, 8), gloss(T, acc)); head.position.z = 0.7;
    const num = new T.Sprite(new T.SpriteMaterial({
      map: canvasTex(T, 64, 64, (gg) => { gg.fillStyle = '#fff'; gg.font = '46px "DungGeunMo", "Malgun Gothic", sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText(String(i + 1), 32, 34); }),
      transparent: true,
    }));
    num.scale.setScalar(0.34); num.position.z = 0.98;
    [cone, head].forEach((m) => (m.userData.idx = i));
    g.add(cone, head, num); root.add(g);
    return { g, cone, head, ph: i * 0.9, lift: 0 };
  });

  const title = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false }));
  title.scale.set(3, 0.6, 1); title.visible = false; root.add(title);
  const showTitle = (i) => {
    if (i < 0) { title.visible = false; return; }
    const p = list[i];
    title.material.map?.dispose();
    title.material.map = canvasTex(T, 600, 120, (g, cw, ch) => {
      g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.roundRect(4, 14, cw - 8, ch - 28, 28); g.fill();
      g.fillStyle = accentOf(p); g.beginPath(); g.arc(46, ch / 2, 14, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111513'; g.font = '600 38px "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'; g.textBaseline = 'middle'; g.fillText(clip(p.title, 16), 78, ch / 2 + 2);
    });
    title.material.needsUpdate = true;
    title.position.set(pts[i].x, pts[i].y, 1.55);
    title.visible = true;
  };

  panel.replaceChildren(
    h('p', { class: 'nav-hint' }, '지도가 펼쳐지면 핀을 눌러 글을 열어요.'),
    list.length
      ? h('ol', { class: 'dial-index' }, ...list.map((p, i) =>
          h('li', {}, h('a', { href: `/p/${p.id}`, 'data-link': '' }, h('b', {}, String(i + 1)), clip(p.title, 28)))))
      : h('p', { class: 'nav-hint' }, '아직 글이 없어요.'),
    list.length ? h('div', { class: 'row-c' }, h('button', { class: 'btn ghost', type: 'button', onClick: () => go(list[Math.floor(Math.random() * list.length)]) }, '★ 아무 곳이나')) : null
  );

  let u = 0, routeP = 0, hover = -1, tt = 0;
  return {
    pickables: pins.flatMap((p) => [p.cone, p.head]), fitW: 10.2, fitH: 7.4,
    hover(obj) { hover = obj ? obj.userData.idx : -1; showTitle(hover); },
    down(hit) { if (hit) { const p = list[hit.object.userData.idx]; if (p) go(p); } },
    update(t, dt) {
      tt += dt;
      if (u < 1) { u = Math.min(1, u + dt / 2.8); setFold((1 - easeOut(u)) * 1.3); }
      else if (routeP < 1) routeP = Math.min(1, routeP + dt * 0.5);
      if (tube) tube.geometry.setDrawRange(0, Math.floor((tube.geometry.index.count * routeP) / 6) * 6);
      pins.forEach((p, i) => {
        const show = u >= 1 && routeP >= (n > 1 ? i / (n - 1) : 0) - 0.05;
        const target = show ? (hover === i ? 1.3 : 1) : 0.001;
        const s = p.g.scale.x + (target - p.g.scale.x) * Math.min(1, dt * 8);
        p.g.scale.setScalar(Math.max(0.001, s));
        p.g.position.z = pts[i].z + Math.sin(t * 2 + p.ph) * 0.05 + (hover === i ? 0.12 : 0);
      });
      root.rotation.y = c.mouse.x * 0.3 + Math.sin(t * 0.35) * 0.12;
      root.rotation.x = -0.85 + c.mouse.y * 0.12;
    },
  };
}

/* ───────────────────────── 메모: 공중에 떠 있는 포스트잇 벽 ───────────────────────── */
function memo(c) {
  const { T, scene, posts, go, panel } = c;
  const list = posts.slice(0, PAGE.memo);
  const root = new T.Group(); scene.add(root);
  const cols = 4, gap = 2.2;
  const notes = list.map((p, i) => {
    const acc = accentOf(p);
    const front = new T.MeshStandardMaterial({
      roughness: 0.7,
      map: canvasTex(T, 256, 256, (g, W, Hh) => {
        g.fillStyle = tint(acc, 0.86); g.fillRect(0, 0, W, Hh);
        g.fillStyle = '#111513'; g.font = '700 27px "GmarketSans", "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'; g.textBaseline = 'top';
        const tl = wrap(g, p.title || '', 210, 3);
        tl.forEach((ln, k) => g.fillText(ln, 22, 36 + k * 33));
        g.fillStyle = '#5b6360'; g.font = '400 20px "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
        wrap(g, excerpt(p.body, 120), 212, 3 - Math.min(2, tl.length - 1) + 1).forEach((ln, k) => g.fillText(ln, 22, 40 + tl.length * 33 + k * 25));
        g.fillStyle = acc; g.font = '24px "DungGeunMo", "Malgun Gothic", sans-serif'; g.fillText('@' + clip(p.authorName || 'anon', 12), 22, Hh - 38);
      }),
    });
    const side = new T.MeshStandardMaterial({ color: new T.Color(acc).lerp(new T.Color(0xffffff), 0.7) });
    const m = new T.Mesh(new T.BoxGeometry(1.9, 1.9, 0.07), [side, side, side, side, front, side]);
    const col = i % cols, row = Math.floor(i / cols);
    m.userData = { idx: i, bx: (col - (cols - 1) / 2) * gap, by: (1 - row) * gap, ph: (col + row) * 0.6, lift: 0 };
    const tape = new T.Mesh(new T.BoxGeometry(0.7, 0.22, 0.02), new T.MeshStandardMaterial({ color: 0xff4f9a, transparent: true, opacity: 0.55 }));
    tape.position.set(0, 0.95, 0.045); m.add(tape);
    root.add(m);
    return m;
  });
  panel.replaceChildren(h('p', { class: 'nav-hint' }, list.length ? '메모를 눌러 글을 열어요.' : '아직 글이 없어요.'));
  let hover = -1;
  return {
    pickables: notes, fitW: 9.6, fitH: 7.4,
    hover(obj) { hover = obj ? obj.userData.idx : -1; },
    down(hit) { if (hit) { const p = list[hit.object.userData.idx]; if (p) go(p); } },
    update(t, dt) {
      notes.forEach((m) => {
        const d = m.userData;
        d.lift += ((hover === d.idx ? 0.7 : 0) - d.lift) * Math.min(1, dt * 8);
        m.position.set(d.bx, d.by, Math.sin(t * 0.9 + d.ph) * 0.22 + d.lift);
        m.scale.setScalar(1 + d.lift * 0.08);
      });
      root.rotation.y = c.mouse.x * 0.3 + Math.sin(t * 0.3) * 0.06;
      root.rotation.x = -c.mouse.y * 0.2;
    },
  };
}

const BUILDERS = { dial, slot, map: mapNav, memo };

function fallback(box, panel, posts, go) {
  panel.replaceChildren(
    h('p', { class: 'nav-hint' }, '이 기기에서는 3D를 켤 수 없어서 목록으로 보여 드려요.'),
    h('ol', { class: 'dial-index' }, ...posts.slice(0, 12).map((p, i) =>
      h('li', {}, h('a', { href: `/p/${p.id}`, 'data-link': '' }, h('b', {}, String(i + 1)), clip(p.title, 28)))))
  );
  return { destroy() {} };
}

export async function createNav(kind, { box, panel, posts, go }) {
  let T;
  try { T = await loadThree(); } catch (e) { return fallback(box, panel, posts, go); }
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch (e) { return fallback(box, panel, posts, go); }
  box.dataset.kind = kind;
  box.append(canvas);
  renderer.setClearColor(0x000000, 0);
  let dead = false;
  await fontsReady();
  if (dead) { renderer.dispose(); return { destroy() {} }; }

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 100);
  scene.add(new T.HemisphereLight(0xffffff, 0xe3f3ec, 1.0));
  const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 6); scene.add(key);
  const pg = new T.PointLight(0x1fd17f, 40, 0, 2); pg.position.set(-5, -1, 4); scene.add(pg);
  const pp = new T.PointLight(0xff4f9a, 40, 0, 2); pp.position.set(5, 2, 4); scene.add(pp);

  const c = { T, scene, camera, canvas, posts, go, panel, ray: new T.Raycaster(), mouse: { x: 0, y: 0, tx: 0, ty: 0 } };
  const api = BUILDERS[kind](c);

  const ndc = new T.Vector2();
  const aim = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    c.ray.setFromCamera(ndc, camera);
    return c.ray.intersectObjects(api.pickables, true)[0] || null;
  };
  let lastHover = null;
  const onMove = (e) => {
    c.mouse.tx = (e.clientX / innerWidth) * 2 - 1; c.mouse.ty = -((e.clientY / innerHeight) * 2 - 1);
    const hit = aim(e);
    api.move?.(e, hit);
    const o = hit ? hit.object : null;
    if (o !== lastHover) { lastHover = o; api.hover?.(o); }
    canvas.style.cursor = o ? 'pointer' : '';
  };
  const onDown = (e) => { const hit = aim(e); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* noop */ } api.down?.(hit, e); };
  const onUp = (e) => api.up?.(e);
  addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  const fit = () => {
    const W = box.clientWidth || 1, Hh = box.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, Hh, false);
    camera.aspect = W / Hh; camera.updateProjectionMatrix();
    const th = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0, Math.max(api.fitW / 2 / (th * camera.aspect), api.fitH / 2 / th));
    camera.lookAt(0, 0, 0);
  };
  const ro = new ResizeObserver(fit); ro.observe(box); fit();

  let visible = true;
  const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting)); io.observe(box);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, prev = performance.now();
  const t0 = prev;
  const loop = (now) => {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (!visible || document.hidden) return;
    c.mouse.x += (c.mouse.tx - c.mouse.x) * 0.06; c.mouse.y += (c.mouse.ty - c.mouse.y) * 0.06;
    api.update(reduce ? 0 : (now - t0) / 1000, dt);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);

  return {
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener('pointermove', onMove);
      scene.traverse((o) => { o.geometry?.dispose(); const ms = o.material; (Array.isArray(ms) ? ms : ms ? [ms] : []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
      renderer.dispose(); canvas.remove();
    },
  };
}
