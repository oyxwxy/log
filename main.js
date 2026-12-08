// 앱 진입점: 라우터 + 상단바 + ASCII 배경
import { createAsciiBg } from './ascii-bg.js';
import { h, $, setMeta, appHref, appPath, appFull } from './util.js';
import { session, sessionReady, onSession, isAdmin, getSite, signOut } from './store.js';
import { createTransition } from './transition.js';
import { isDark, nextTheme, setTheme } from './theme.js';

// three.js(CDN) 로딩이 실패해도 사이트는 뜨도록, 배경은 비동기로 붙입니다.
let realBg = null;
const bgState = { shape: 'rings', theme: 'light' };
const bgCanvas = $('#ascii-bg');
// 배경 글자는 어두운 화면(다크 모드 · 터미널 모양 글)에서 조금 더 차분하게
const toneBg = () => bgCanvas.classList.toggle('on-dark', isDark() || bgState.theme === 'dark');
const bg = {
  setShape(n) { bgState.shape = n; realBg?.setShape(n); },
  setTheme(t) { bgState.theme = t; realBg?.setTheme(t); toneBg(); },
  pulse() { realBg?.pulse(); },
};
window.addEventListener('loog:theme', toneBg);
toneBg();
const mosaic = createTransition();
createAsciiBg($('#ascii-bg'))
  .then((r) => { realBg = r; r.setTheme(bgState.theme); r.setShape(bgState.shape); })
  .catch((e) => { console.warn('ascii bg disabled', e); $('#ascii-bg').style.display = 'none'; });
const app = $('#app');

const ROUTES = [
  [/^\/?$/, () => import('./home.js')],
  [/^\/p\/([\w-]+)\/?$/, () => import('./post.js')],
  [/^\/write\/?$/, () => import('./editor.js')],
  [/^\/edit\/([\w-]+)\/?$/, () => import('./editor.js')],
  [/^\/login\/?$/, () => import('./auth.js')],
  [/^\/me\/?$/, () => import('./me.js')],
  [/^\/u\/([\w-]+)\/?$/, () => import('./user.js')],
  [/^\/admin\/?$/, () => import('./admin.js')],
  [/^\/game\/?$/, () => import('./game.js')],
];

let current = null; // { destroy }
let token = 0;
let firstRender = true;

export function navigate(path, { replace = false } = {}) {
  if (location.hash.slice(1) === path) return render();
  if (replace) location.replace('#' + path);
  else location.hash = path; // hashchange → render
}

// 세션 확인이 멈춰도(네트워크/설정 문제) 화면은 뜨도록 6초 후 진행
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

// 화면 전환: ASCII 모자이크가 화면을 덮는 동안 새 화면을 준비하고, 다 되면 모자이크가 걷히며 새 화면이 나타나요.
async function render() {
  const my = ++token;
  const [pathname, qs = ''] = appFull().split('?');
  const query = new URLSearchParams(qs);
  const match = ROUTES.map(([re, load]) => [pathname.match(re), load]).find(([m]) => m);

  const covered = firstRender ? Promise.resolve() : mosaic.cover();
  const modP = match ? match[1]().catch((e) => e) : Promise.resolve(null); // 덮이는 동안 화면 코드도 미리 받아요
  await Promise.all([covered, withTimeout(sessionReady, 6000)]);
  if (my !== token) return;

  current?.destroy?.();
  current = null;
  document.body.classList.remove('dark-skin');
  bg.setTheme('light');

  // 기본 메타(홈/기타)
  const site = await getSite();
  if (my !== token) return;
  setMeta({ title: site.ogTitle || site.siteTitle, desc: site.ogDesc, image: site.ogImage || '', url: location.href });

  let result;
  try {
    if (!match) throw new Error('404');
    const mod = await modP;
    if (mod instanceof Error) throw mod;
    result = await mod.default({
      params: match[0].slice(1),
      query,
      navigate,
      bg,
    });
  } catch (e) {
    if (e.message !== '404') console.error(e);
    bg.setShape('rings');
    result = {
      el: h('div', { class: 'notfound' },
        h('h1', {}, e.message === '404' ? '404' : '앗'),
        h('p', { class: 'hand' }, e.message === '404' ? '없는 페이지예요.' : '불러오는 중 문제가 생겼어요.'),
        h('a', { class: 'btn', href: '/', 'data-link': '' }, '홈으로')),
    };
  }
  if (my !== token) {
    result?.destroy?.();
    return;
  }
  current = result;
  if (firstRender) { mosaic.hold(); firstRender = false; } // 첫 화면: 로딩 글자 → 모자이크 → 걷힘
  document.getElementById('boot')?.remove();
  app.replaceChildren(result.el);
  app.classList.remove('page-in');
  void app.offsetWidth;
  app.classList.add('page-in');
  window.scrollTo(0, 0);
  drawTop();
  await mosaic.reveal();
}

// ── 링크 가로채기 ──
// 화면 코드는 href="/p/abc" 처럼 앱 경로로 쓰고, 여기서 실제 href(기준 경로 포함)로 바꿔 줍니다.
function fixLinks() {
  document.querySelectorAll('a[data-link]:not([data-app-path])').forEach((a) => {
    const p = a.getAttribute('href');
    if (p && p.startsWith('/')) {
      a.dataset.appPath = p;
      a.setAttribute('href', appHref(p));
    }
  });
}
new MutationObserver(fixLinks).observe(document.body, { childList: true, subtree: true });
fixLinks();

document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[data-link]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  const p = a.dataset.appPath;
  if (!p) return;
  e.preventDefault();
  navigate(p);
});
window.addEventListener('hashchange', render);

// ── 상단바 / 푸터 ──
const top = $('#topbar');
function drawTop() {
  const user = session.profile;
  const here = appPath();
  top.replaceChildren(
    h('a', { class: 'logo', href: '/', 'data-link': '', 'aria-label': 'LOOG 홈' }, 'LOOG', h('i', { class: 'cur' }, '_')),
    h('nav', { class: 'top-nav' },
      h('a', { href: '/game', 'data-link': '', class: here === '/game' ? 'on' : '' }, '게임'),
      user ? h('a', { href: '/write', 'data-link': '', class: here === '/write' ? 'on' : '' }, '쓰기') : null,
      user && isAdmin() ? h('a', { href: '/admin', 'data-link': '', class: here === '/admin' ? 'on' : '' }, '관리') : null,
      user
        ? h('a', { href: '/me', 'data-link': '', class: 'me-link' + (here === '/me' ? ' on' : '') }, user.displayName)
        : h('a', { href: '/login', 'data-link': '', class: here === '/login' ? 'on' : '' }, '로그인'),
      h('button', {
        type: 'button', class: 'theme-btn', title: isDark() ? '라이트 모드로' : '다크 모드로', 'aria-label': isDark() ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기',
        async onClick() {
          const to = nextTheme();
          await mosaic.cover(300);   // 모자이크로 덮고 → 테마를 바꾸고 → 걷어요
          setTheme(to);
          drawTop();
          await mosaic.reveal(420);
        },
      }, isDark() ? '☀' : '☾'))
  );
}
onSession(drawTop);
drawTop();

$('#foot').append(
  h('span', {}, '© LOOG'),
  h('span', { class: 'dot' }, '·'),
  h('span', {}, 'a little archive of logs')
);

render();
