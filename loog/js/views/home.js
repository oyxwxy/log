// 홈: 4가지 네비게이터(다이얼 / 지도 / 슬롯 / 메모) 중 하나로 글을 찾아갑니다.
import { h, toast } from '../util.js';
import { listPosts, getSite, DEMO_POSTS, isMember } from '../store.js';
import dialNav from './nav-dial.js';
import mapNav from './nav-map.js';
import slotNav from './nav-slot.js';
import boardNav from './nav-board.js';

const MODES = [
  { id: 'dial',  label: '다이얼', icon: '☎', per: 10,  shape: 'rings',  fn: dialNav },
  { id: 'map',   label: '지도',   icon: '⌖', per: 8,   shape: 'spiral', fn: mapNav },
  { id: 'slot',  label: '슬롯',   icon: '♥', per: 999, shape: 'ico',    fn: slotNav },
  { id: 'board', label: '메모',   icon: '✎', per: 12,  shape: 'knot',   fn: boardNav },
];

export default async function home(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');

  const [site, fetched] = await Promise.all([
    getSite(),
    listPosts().catch((e) => {
      console.error(e);
      toast('글 목록을 불러오지 못했어요. 규칙/인덱스 배포를 확인해 주세요.', 4200);
      return [];
    }),
  ]);
  const demo = fetched.length === 0;
  const all = demo ? DEMO_POSTS : fetched;

  let mode = localStorage.getItem('loog.mode');
  if (!MODES.some((m) => m.id === mode)) mode = ctx.query.get('v') && MODES.some((m) => m.id === ctx.query.get('v')) ? ctx.query.get('v') : 'dial';
  let page = 0;

  const root = h('section', { class: 'home' });
  const hero = h('div', { class: 'home-hero' },
    h('p', { class: 'hand' }, site.tagline),
    demo
      ? h('p', { class: 'demo-note' }, '아직 올라온 로그가 없어서 샘플을 보여주고 있어요. ',
          isMember()
            ? h('a', { href: '/write', 'data-link': '' }, '첫 로그 쓰기 →')
            : h('a', { href: '/login', 'data-link': '' }, '로그인하고 첫 로그 쓰기 →'))
      : null
  );
  const tabs = h('nav', { class: 'mode-tabs', 'aria-label': '보기 방식' });
  const stage = h('div', { class: 'stage' });
  const pager = h('div', { class: 'pager' });
  root.append(hero, tabs, stage, pager);

  const go = (p) => navigate(`/p/${p.id}`);

  function drawTabs() {
    tabs.replaceChildren(
      ...MODES.map((m) =>
        h('button', {
          class: 'tab' + (m.id === mode ? ' on' : ''), type: 'button',
          'aria-pressed': m.id === mode ? 'true' : 'false',
          onClick() {
            if (mode === m.id) return;
            mode = m.id;
            page = 0;
            localStorage.setItem('loog.mode', mode);
            draw();
          },
        }, h('span', { class: 'tab-ico' }, m.icon), h('span', {}, m.label))
      )
    );
  }

  function draw() {
    const m = MODES.find((x) => x.id === mode);
    bg.setShape(m.shape);
    drawTabs();
    const pages = Math.max(1, Math.ceil(all.length / m.per));
    page = Math.min(page, pages - 1);
    const slice = all.slice(page * m.per, page * m.per + m.per);

    stage.classList.remove('swap');
    void stage.offsetWidth;
    stage.classList.add('swap');
    stage.dataset.mode = mode;
    stage.replaceChildren(m.fn(slice, { go, tagline: site.tagline, bg, allPosts: all }));

    pager.replaceChildren();
    if (pages > 1) {
      pager.append(
        h('button', { class: 'pg', type: 'button', disabled: page === 0, 'aria-label': '이전', onClick() { page--; draw(); } }, '◀'),
        h('span', { class: 'pg-info' }, `${page + 1} / ${pages}`),
        h('button', { class: 'pg', type: 'button', disabled: page >= pages - 1, 'aria-label': '다음', onClick() { page++; draw(); } }, '▶')
      );
    }
  }
  draw();

  return { el: root };
}
