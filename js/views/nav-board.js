// 메모 보드 네비게이션 — 메모지와 종이학이 콜라주처럼 흩어져 있고, 누르면 종이가 펼쳐집니다.
import { h, rng, hashStr, excerpt, formatDate, clip } from '../util.js';

const COLORS = ['yellow', 'blue', 'pink', 'mint', 'cream'];

function openPaper(post, color, fromEl, go) {
  const rect = fromEl.getBoundingClientRect();
  const overlay = h('div', { class: 'paper-overlay' });
  const sheet = h('article', { class: `paper-sheet ${color} folded` },
    h('button', { class: 'paper-close', type: 'button', 'aria-label': '닫기' }, '×'),
    h('div', { class: 'paper-fold-lines' }),
    h('div', { class: 'paper-content' },
      h('time', {}, formatDate(post.createdAt, false)),
      h('h3', {}, post.title),
      h('p', {}, clip(excerpt(post.body, 220), 160) || '…'),
      h('a', { class: 'btn', href: `/p/${post.id}`, 'data-link': '' }, '펼쳐 읽기 →'))
  );
  sheet.style.setProperty('--from-x', `${rect.left + rect.width / 2 - innerWidth / 2}px`);
  sheet.style.setProperty('--from-y', `${rect.top + rect.height / 2 - innerHeight / 2}px`);
  overlay.append(sheet);
  document.body.append(overlay);
  fromEl.classList.add('lifted');

  const close = () => {
    sheet.classList.add('folded');
    overlay.classList.remove('in');
    fromEl.classList.remove('lifted');
    setTimeout(() => overlay.remove(), 520);
    window.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  window.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  sheet.querySelector('.paper-close').addEventListener('click', close);
  sheet.querySelector('a.btn').addEventListener('click', (e) => {
    e.preventDefault();
    overlay.remove();
    fromEl.classList.remove('lifted');
    window.removeEventListener('keydown', onKey);
    go(post);
  });
  requestAnimationFrame(() => {
    overlay.classList.add('in');
    requestAnimationFrame(() => sheet.classList.remove('folded'));
  });
}

export default function boardNav(posts, { go }) {
  const board = h('div', { class: 'board' });
  posts.forEach((p, i) => {
    const r = rng(hashStr(p.id));
    const color = COLORS[Math.floor(r() * COLORS.length)];
    const crane = i % 3 === 1; // 세 장에 한 장은 종이학
    const rot = (r() - 0.5) * 12;
    const item = h('button', {
      class: `paper ${crane ? 'crane' : 'note'} ${color}`,
      type: 'button',
      style: { '--rot': `${rot.toFixed(1)}deg`, '--dx': `${((r() - 0.5) * 24).toFixed(0)}px`, '--dy': `${((r() - 0.5) * 22).toFixed(0)}px`, '--delay': `${i * 55}ms` },
      'aria-label': `${p.title} 펼치기`,
      onClick() { openPaper(p, color, item, go); },
    },
      crane ? h('i', { class: 'crane-fold' }) : h('i', { class: 'tape' }),
      h('span', { class: 'paper-title' }, clip(p.title, 34))
    );
    board.append(item);
  });
  return board;
}
