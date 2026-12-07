// 자체 컬러피커 — 슬라이더 없이: 헥스코드 입력 · 색 격자 · 추천 색상 · 최근 사용(최종 적용한 색) 기록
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
function hsl(hh, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + hh / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
const GRID = [];
[90, 78, 66, 54, 42, 30].forEach((l) => { const row = []; for (let hh = 0; hh < 360; hh += 15) row.push(hsl(hh, l > 80 ? 90 : 80, l)); GRID.push(row); });
GRID.push(['#ffffff', '#f1f4f2', '#dfe5e2', '#c9d3ce', '#aab4af', '#8a9490', '#6b7571', '#4d5551', '#343a37', '#222826', '#161a18', '#111513']);

/** colorPicker({ value, onChange }) → { el, set(hex), get() } */
export function colorPicker({ value = '#1fd17f', onChange } = {}) {
  let cur = normalizeHex(value) || '#1fd17f';
  let draft = cur;
  const dot = h('i', { class: 'cp-dot' });
  const code = h('code', {});
  const trigger = h('button', { type: 'button', class: 'cp-trigger', 'aria-haspopup': 'dialog' }, dot, code);
  const pop = h('div', { class: 'cp-pop', role: 'dialog', 'aria-label': '색 고르기', hidden: true });
  const el = h('span', { class: 'cp' }, trigger, pop);

  const paintTrigger = () => { dot.style.background = cur; code.textContent = cur; };

  function build() {
    const big = h('i', { class: 'cp-big' });
    const hex = h('input', { class: 'cp-hex', maxlength: 7, spellcheck: 'false', autocomplete: 'off', 'aria-label': '헥스 코드', placeholder: '#1fd17f' });
    const err = h('small', { class: 'cp-err' });
    const sync = (src) => {
      big.style.background = draft;
      if (src !== 'hex') hex.value = draft;
      hex.classList.remove('bad'); err.textContent = '';
      pop.querySelectorAll('.cp-sw').forEach((b) => b.classList.toggle('on', b.dataset.c === draft));
    };
    const pick = (c) => { draft = c; sync(); };
    hex.addEventListener('input', () => {
      const n = normalizeHex(hex.value);
      if (n) { draft = n; sync('hex'); } else { hex.classList.toggle('bad', hex.value.replace('#', '').length >= 6); err.textContent = hex.value.replace('#', '').length >= 6 ? '올바른 헥스코드가 아니에요' : ''; }
    });
    hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    const sw = (c, title) => h('button', { type: 'button', class: 'cp-sw', 'data-c': c, title: title || c, 'aria-label': title || c, style: `background:${c}`, onClick: () => pick(c) });

    const hist = colorHistory();
    pop.replaceChildren(
      h('div', { class: 'cp-top' }, big, hex),
      err,
      h('p', { class: 'cp-h' }, '색 격자'),
      h('div', { class: 'cp-grid' }, ...GRID.flat().map((c) => sw(c))),
      h('p', { class: 'cp-h' }, '추천 색상'),
      h('div', { class: 'cp-row' }, ...RECOMMENDED.map(([c, n]) => sw(c, n))),
      h('p', { class: 'cp-h' }, '최근 사용'),
      hist.length ? h('div', { class: 'cp-row' }, ...hist.map((c) => sw(c))) : h('p', { class: 'cp-empty' }, '아직 적용한 색이 없어요.'),
      h('div', { class: 'cp-actions' },
        h('button', { type: 'button', class: 'btn ghost', onClick: close }, '취소'),
        h('button', { type: 'button', class: 'btn', onClick: apply }, '적용')));
    sync();
    return hex;
  }
  function apply() {
    const n = normalizeHex(draft);
    if (!n) return;
    cur = n; pushColor(n); paintTrigger(); close(); onChange?.(cur);
  }
  const onDoc = (e) => { if (!el.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function open() {
    draft = cur;
    const hex = build();
    pop.hidden = false;
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    setTimeout(() => hex.focus({ preventScroll: true }), 0);
  }
  function close() {
    pop.hidden = true;
    document.removeEventListener('pointerdown', onDoc);
    document.removeEventListener('keydown', onKey);
  }
  trigger.addEventListener('click', () => (pop.hidden ? open() : close()));
  paintTrigger();
  return { el, get: () => cur, set(c) { const n = normalizeHex(c); if (n) { cur = n; paintTrigger(); } } };
}
