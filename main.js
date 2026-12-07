// 앱 진입점: 해시 라우터 + 상단바 + 3D 월드
import { createWorld, STUB } from './world.js';
import { h, $, setMeta, appHref, appPath, appFull } from './util.js';
import { session, sessionReady, onSession, isAdmin, isMember, getSite } from './store.js';

// ───────────── 월드 (three.js 로딩이 실패해도 사이트는 동작) ─────────────
const pending = { focus: ['away', {}], data: {}, ascii: true };
let real = STUB;
const bg = {
  handlers: {},
  get ok() { return real.ok; },
  get ascii() { return real.ascii; },
  focus(name, opts) { pending.focus = [name, opts || {}]; real.focus(name, opts || {}); },
  setData(kind, arr) { pending.data[kind] = arr; real.setData(kind, arr); },
  setAscii(on) { pending.ascii = on; real.setAscii(on); },
  pullSlot() { real.pullSlot(); },
  down: (x, y) => real.down(x, y),
  move: (x, y) => real.move(x, y),
  up: (x, y) => real.up(x, y),
  leave: () => real.leave(),
  pulse: () => real.pulse(),
  ready: null,
};
const fontsReady = Promise.race([document.fonts?.load?.('16px NeoDunggeunmo').catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
bg.ready = fontsReady.then(() => createWorld($('#world'), $('#labels')))
  .then((w) => {
    real = w;
    w.handlers = bg.handlers;
    Object.entries(pending.data).forEach(([k, v]) => w.setData(k, v));
    w.setAscii(pending.ascii);
    w.focus(...pending.focus);
    document.body.classList.toggle('no-world', !w.ok);
  })
  .catch(() => document.body.classList.add('no-world'));

// ───────────── 라우터 ─────────────
const app = $('#app');
const ROUTES = [
  [/^\/?$/, () => import('./home.js')],
  [/^\/p\/([\w-]+)\/?$/, () => import('./post.js')],
  [/^\/write\/?$/, () => import('./editor.js')],
  [/^\/edit\/([\w-]+)\/?$/, () => import('./editor.js')],
  [/^\/login\/?$/, () => import('./auth.js')],
  [/^\/me\/?$/, () => import('./me.js')],
  [/^\/admin\/?$/, () => import('./admin.js')],
];
let current = null;
let token = 0;

export function navigate(path, { replace = false } = {}) {
  if (location.hash.slice(1) === path) return render();
  if (replace) location.replace('#' + path);
  else location.hash = path;
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

async function render() {
  const my = ++token;
  const [pathname, qs = ''] = appFull().split('?');
  const query = new URLSearchParams(qs);
  const match = ROUTES.map(([re, load]) => [pathname.match(re), load]).find(([m]) => m);

  current?.destroy?.();
  current = null;
  bg.handlers.hover = bg.handlers.open = bg.handlers.slot = null;
  bg.focus('away');
  document.body.dataset.route = pathname === '/' ? 'home' : pathname.split('/')[1] || 'home';

  await withTimeout(sessionReady, 6000);
  if (my !== token) return;
  const site = await getSite();
  setMeta({ title: site.ogTitle || site.siteTitle, desc: site.ogDesc, image: site.ogImage || '', url: location.href });

  let result;
  try {
    if (!match) throw new Error('404');
    const mod = await match[1]();
    result = await mod.default({ params: match[0].slice(1), query, navigate, bg });
  } catch (e) {
    if (e.message !== '404') console.error(e);
    result = {
      el: h('div', { class: 'panel narrow center' },
        h('p', { class: 'mono big' }, e.message === '404' ? '404' : 'ERROR'),
        h('a', { class: 'btn', href: '/', 'data-link': '' }, '홈')),
    };
  }
  if (my !== token) { result?.destroy?.(); return; }
  current = result;
  document.getElementById('boot')?.remove();
  app.replaceChildren(result.el);
  app.classList.remove('page-in');
  void app.offsetWidth;
  app.classList.add('page-in');
  window.scrollTo(0, 0);
  drawTop();
}

// href="/p/abc" 를 '#/p/abc' 로 바꿔 주고 클릭은 라우터로 처리
function fixLinks() {
  document.querySelectorAll('a[data-link]:not([data-app-path])').forEach((a) => {
    const p = a.getAttribute('href');
    if (p && p.startsWith('/')) { a.dataset.appPath = p; a.setAttribute('href', appHref(p)); }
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

// ───────────── 상단바 ─────────────
const top = $('#topbar');
const LOGO_MINI = String.raw` _     ___   ___   ___
| |__ / _ \ / _ \ / __|
|____|\___/ \___/ \___|`;
function drawTop() {
  const me = session.profile;
  const here = appPath();
  const link = (href, text, cls = '') => h('a', { href, 'data-link': '', class: cls + (here === href ? ' on' : '') }, text);
  top.replaceChildren(
    h('a', { class: 'logo', href: '/', 'data-link': '', 'aria-label': 'LOOG' }, h('pre', { class: 'logo-mini', 'aria-hidden': 'true' }, LOGO_MINI), h('i', { class: 'cur', 'aria-hidden': 'true' }, '_')),
    h('nav', { class: 'top-nav' },
      me ? link('/write', '쓰기') : null,
      me && isAdmin() ? link('/admin', '관리') : null,
      me
        ? h('a', { href: '/me', 'data-link': '', class: 'who' + (here === '/me' ? ' on' : '') },
            me.avatar ? h('img', { src: me.avatar, alt: '', referrerpolicy: 'no-referrer' }) : h('i', { class: 'av' }, [...me.displayName][0] || '·'),
            h('span', {}, me.displayName))
        : link('/login', '로그인'))
  );
}
onSession(drawTop);
drawTop();

render();
