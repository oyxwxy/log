// 앱 진입점: 라우터 + 상단바 + ASCII 3D 월드 배경
import { createWorld, STUB } from './world.js';
import { h, $, setMeta, appHref, appPath, appFull, storage } from './util.js';
import { session, sessionReady, onSession, isAdmin, getSite, signOut } from './store.js';

// three.js(CDN) 로딩이 실패해도 사이트는 뜨도록, 월드는 비동기로 붙입니다. 붙기 전에 받은 요청은 모아 뒀다가 적용해요.
const pending = { focus: ['away', {}], theme: 'light', ascii: storage.get('loog.ascii') !== '0' };
let real = STUB;
const bg = {
  focus(name, opts) { pending.focus = [name, opts || {}]; real.focus(name, opts || {}); },
  setTheme(t) { pending.theme = t; real.setTheme(t); },
  setAscii(on) { pending.ascii = !!on; storage.set('loog.ascii', on ? '1' : '0'); real.setAscii(!!on); },
  get ascii() { return pending.ascii; },
  pulse() { real.pulse(); },
};
// 폰트(둥근모꼴)가 준비된 뒤에 글자 아틀라스를 만들어야 ASCII 문자가 예쁘게 찍혀요 (최대 2.5초 대기)
const fontReady = Promise.race([document.fonts?.load?.('32px "DungGeunMo"').catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
fontReady.then(() => createWorld($('#world')))
  .then((w) => { real = w; w.setTheme(pending.theme); w.setAscii(pending.ascii); w.focus(...pending.focus); document.body.classList.toggle('no-world', !w.ok); })
  .catch((e) => { console.warn('world disabled', e); const cv = $('#world'); if (cv) cv.style.display = 'none'; document.body.classList.add('no-world'); });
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
  bg.focus('away');
  document.body.dataset.route = pathname === '/' ? 'home' : pathname.split('/')[1] || 'home';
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
    bg.focus('away');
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
window.addEventListener('hashchange', () => render().catch((e) => console.error('render failed', e)));

// ── 상단바 / 푸터 ──
const top = $('#topbar');
function drawTop() {
  const user = session.profile;
  const here = appPath();
  top.replaceChildren(
    h('a', { class: 'logo', href: '/', 'data-link': '', 'aria-label': 'LOOG 홈' }, 'LOOG', h('i', { class: 'cur' }, '_')),
    h('nav', { class: 'top-nav' },
      user ? h('a', { href: '/write', 'data-link': '', class: here === '/write' ? 'on' : '' }, '쓰기') : null,
      user && isAdmin() ? h('a', { href: '/admin', 'data-link': '', class: here === '/admin' ? 'on' : '' }, '관리') : null,
      user
        ? h('a', { href: '/me', 'data-link': '', class: 'who' + (here === '/me' ? ' on' : '') },
            user.avatar
              ? h('img', { class: 'who-ava', src: user.avatar, alt: '', referrerpolicy: 'no-referrer' })
              : h('i', { class: 'who-ava ph' }, [...user.displayName][0]?.toUpperCase() || '·'),
            h('span', {}, user.displayName))
        : h('a', { href: '/login', 'data-link': '', class: here === '/login' ? 'on' : '' }, '로그인'))
  );
}
onSession(drawTop);
drawTop();

const skinBtn = h('button', { class: 'bg-toggle', type: 'button', title: '배경을 ASCII / 3D 로 바꿔요' });
const drawSkinBtn = () => { skinBtn.textContent = bg.ascii ? '[ ASCII ]' : '[ 3D ]'; };
skinBtn.addEventListener('click', () => { bg.setAscii(!bg.ascii); drawSkinBtn(); });
drawSkinBtn();
$('#foot').append(
  h('span', {}, '© LOOG'),
  h('span', { class: 'dot' }, '·'),
  h('span', {}, 'a little archive of logs'),
  h('span', { class: 'dot' }, '·'),
  skinBtn
);

render().catch((e) => console.error('render failed', e));
