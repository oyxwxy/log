// 화면 전환 — ASCII 모자이크 페이드.
// 화면 전체가 글자 모자이크(. : + # @)로 바뀌며 덮였다가(cover), 새 화면이 같은 방식으로 걷혀요(reveal).
// 칸마다 시작 시점이 달라서(대각선 물결 + 무작위) 모자이크처럼 번져요. 모션 줄이기 설정이면 바로 넘어가요.
import { prefersReducedMotion } from './util.js';

const RAMP = ' .:-=+*#%@';
const GREEN = '#1fd17f';
const PINK = '#ff4f9a';
const CW = 14, CH = 22; // 칸 크기(px) — 글자 비율에 맞춰 세로가 길어요

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createTransition() {
  const cv = document.createElement('canvas');
  cv.className = 'mosaic';
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  const g = cv.getContext('2d');

  let cols = 0, rows = 0, dpr = 1, thr = null, atlas = null, bgColor = '#fff', p = 0, anim = null;

  function makeAtlas() {
    const a = document.createElement('canvas');
    a.width = CW * dpr * RAMP.length; a.height = CH * dpr * 2;
    const x = a.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `${Math.round(CH * dpr * 0.82)}px "DungGeunMo", "Malgun Gothic", monospace`;
    [GREEN, PINK].forEach((col, r) => {
      x.fillStyle = col;
      [...RAMP].forEach((ch, i) => { if (ch !== ' ') x.fillText(ch, i * CW * dpr + (CW * dpr) / 2, r * CH * dpr + (CH * dpr) / 2 + CH * dpr * 0.04); });
    });
    return a;
  }

  function setup() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cols = Math.ceil(W / CW); rows = Math.ceil(H / CH);
    thr = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const rnd = Math.random();
      thr[y * cols + x] = rnd * 0.5 + (x / cols) * 0.32 + (y / rows) * 0.18; // 0 ~ 1: 작을수록 먼저 덮여요
    }
    atlas = makeAtlas();
  }

  function paint() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (p <= 0) { cv.classList.remove('on'); return; }
    cv.classList.add('on');
    g.fillStyle = bgColor;
    const cw = CW * dpr, ch = CH * dpr;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const lp = Math.min(1, Math.max(0, (p - thr[i] * 0.62) / 0.38)); // 이 칸의 진행도 0~1
        if (lp <= 0) continue;
        const solid = smooth(0.55, 0.92, lp);
        if (solid > 0) { g.globalAlpha = solid; g.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5); }
        const glyph = Math.min(RAMP.length - 1, Math.floor(lp * RAMP.length));
        const ga = Math.min(1, lp * 3) * (1 - smooth(0.82, 1, lp));
        if (glyph > 0 && ga > 0.02) {
          g.globalAlpha = ga;
          g.drawImage(atlas, glyph * cw, ((x + y) & 1) * ch, cw, ch, x * cw, y * ch, cw, ch);
        }
      }
    }
    g.globalAlpha = 1;
  }

  /** 지금 진행도에서 target(0 또는 1)까지 ms 동안 움직여요. 새 호출이 오면 이전 호출은 바로 끝나요. */
  function go(target, ms) {
    if (anim) { cancelAnimationFrame(anim.raf); anim.done(); anim = null; }
    if (prefersReducedMotion() || ms <= 0) { p = target; paint(); return Promise.resolve(); }
    if (target > 0) { bgColor = getComputedStyle(document.body).backgroundColor || '#fff'; if (!thr || cols * CW < window.innerWidth - CW || rows * CH < window.innerHeight - CH) setup(); }
    return new Promise((resolve) => {
      const from = p, t0 = performance.now();
      const me = { raf: 0, done: resolve };
      anim = me;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        p = from + (target - from) * k; // 선형 — 칸마다의 시차가 부드러움을 만들어요
        paint();
        if (k < 1) me.raf = requestAnimationFrame(step);
        else { anim = null; resolve(); }
      };
      me.raf = requestAnimationFrame(step);
    });
  }

  window.addEventListener('resize', () => { if (p > 0) setup(); else thr = null; });
  return {
    /** 화면을 모자이크로 덮어요 */
    cover: (ms = 340) => go(1, ms),
    /** 모자이크를 걷어요 */
    reveal: (ms = 460) => go(0, ms),
    /** 애니메이션 없이 바로 덮어 둬요 (첫 화면: 로딩 화면 → 모자이크 → 걷힘) */
    hold() { bgColor = getComputedStyle(document.body).backgroundColor || '#fff'; if (!thr) setup(); p = 1; paint(); },
  };
}
