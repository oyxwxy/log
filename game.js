// 랜덤 뽑기 게임 — 3D 슬롯머신. 규칙·코인 계산은 nav3d.js 의 slot() 안에 있어요.
import { h } from './util.js';
import { listPosts, DEMO_POSTS } from './store.js';
import { createNav, GAME } from './nav3d.js';

export default async function game(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  bg.setShape('rings');
  let alive = true;

  let posts = [];
  try { posts = await listPosts(60); } catch (e) { console.error(e); }
  const isDemo = !posts.length;
  if (isDemo) posts = DEMO_POSTS;

  const box = h('div', { class: 'nav-stage game-stage', 'data-kind': 'slot' });
  const panel = h('div', { class: 'nav-panel' });
  const root = h('section', { class: 'game-page' },
    h('h1', { class: 'page-h' }, '랜덤 뽑기'),
    h('p', { class: 'hint game-lead' }, '레버를 당겨 같은 모양을 맞추고, 뽑힌 글을 읽어 보세요.'),
    isDemo ? h('p', { class: 'demo-note' }, '아직 글이 없어서 샘플 글로 돌아가요.') : null,
    box, panel,
    h('details', { class: 'game-rules' },
      h('summary', {}, '게임 규칙'),
      h('ul', {},
        h('li', {}, `코인 ${GAME.start}개로 시작해요. 한 판에 코인 1개.`),
        h('li', {}, `멈춘 3칸의 모양(♥ ★ ◆ ▲)이 모두 같으면 코인 +${GAME.prize3}, 2개가 같으면 +${GAME.prize2}(본전), 다 다르면 꽝.`),
        h('li', {}, `뽑힌 글을 열어 읽으면 코인 +${GAME.readBonus} (한 판에 한 번).`),
        h('li', {}, '코인과 최고 기록은 이 브라우저에 저장돼요. 코인이 0이 되면 새 게임으로 다시 시작해요.'))),
    h('p', { class: 'row-c' }, h('a', { class: 'btn ghost', href: '/', 'data-link': '' }, '← 타임라인으로')));

  let inst = null;
  createNav('slot', { box, panel, posts, go: (p) => navigate(`/p/${p.id}`) })
    .then((i) => { if (!alive) i.destroy(); else inst = i; });

  return { el: root, destroy() { alive = false; inst?.destroy(); inst = null; } };
}
