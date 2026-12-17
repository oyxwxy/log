// 자체 컬러피커 — 색 영역(채도·명도)과 색상 막대를 드래그해서 고르고, 헥스 입력 · 스포이트 · 추천 색상 · 최근 사용도 있어요.
import { h, storage } from './util.js';

export const RECOMMENDED = [
  ['#1fd17f', '초록'], ['#ff4f9a', '핑크'], ['#7be0a8', '민트'], ['#ff8fc0', '연핑크'],
  ['#18b8a4', '청록'], ['#e8365d', '체리'], ['#7a5cff', '보라'], ['#3a8dff', '파랑'],
  ['#ffb02e', '노랑'], ['#111513', '먹색'], ['#8a9490', '회색'], ['#c9d3ce', '안개'],
];
const KEY = 'loog.colors';

export const normalizeHex = (v) => {
  let s = String(v || '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(s)) s = [...s].map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/.test(s) ? '#' + s : null;
};
export const colorHistory = () => { try { return JSON.parse(storage.get(KEY) || '[]').filter(normalizeHex); } catch (e) { return []; } };
export function pushColor(hex) {
  const c = normalizeHex(hex);
  if (!c) return;
  storage.set(KEY, JSON.stringify([c, ...colorHistory().filter((x) => x !== c)].slice(0, 12)));
}

// ── 색 변환 ──
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function hsvToHex({ h: hh, s, v }) {
  const f = (n) => {
    const k = (n + hh / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return '#' + [f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export function hexToHsv(hex) {
  const n = normalizeHex(hex) || '#000000';
  const r = parseInt(n.slice(1, 3), 16) / 255, g = parseInt(n.slice(3, 5), 16) / 255, b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hh = 0;
  if (d) {
    if (max === r) hh = ((g - b) / d) % 6;
    else if (max === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    hh *= 60;
    if (hh < 0) hh += 360;
  }
  return { h: hh, s: max ? d / max : 0, v: max };
}

/** 영역을 포인터로 끌어서 값을 읽는 작은 도우미 (마우스·터치·펜 모두) */
function dragArea(el, onMove) {
  const read = (e) => {
    const r = el.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    el.focus({ preventScroll: true });
    read(e);
    const move = (ev) => read(ev);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

/** colorPicker({ value, onChange }) → { el, set(hex), get() } */
/** kind: 'text' = 글자색(A + 밑줄색) · 'hl' = 형광펜(가 + 칠한 바탕) — 둘 다 동그라미라 헷갈리던 걸 모양으로 구분해요 */
export function colorPicker({ value = '#1fd17f', onChange, compact = false, title = '', kind = '', glyph = '' } = {}) {
  let cur = normalizeHex(value) || '#1fd17f';
  let hsv = hexToHsv(cur);
  const dot = h('i', { class: 'cp-dot' + (kind ? ` g-${kind}` : '') }, glyph || null);
  const code = h('code', {});
  const trigger = h('button', { type: 'button', class: 'cp-trigger', 'aria-haspopup': 'dialog', ...(title ? { title, 'aria-label': title } : {}) }, dot, code);
  const pop = h('div', { class: 'cp-pop', role: 'dialog', 'aria-label': '색 고르기', hidden: true });
  const el = h('span', { class: 'cp' + (compact ? ' compact' : '') }, trigger, pop);
  const paintTrigger = () => { if (kind) dot.style.setProperty('--c', cur); else dot.style.background = cur; code.textContent = cur; };

  function build() {
    // 색 영역: 가로 = 채도, 세로 = 명도(위가 밝음)
    const sv = h('div', { class: 'cp-sv', tabindex: 0, role: 'slider', 'aria-label': '채도와 명도' }, h('i', { class: 'cp-thumb' }));
    const hue = h('div', { class: 'cp-hue', tabindex: 0, role: 'slider', 'aria-label': '색상', 'aria-valuemin': 0, 'aria-valuemax': 360 }, h('i', { class: 'cp-thumb' }));
    const big = h('i', { class: 'cp-big' });
    const hex = h('input', { class: 'cp-hex', maxlength: 7, spellcheck: 'false', autocomplete: 'off', 'aria-label': '헥스 코드', placeholder: '#1fd17f' });
    const err = h('small', { class: 'cp-err' });

    const draft = () => hsvToHex(hsv);
    let live = false; // 첫 그리기 이후부터는 색을 바꾸는 즉시 적용해요
    const paint = (from) => {
      const c = draft();
      if (live) commit(c);
      sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`;
      sv.firstChild.style.left = `${hsv.s * 100}%`;
      sv.firstChild.style.top = `${(1 - hsv.v) * 100}%`;
      sv.firstChild.style.background = c;
      hue.firstChild.style.left = `${(hsv.h / 360) * 100}%`;
      hue.firstChild.style.background = `hsl(${hsv.h} 100% 50%)`;
      hue.setAttribute('aria-valuenow', String(Math.round(hsv.h)));
      big.style.background = c;
      if (from !== 'hex') hex.value = c;
      hex.classList.remove('bad'); err.textContent = '';
      pop.querySelectorAll('.cp-sw').forEach((b) => b.classList.toggle('on', b.dataset.c === c));
    };
    const setHex = (c) => { const next = hexToHsv(c); if (next.s === 0 || next.v === 0) next.h = hsv.h; hsv = next; paint(); };

    dragArea(sv, (x, y) => { hsv = { ...hsv, s: x, v: 1 - y }; paint(); });
    dragArea(hue, (x) => { hsv = { ...hsv, h: x * 360 }; paint(); });
    // 키보드: 방향키로 조금씩 (Shift 는 크게)
    sv.addEventListener('keydown', (e) => {
      const k = e.shiftKey ? 0.1 : 0.02;
      const d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, k], ArrowDown: [0, -k] }[e.key];
      if (!d) return;
      e.preventDefault();
      hsv = { ...hsv, s: clamp(hsv.s + d[0]), v: clamp(hsv.v + d[1]) }; paint();
    });
    hue.addEventListener('keydown', (e) => {
      const k = e.shiftKey ? 20 : 4;
      const d = { ArrowLeft: -k, ArrowDown: -k, ArrowRight: k, ArrowUp: k }[e.key];
      if (!d) return;
      e.preventDefault();
      hsv = { ...hsv, h: (hsv.h + d + 360) % 360 }; paint();
    });
    hex.addEventListener('input', () => {
      const n = normalizeHex(hex.value);
      const long = hex.value.replace('#', '').length >= 6;
      if (n) { setHex(n); paint('hex'); }
      else { hex.classList.toggle('bad', long); err.textContent = long ? '올바른 헥스코드가 아니에요' : ''; }
    });
    hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); close(); } });

    const sw = (c, title) => h('button', { type: 'button', class: 'cp-sw', 'data-c': c, title: title || c, 'aria-label': title || c, style: `background:${c}`, onClick: () => setHex(c) });
    const hist = colorHistory();
    const eye = window.EyeDropper
      ? h('button', { type: 'button', class: 'cp-eye', title: '화면에서 색 집기', 'aria-label': '스포이트', async onClick() {
          try { const r = await new window.EyeDropper().open(); setHex(r.sRGBHex); } catch (e) { /* 취소 */ }
        } }, '⌖')
      : null;

    pop.replaceChildren(
      sv, hue,
      h('div', { class: 'cp-top' }, big, hex, eye),
      err,
      h('p', { class: 'cp-h' }, '추천 색상'),
      h('div', { class: 'cp-row' }, ...RECOMMENDED.map(([c, n]) => sw(c, n))),
      ...(hist.length ? [h('p', { class: 'cp-h' }, '최근 사용'), h('div', { class: 'cp-row' }, ...hist.map((c) => sw(c)))] : []),
      h('div', { class: 'cp-actions' }, h('button', { type: 'button', class: 'btn ghost', onClick: close }, '닫기')));
    paint();
    live = true;
    return { draft, focus: () => sv.focus({ preventScroll: true }) };
  }

  let api = null, dirty = false, queued = false;
  function commit(c) { // 고르는 즉시 반영 (화면 갱신은 한 프레임에 한 번만)
    const n = normalizeHex(c);
    if (!n || n === cur) return;
    cur = n; dirty = true; paintTrigger();
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; onChange?.(cur); }); }
  }
  const onDoc = (e) => { if (!el.contains(e.target) && !pop.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function open() {
    hsv = hexToHsv(cur);
    openW = window.innerWidth;
    api = build();
    // 팝업을 body 로 빼서 화면 기준(fixed)으로 띄워요 — 부모 칸이 밀리거나 가로로 늘어나지 않아요
    document.body.append(pop);
    pop.classList.add('portal');
    pop.hidden = false;
    if (window.innerWidth > 560) {
      const t = trigger.getBoundingClientRect(), r = pop.getBoundingClientRect();
      const left = Math.min(Math.max(8, t.left), window.innerWidth - r.width - 8);
      let top = t.bottom + 8;
      if (top + r.height > window.innerHeight - 8) top = Math.max(8, t.top - r.height - 8);
      pop.style.left = `${left}px`; pop.style.top = `${top}px`;
    } else { pop.style.left = pop.style.top = ''; }
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    document.addEventListener('scroll', onScroll, true);
    if (!compact) setTimeout(() => api.focus(), 0); // 꾸밈용 작은 피커는 글자 선택을 풀지 않게 포커스를 안 가져와요
  }
  function close() {
    if (dirty) { pushColor(cur); dirty = false; } // 쓴 색은 닫을 때 최근 사용에 기록
    pop.hidden = true;
    if (pop.parentNode !== el) el.append(pop);
    document.removeEventListener('pointerdown', onDoc);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('scroll', onScroll, true);
  }
  let openW = window.innerWidth;
  const onResize = () => { if (window.innerWidth !== openW) close(); }; // 키보드가 올라와도 닫히지 않게
  const onScroll = (e) => { if (window.innerWidth > 560 && !pop.contains(e.target)) close(); };
  if (compact) { // 눌러도 글자 선택이 풀리지 않게
    const keep = (e) => { if (!e.target.closest('input')) e.preventDefault(); };
    trigger.addEventListener('mousedown', keep);
    pop.addEventListener('mousedown', keep);
  }
  trigger.addEventListener('click', () => (pop.hidden ? open() : close()));
  paintTrigger();
  return { el, get: () => cur, set(c) { const n = normalizeHex(c); if (n) { cur = n; hsv = hexToHsv(n); paintTrigger(); } } };
}
