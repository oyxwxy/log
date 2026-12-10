// 글자 크기 리모콘 — 글 화면 한쪽에 떠 있는 작은 조절기예요. (이 브라우저에만 기억돼요)
//  Aa 버튼으로 펴고 접고, 펼치면 − / + / 기본 / 슬라이더로 본문 글자 크기를 바꿔요. 제목줄을 잡고 끌어서 옮길 수도 있어요.
import { h, storage, makeDraggable } from './util.js';

const KEY = 'loog.fs';
const MIN = 80, MAX = 180, STEP = 5;
const clampPct = (v) => Math.max(MIN, Math.min(MAX, Math.round(v / STEP) * STEP));
export const savedScale = () => { const v = Number(storage.get(KEY)); return Number.isFinite(v) && v >= MIN && v <= MAX ? v : 100; };

/** target: 글자 크기를 바꿀 요소(글 카드 .post). 반환: { destroy } — el 은 이미 body 에 붙어요 */
export function fontRemote(target) {
  let pct = savedScale(), open = false;
  const apply = () => { target.style.setProperty('--fs', String(pct / 100)); };
  apply();

  const out = h('output', { class: 'fs-pct', 'aria-live': 'polite' });
  const range = h('input', { type: 'range', min: MIN, max: MAX, step: STEP, 'aria-label': '글자 크기', onInput() { set(Number(range.value)); } });
  const set = (v) => { pct = clampPct(v); range.value = pct; out.textContent = `${pct}%`; apply(); storage.set(KEY, String(pct)); };
  const btn = (label, title, fn, cls = '') => h('button', { type: 'button', class: ('fs-b ' + cls).trim(), title, 'aria-label': title, onClick: fn }, label);

  const grip = h('span', { class: 'fs-grip', title: '끌어서 옮겨요' }, '⠿ 글자 크기');
  const panel = h('div', { class: 'fs-panel', hidden: true },
    h('div', { class: 'fs-row' }, btn('A−', '글자 작게', () => set(pct - STEP), 'fs-sm'), out, btn('A+', '글자 크게', () => set(pct + STEP), 'fs-lg'), btn('↺', '기본 크기로', () => set(100))),
    range);
  const toggle = h('button', { type: 'button', class: 'fs-toggle', 'aria-expanded': 'false', 'aria-label': '글자 크기 리모콘', title: '글자 크기',
    onClick() { open = !open; paint(); } }, 'Aa');
  const head = h('div', { class: 'fs-head' }, grip, btn('✕', '접기', () => { open = false; paint(); }));
  const box = h('div', { class: 'fs-remote' }, toggle, h('div', { class: 'fs-card' }, head, panel));
  const paint = () => {
    box.classList.toggle('open', open);
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { open = false; paint(); toggle.focus(); } });
  set(pct); paint();
  makeDraggable(box, head);
  document.body.append(box);
  return { destroy() { box.remove(); target.style.removeProperty('--fs'); } };
}
