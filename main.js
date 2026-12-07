// 앱 진입점: 라우터 + 상단바 + ASCII 배경
import { createAsciiBg } from './ascii-bg.js';
import { h, $, setMeta, appHref, appPath, appFull } from './util.js';
import { session, sessionReady, onSession, isAdmin, getSite, signOut } from './store.js';

// three.js(CDN) 로딩이 실패해도 사이트는 뜨도록, 배경은 비동기로 붙입니다.
let realBg = null;
const bgState = { shape: 'rings', theme: 'light' };
const bg = {
  setShape(n) { bgState.shape = n; realBg?.setShape(n); },
  setTheme(t) { bgState.theme = t; realBg?.setTheme(t); },
  pulse() { realBg?.pulse(); },
};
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
];

let current = null; // { destroy }
let token = 0;

export function navigate(path, { replace = false } = {}) {
  if (location.hash.slice(1) === path) return render();
  if (replace) location.replace('#' + path);
  else location.hash = path; // hashchange → render
}

// 세션 확인이 멈춰도(네트워크/설정 문제) 화면은 뜨도록 6초 후 진행
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

async function render() {
  const my = ++token;
  const [pathname, qs = ''] = appFull().split('?');
  const query = new URLSearchParams(qs);
  const match = ROUTES.map(([re, load]) => [pathname.match(re), load]).find(([m]) => m);

  current?.destroy?.();
  current = null;
  document.body.classList.remove('dark-skin');
  bg.setTheme('light');
  app.classList.add('leaving');

  await withTimeout(sessionReady, 6000);
  if (my !== token) return;

  // 기본 메타(홈/기타)
  const site = await getSite();
  setMeta({ title: site.ogTitle || site.siteTitle, desc: site.ogDesc, image: site.ogImage || '', url: location.href });

  let result;
  try {
    if (!match) throw new Error('404');
    const mod = await match[1]();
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
  document.getElementById('boot')?.remove();
  app.classList.remove('leaving');
  app.replaceChildren(result.el);
  app.classList.remove('page-in');
  void app.offsetWidth;
  app.classList.add('page-in');
  window.scrollTo(0, 0);
  drawTop();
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
const LOGO_MINI = String.raw` _     ___   ___   ___
| |__ / _ \ / _ \ / __|
|____|\___/ \___/ \___|`;
function drawTop() {
  const user = session.profile;
  const here = appPath();
  top.replaceChildren(
    h('a', { class: 'logo', href: '/', 'data-link': '', 'aria-label': 'LOOG 홈' }, h('pre', { class: 'logo-art', 'aria-hidden': 'true' }, LOGO_MINI), h('i', { class: 'cur', 'aria-hidden': 'true' }, '_')),
    h('nav', { class: 'top-nav' },
      user ? h('a', { href: '/write', 'data-link': '', class: here === '/write' ? 'on' : '' }, '쓰기') : null,
      user && isAdmin() ? h('a', { href: '/admin', 'data-link': '', class: here === '/admin' ? 'on' : '' }, '관리') : null,
      user
        ? h('a', { href: '/me', 'data-link': '', class: 'who' + (here === '/me' ? ' on' : '') }, user.displayName)
        : h('a', { href: '/login', 'data-link': '', class: here === '/login' ? 'on' : '' }, '로그인'))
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
