// 메모벽 — 프로필(내 페이지 · 다른 사람 페이지)에서 쓴 글을 3D 포스트잇 벽으로 보여줘요.
// 12개씩 한 벽이고, 더 있으면 ◀ ▶ 로 넘겨요. 메모를 누르면 글이 열려요.
import { h } from './util.js';
import { createNav, PAGE } from './nav3d.js';

/** memoWall(posts, go) → { el, destroy } */
export function memoWall(posts, go) {
  let page = 0, inst = null, token = 0, alive = true;
  const el = h('div', { class: 'wall' });

  function draw() {
    inst?.destroy(); inst = null;
    const my = ++token;
    const per = PAGE.memo;
    const pages = Math.max(1, Math.ceil(posts.length / per));
    page = Math.min(page, pages - 1);
    const box = h('div', { class: 'nav-stage', 'data-kind': 'memo' });
    const panel = h('div', { class: 'nav-panel' });
    const pager = h('div', { class: 'pager' });
    if (pages > 1) {
      pager.append(
        h('button', { class: 'pg', type: 'button', disabled: page === 0, 'aria-label': '이전 메모벽', onClick() { page--; draw(); } }, '◀'),
        h('span', { class: 'pg-info' }, `${page + 1} / ${pages}`),
        h('button', { class: 'pg', type: 'button', disabled: page >= pages - 1, 'aria-label': '다음 메모벽', onClick() { page++; draw(); } }, '▶'));
    }
    el.replaceChildren(box, panel, pager);
    createNav('memo', { box, panel, posts: posts.slice(page * per, page * per + per), go })
      .then((i) => { if (!alive || my !== token) i.destroy(); else inst = i; });
  }
  draw();

  return { el, destroy() { alive = false; token++; inst?.destroy(); inst = null; } };
}

/** 메모벽 ↔ 목록 전환 스위치 */
export function viewSwitch(get, set) {
  const seg = h('div', { class: 'seg view-seg', role: 'radiogroup', 'aria-label': '보기 방식' });
  const paint = () => seg.replaceChildren(...[['wall', '메모벽'], ['list', '목록']].map(([id, name]) =>
    h('button', { type: 'button', class: get() === id ? 'on' : '', role: 'radio', 'aria-checked': String(get() === id), onClick() { set(id); paint(); } }, name)));
  paint();
  return seg;
}
