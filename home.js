// 홈 — 3D 월드 전체화면. 글 목록 없이 ☎ 다이얼 / ⌖ 지도 / ♥ 슬롯 / ✎ 메모 로만 글에 접근
import { h, toast, storage, formatDate, clip } from './util.js';
import { listPosts, DEMO_POSTS } from './store.js';
import { accentFor } from './skins.js';

const MODES = [
  { id: 'dial', ic: '☎︎', name: '다이얼', per: 10, hint: 'HOLE > DRAG CW' },
  { id: 'map',  ic: '⌖',       name: '지도',   per: 8,  hint: 'PIN > CLICK' },
  { id: 'slot', ic: '♥︎', name: '슬롯',   per: 0,  hint: 'LEVER > PULL / SPACE' },
  { id: 'ring', ic: '✎︎', name: '메모',   per: 12, hint: 'NOTE > DRAG / CLICK' },
];

export default async function home(ctx) {
  const { bg, navigate } = ctx;
  document.body.classList.add('is-home');

  let posts = await listPosts().catch((e) => { console.error(e); toast('목록 불러오기 실패'); return []; });
  const demo = posts.length === 0;
  if (demo) posts = DEMO_POSTS;

  let mode = storage.get('loog.mode');
  if (!MODES.some((m) => m.id === mode)) mode = ctx.query.get('v') && MODES.some((m) => m.id === ctx.query.get('v')) ? ctx.query.get('v') : 'dial';
  const page = { dial: 0, map: 0, ring: 0, slot: 0 };

  const root = h('section', { class: 'stage' });
  const capture = h('div', { class: 'capture' });
  const tip = h('div', { class: 'tip' });
  const hint = h('div', { class: 'hint mono' });
  const slotbar = h('div', { class: 'slotbar' });
  const dock = h('nav', { class: 'dock', 'aria-label': 'navigator' });
  const pager = h('div', { class: 'pager mono' });
  const asciiBtn = h('button', { class: 'chip-btn mono', type: 'button' });
  const pullBtn = h('button', { class: 'btn', type: 'button', onClick() { bg.pullSlot(); } }, 'PULL');
  root.append(capture, tip, hint, slotbar, h('div', { class: 'dock-wrap' }, pager, dock), h('div', { class: 'tools' }, asciiBtn));
  if (demo) root.append(h('div', { class: 'demo-tag mono' }, 'SAMPLE'));

  const open = (p) => navigate(`/p/${p.id}`);

  function drawAscii() { asciiBtn.textContent = bg.ascii ? '[ ASCII ]' : '[ 3D ]'; }
  asciiBtn.addEventListener('click', () => { bg.setAscii(!bg.ascii); drawAscii(); });
  drawAscii();

  function apply() {
    const m = MODES.find((x) => x.id === mode);
    bg.focus(mode);
    hint.textContent = m.hint;
    hint.classList.remove('in'); void hint.offsetWidth; hint.classList.add('in');
    dock.replaceChildren(
      ...MODES.map((x) =>
        h('button', {
          class: 'dock-btn' + (x.id === mode ? ' on' : ''), type: 'button', 'aria-pressed': x.id === mode ? 'true' : 'false',
          onClick() { if (mode !== x.id) { mode = x.id; storage.set('loog.mode', mode); slotbar.replaceChildren(); apply(); } },
        }, h('span', { class: 'ic' }, x.ic), h('span', { class: 'nm' }, x.name))
      ),
      ...(mode === 'slot' ? [pullBtn] : [])
    );
    if (mode === 'slot') {
      bg.setData('slot', posts);
      pager.replaceChildren();
    } else {
      const pages = Math.max(1, Math.ceil(posts.length / m.per));
      page[mode] = Math.min(page[mode], pages - 1);
      bg.setData(mode, posts.slice(page[mode] * m.per, (page[mode] + 1) * m.per));
      pager.replaceChildren(
        ...(pages > 1
          ? [
              h('button', { type: 'button', disabled: page[mode] === 0, 'aria-label': 'prev', onClick() { page[mode]--; apply(); } }, '<'),
              h('span', {}, `${String(page[mode] + 1).padStart(2, '0')}/${String(pages).padStart(2, '0')}`),
              h('button', { type: 'button', disabled: page[mode] >= pages - 1, 'aria-label': 'next', onClick() { page[mode]++; apply(); } }, '>'),
            ]
          : [])
      );
    }
  }

  bg.handlers.open = open;
  bg.handlers.hover = (info) => {
    if (!info) { tip.classList.remove('on'); return; }
    const p = info.post;
    tip.style.setProperty('--c', accentFor(p));
    tip.replaceChildren(h('b', {}, clip(p.title, 40)), h('span', { class: 'mono' }, `${p.authorName || ''} ${formatDate(p.createdAt, false)}`));
    tip.style.transform = `translate(${Math.min(info.x + 16, innerWidth - 240)}px, ${Math.max(info.y - 10, 70)}px)`;
    tip.classList.add('on');
  };
  bg.handlers.slot = (results) => {
    if (!results) { slotbar.replaceChildren(); return; }
    slotbar.replaceChildren(
      ...results.map((p, i) =>
        h('button', { class: 'slot-hit' + (p ? '' : ' none'), type: 'button', disabled: !p, style: p ? { '--c': accentFor(p) } : null, onClick() { open(p); } },
          h('span', { class: 'mono' }, String(i + 1).padStart(2, '0')), p ? clip(p.title, 18) : '—')
      )
    );
  };

  // 포인터: 캡처 영역의 좌표를 월드로 전달
  capture.addEventListener('pointerdown', (e) => {
    if (bg.down(e.clientX, e.clientY)) { capture.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  capture.addEventListener('pointermove', (e) => { capture.style.cursor = bg.move(e.clientX, e.clientY) || ''; });
  const end = (e) => { bg.up(e.clientX, e.clientY); };
  capture.addEventListener('pointerup', end);
  capture.addEventListener('pointercancel', end);
  capture.addEventListener('pointerleave', () => bg.leave());

  const onKey = (e) => {
    if (e.code === 'Space' && mode === 'slot' && !/input|textarea|button|select/i.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      bg.pullSlot();
    }
  };
  window.addEventListener('keydown', onKey);

  // WebGL을 못 쓰는 환경: 최소 대체 링크 목록
  bg.ready?.then(() => {
    if (bg.ok) return;
    root.append(h('ul', { class: 'fallback mono' }, ...posts.slice(0, 40).map((p) => h('li', {}, h('a', { href: `/p/${p.id}`, 'data-link': '' }, p.title)))));
  });

  apply();
  return {
    el: root,
    destroy() {
      document.body.classList.remove('is-home');
      window.removeEventListener('keydown', onKey);
      bg.handlers.hover = bg.handlers.open = bg.handlers.slot = null;
    },
  };
}
