// 다이얼 네비게이션 — 구멍을 시계 방향으로 끝까지 돌리면(또는 눌러서 자동으로 돌리면) 글이 열립니다.
import { h, s, wrapUnits, rng, hashStr } from '../util.js';

const SZ = 440;
const C = SZ / 2;
const STOP = -40; // 손가락 멈춤쇠 각도(수학 각도, 반시계 +)
const thetaOf = (n) => STOP + 55 + 30 * (n - 1);
const needOf = (n) => 55 + 30 * (n - 1);
const pol = (deg, r) => [C + r * Math.cos((deg * Math.PI) / 180), C - r * Math.sin((deg * Math.PI) / 180)];
const label = (n) => (n === 10 ? 0 : n);

function spiralPath(r0, r1, turns) {
  let d = '';
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2 * turns;
    const r = r0 + (r1 - r0) * t;
    d += `${i ? 'L' : 'M'}${(C + Math.cos(a) * r).toFixed(1)} ${(C + Math.sin(a) * r).toFixed(1)} `;
  }
  return d;
}

function stripPoly(x, y, w, hgt, r) {
  // 양 끝이 살짝 찢어진 종이띠
  const j = () => (r() - 0.5) * 5;
  const pts = [[x + j(), y]];
  pts.push([x + w * 0.5, y + j() * 0.3], [x + w + j(), y]);
  pts.push([x + w + 3 + j(), y + hgt * 0.33], [x + w + j(), y + hgt * 0.66], [x + w + 2 + j(), y + hgt]);
  pts.push([x + w * 0.5, y + hgt + j() * 0.3], [x + j(), y + hgt]);
  pts.push([x - 3 + j(), y + hgt * 0.66], [x + j(), y + hgt * 0.33]);
  return pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
}

export default function dialNav(posts, { go, tagline, bg }) {
  const r = rng(hashStr(posts.map((p) => p.id).join('') || 'loog'));
  const wrap = h('div', { class: 'dial-wrap' });
  const svg = s('svg', { viewBox: `0 0 ${SZ} ${SZ}`, class: 'dial-svg', role: 'group', 'aria-label': '로그 다이얼' });

  svg.append(
    s('defs', {},
      s('radialGradient', { id: 'dl-metal', cx: '38%', cy: '32%', r: '85%' },
        s('stop', { offset: '0', 'stop-color': '#dcded7' }),
        s('stop', { offset: '.55', 'stop-color': '#aeb1aa' }),
        s('stop', { offset: '1', 'stop-color': '#7b7e78' })),
      s('radialGradient', { id: 'dl-swirl', cx: '50%', cy: '50%', r: '50%' },
        s('stop', { offset: '0', 'stop-color': '#5fcbe0' }),
        s('stop', { offset: '1', 'stop-color': '#2a95b0' })),
      s('linearGradient', { id: 'dl-fin', x1: '0', y1: '0', x2: '1', y2: '1' },
        s('stop', { offset: '0', 'stop-color': '#c9cbc4' }),
        s('stop', { offset: '1', 'stop-color': '#6f726c' })),
      s('filter', { id: 'dl-shadow', x: '-20%', y: '-20%', width: '140%', height: '150%' },
        s('feDropShadow', { dx: '0', dy: '10', stdDeviation: '9', 'flood-color': '#14201f', 'flood-opacity': '.28' })))
  );

  // 베이스 플레이트
  svg.append(
    s('circle', { cx: C, cy: C, r: 205, fill: 'url(#dl-metal)', stroke: '#686b65', 'stroke-width': 1.5, filter: 'url(#dl-shadow)' }),
    s('circle', { cx: C, cy: C, r: 196, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.35, 'stroke-width': 1.5 })
  );

  // 회전하는 휠
  const wheel = s('g', { class: 'wheel' });
  wheel.append(
    s('circle', { cx: C, cy: C, r: 108, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.35, 'stroke-dasharray': '2 9', 'stroke-width': 2 }),
    s('circle', { cx: C, cy: C, r: 186, fill: 'none', stroke: '#000', 'stroke-opacity': 0.07, 'stroke-width': 1 })
  );
  for (let i = 0; i < 16; i++) {
    // 돌아가는 게 보이도록 흠집/나사 자국
    const a0 = r() * 360;
    const rr = 96 + r() * 100;
    const [x1, y1] = pol(a0, rr);
    const [x2, y2] = pol(a0 + 8 + r() * 16, rr);
    wheel.append(s('path', { d: `M${x1} ${y1} A${rr} ${rr} 0 0 0 ${x2} ${y2}`, stroke: '#fff', 'stroke-opacity': 0.28, 'stroke-width': 1.2, fill: 'none' }));
  }

  const holes = [];
  for (let n = 1; n <= 10; n++) {
    const [x, y] = pol(thetaOf(n), 146);
    const post = posts[n - 1];
    const g = s('g', {
      class: 'hole' + (post ? '' : ' empty'),
      'data-n': n,
      transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`,
      tabindex: post ? 0 : -1,
      role: post ? 'button' : null,
      'aria-label': post ? `${label(n)}번: ${post.title}` : null,
    });
    g.append(
      s('circle', { r: 31, fill: '#f7f4ea', stroke: '#15201e', 'stroke-width': 1.6 }),
      s('circle', { r: 27, fill: 'none', stroke: '#15201e', 'stroke-opacity': 0.18, 'stroke-width': 1 }),
      s('text', { y: 12, 'text-anchor': 'middle', class: 'hole-num' }, String(label(n)))
    );
    if (post && (hashStr(post.id) + n) % 3 === 0) {
      g.append(s('path', { d: 'M17 -17 l2.6 5.4 5.9 .7 -4.3 4 1.1 5.8 -5.3 -2.8 -5.3 2.8 1.1 -5.8 -4.3 -4 5.9 -.7z', fill: '#3fb3cc', transform: 'scale(.9)' }));
    }
    wheel.append(g);
    holes.push(g);
  }
  svg.append(wheel);

  // 손가락 멈춤쇠
  const [ax, ay] = pol(-28, 160);
  const [bx, by] = pol(-47, 207);
  const [cx2, cy2] = pol(-60, 202);
  const [dx, dy] = pol(-44, 172);
  const [q1x, q1y] = pol(-33, 196);
  const [q2x, q2y] = pol(-52, 184);
  svg.append(
    s('path', {
      d: `M${ax} ${ay} Q${q1x} ${q1y} ${bx} ${by} L${cx2} ${cy2} Q${q2x} ${q2y} ${dx} ${dy} Z`,
      fill: 'url(#dl-fin)', stroke: '#595c56', 'stroke-width': 1.4, 'stroke-linejoin': 'round', class: 'dial-fin',
    })
  );

  // 가운데 카드(스월 + 오려붙인 글자)
  svg.append(
    s('circle', { cx: C, cy: C, r: 96, fill: '#c6c8c1', stroke: '#6a6d67', 'stroke-width': 1.5 }),
    s('circle', { cx: C, cy: C, r: 90, fill: 'url(#dl-swirl)', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 2 }),
    s('g', { class: 'swirl-spin' },
      s('path', { d: spiralPath(8, 78, 2.6), fill: 'none', stroke: '#0e4a45', 'stroke-width': 11, 'stroke-linecap': 'round', opacity: 0.85 }),
      s('path', { d: spiralPath(14, 82, 2.6), fill: 'none', stroke: '#8ee0ee', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.55 }))
  );
  const strips = s('g', { class: 'strips' });
  svg.append(strips);

  function setCenter(lines, small = false) {
    strips.replaceChildren();
    const lh = small ? 27 : 31;
    const top = C - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, i) => {
      const fs = small ? 15 : 17;
      const w = [...ln].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? fs : fs * 0.58), 0) + 18;
      const y = top + i * lh;
      const rot = (r() - 0.5) * 5;
      const gg = s('g', { transform: `rotate(${rot.toFixed(1)} ${C} ${y})`, class: 'strip' });
      gg.append(
        s('polygon', { points: stripPoly(C - w / 2, y - lh / 2 + 3, w, lh - 5, r), fill: '#efebe0', stroke: '#2b2f2c', 'stroke-opacity': 0.22 }),
        s('text', { x: C, y: y + 5, 'text-anchor': 'middle', class: 'strip-text', 'font-size': fs }, ln)
      );
      strips.append(gg);
    });
  }
  const idleLines = () => wrapUnits(tagline || 'LOOG', 18, 3);
  setCenter(idleLines());

  // ── 인터랙션 ──
  let rot = 0;
  let anim = 0;
  let busy = false;
  let drag = null;
  const setRot = (v) => {
    rot = v;
    wheel.setAttribute('transform', `rotate(${v.toFixed(2)} ${C} ${C})`);
  };
  function tween(from, to, ms, linear, done) {
    cancelAnimationFrame(anim);
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = linear ? k : k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      setRot(from + (to - from) * e);
      if (k < 1) anim = requestAnimationFrame(step);
      else done && done();
    };
    anim = requestAnimationFrame(step);
  }
  function finish(n) {
    const need = needOf(n);
    busy = true;
    navigator.vibrate?.(12);
    bg?.pulse();
    // 다이얼이 스스로 돌아오는 시간(처음 위치로) 뒤에 이동
    tween(need, 0, (need / 360) * 1100 + 250, true, () => {
      busy = false;
      go(posts[n - 1]);
    });
  }
  function autoDial(n) {
    busy = true;
    const need = needOf(n);
    setRot(0);
    tween(0, need, Math.max(380, need * 3.2), false, () => {
      busy = false;
      finish(n);
    });
  }
  const angOf = (e) => {
    const b = svg.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * SZ;
    const py = ((e.clientY - b.top) / b.height) * SZ;
    return (Math.atan2(C - py, px - C) * 180) / Math.PI;
  };
  const norm = (d) => {
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  };

  svg.addEventListener('pointerdown', (e) => {
    const g = e.target.closest?.('.hole');
    if (!g || busy) return;
    const n = +g.dataset.n;
    if (!posts[n - 1]) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    cancelAnimationFrame(anim);
    drag = { n, need: needOf(n), last: angOf(e), moved: 0, x: e.clientX, y: e.clientY };
    setCenter(wrapUnits(posts[n - 1].title, 16, 4), true);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    const a = angOf(e);
    const d = norm(drag.last - a); // 시계 방향이면 +
    drag.last = a;
    const prev = rot;
    setRot(Math.min(drag.need, Math.max(0, rot + d)));
    if (prev < drag.need && rot >= drag.need) navigator.vibrate?.(8);
  });
  const end = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved < 6) return autoDial(d.n);
    if (rot >= d.need - 10) return finish(d.n);
    busy = true;
    tween(rot, 0, 260 + rot * 2, true, () => {
      busy = false;
      setCenter(idleLines());
    });
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  holes.forEach((g) => {
    const n = +g.dataset.n;
    const post = posts[n - 1];
    if (!post) return;
    g.addEventListener('pointerenter', () => !drag && !busy && setCenter(wrapUnits(post.title, 16, 4), true));
    g.addEventListener('pointerleave', () => !drag && !busy && setCenter(idleLines()));
    g.addEventListener('focus', () => setCenter(wrapUnits(post.title, 16, 4), true));
    g.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !busy) {
        e.preventDefault();
        autoDial(n);
      }
    });
  });

  wrap.append(svg);

  // 접근성/모바일용 번호 색인
  const index = h('ol', { class: 'dial-index' });
  posts.slice(0, 10).forEach((p, i) => {
    const n = i + 1;
    index.append(h('li', {}, h('a', { href: `/p/${p.id}`, 'data-link': '' }, h('b', {}, String(label(n))), ' ', p.title)));
  });
  wrap.append(index);
  return wrap;
}
