// 홈: 공용 타임라인 + 3D 둘러보기(다이얼 · 슬롯 · 지도 · 메모). 글은 실시간으로 올라옵니다.
import { h, toast, mdLite, formatDate, clip, imageToAscii, storage, prefersReducedMotion } from './util.js';
import { subscribePosts, DEMO_POSTS, createPost, session, isMember, onSession } from './store.js';
import { createHero } from './hero3d.js';
import { createNav, accentOf, GREEN, PINK, PAGE } from './nav3d.js';
import { SKINS } from './skins.js';

const MODES = [
  { id: 'feed', label: '타임라인', icon: '≡' },
  { id: 'dial', label: '다이얼', icon: '☎' },
  { id: 'slot', label: '슬롯', icon: '♥' },
  { id: 'map', label: '지도', icon: '⌖' },
  { id: 'memo', label: '메모', icon: '✎' },
];

const LOGO = String.raw` _      ___   ___   ____
| |    / _ \ / _ \ / ___|
| |   | | | | | | | |  _
| |___| |_| | |_| | |_| |
|_____|\___/ \___/ \____|`;

function cube(name, acc) {
  const face = (cls) => h('i', { class: cls }, [...(name || '?')][0].toUpperCase());
  return h('span', { class: 'cube-wrap', style: `--acc:${acc}`, 'aria-hidden': 'true' },
    h('span', { class: 'cube' }, face('f'), face('b'), face('r'), face('l'), face('t'), face('d')));
}

export default async function home(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  let alive = true;
  const go = (p) => navigate(`/p/${p.id}`);

  let mode = storage.get('loog.mode');
  const qv = ctx.query.get('v');
  if (!MODES.some((m) => m.id === mode)) mode = 'feed';
  if (qv && MODES.some((m) => m.id === qv)) mode = qv;
  let page = 0;
  let all = [];
  let demo = false;

  // ── 히어로 (타임라인 화면에서만) ──
  const stage = h('div', { class: 'hero-3d' });
  const counts = h('span', {}, '…');
  const tick = h('div', { class: 'ticker', 'aria-hidden': 'true' }, h('div', { class: 'ticker-in' }));
  const fillTicker = () => {
    tick.firstChild.textContent = `◎ LOOG — 누구나 한 줄 남기는 가상의 타임라인 ◎ ${counts.textContent} ◎ signal is alive ◎ `.repeat(4);
  };
  const hero = h('header', { class: 'hero' }, stage,
    h('div', { class: 'hero-copy' },
      h('pre', { class: 'ascii-logo', 'aria-label': 'LOOG' }, LOGO),
      h('p', {}, '여기는 가상의 세계. 들어와서 한 줄, 혹은 한 장의 ASCII를 남겨 두세요.')),
    tick);
  let hero3d = null, heroToken = 0;
  function mountHero() {
    if (hero3d) return;
    const my = ++heroToken;
    createHero(stage).then((r) => { if (!alive || my !== heroToken || mode !== 'feed') r.destroy(); else hero3d = r; });
  }
  function unmountHero() { heroToken++; hero3d?.destroy(); hero3d = null; }

  // ── 작성창 ──
  let accent = session.profile?.accent || storage.get('loog.accent') || GREEN;
  let skin = storage.get('loog.skin') || 'sticky';
  if (!SKINS.some((s) => s.id === skin)) skin = 'sticky';
  const composer = h('section', { class: 'composer' });
  function drawComposer() {
    if (!isMember()) {
      composer.replaceChildren(h('p', { class: 'guest' }, '읽는 건 누구나. 말을 걸려면 ', h('a', { href: '/login', 'data-link': '' }, '로그인 →')));
      return;
    }
    const ta = h('textarea', { rows: 3, maxlength: 4000, placeholder: '지금 이 세계에 남길 한 줄…' });
    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': '포인트 색' });
    const skins = h('div', { class: 'skin-chips', role: 'radiogroup', 'aria-label': '글 모양' });
    const color = h('input', { type: 'color', value: accent, 'aria-label': '직접 고르기' });
    const paint = () => {
      composer.style.setProperty('--acc', accent);
      swatches.replaceChildren(...[GREEN, PINK].map((c) =>
        h('button', { type: 'button', class: 'sw' + (accent.toLowerCase() === c ? ' on' : ''), style: `--c:${c}`, 'aria-label': c === GREEN ? '초록' : '핑크',
          onClick() { accent = c; color.value = c; storage.set('loog.accent', c); paint(); } })), color);
      skins.replaceChildren(...SKINS.map((k) =>
        h('button', { type: 'button', class: 'chip-btn' + (skin === k.id ? ' on' : ''), title: k.desc, 'aria-pressed': skin === k.id ? 'true' : 'false',
          onClick() { skin = k.id; storage.set('loog.skin', k.id); paint(); } }, k.glyph + ' ' + k.name)));
    };
    color.addEventListener('input', () => { accent = color.value; storage.set('loog.accent', accent); paint(); });
    paint();

    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; file.value = '';
      if (!f) return;
      try {
        const art = await imageToAscii(f, 56);
        ta.value += (ta.value && !ta.value.endsWith('\n') ? '\n' : '') + '```ascii\n' + art + '\n```\n';
      } catch (e) { toast('이미지를 변환하지 못했어요.'); }
    });
    const send = h('button', { class: 'btn', type: 'button' }, '송신');
    send.addEventListener('click', async () => {
      const text = ta.value.trim();
      if (!text) return toast('내용을 적어 주세요.');
      const firstLine = text.split('\n').find((l) => l.trim() && !l.startsWith('```')) || '로그';
      const title = clip(firstLine.replace(/^[#>\-*\s]+/, ''), 60) || '로그';
      send.disabled = true;
      try {
        await createPost({ title, body: text, skin, visibility: 'public', accent });
        ta.value = ''; bg.pulse(); hero3d?.pulse();
      } catch (e) {
        console.error(e);
        toast('보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      } finally { send.disabled = false; }
    });
    composer.replaceChildren(ta, skins,
      h('div', { class: 'tools' }, swatches,
        h('button', { class: 'btn ghost', type: 'button', onClick() { file.click(); } }, 'ASCII 이미지'), file,
        h('span', { class: 'grow' }), send));
  }
  drawComposer();
  const offSession = onSession(drawComposer);

  // ── 피드 ──
  const loading = h('p', { class: 'loading' }, '신호 수신 중 ');
  const plane = h('ul', { class: 'plane' });
  const feed = h('div', { class: 'feed' }, plane);
  const note = h('p', { class: 'demo-note', hidden: true }, '아직 아무도 말하지 않았어요. 위에서 첫 신호를 보내 보세요 — 아래는 샘플이에요.');
  const feedWrap = h('div', { class: 'feed-wrap' }, composer, note, loading, feed);
  const spin = ['|', '/', '-', '\\'];
  let si = 0;
  const spinner = setInterval(() => { loading.textContent = '신호 수신 중 ' + spin[si++ % 4]; }, 140);

  const els = new Map();
  let n = 0, first = true;
  function buildCard(p) {
    const acc = accentOf(p);
    const mine = session.user && p.authorUid === session.user.uid;
    const skinId = p.demo ? SKINS[n % SKINS.length].id : p.skin || 'sticky';
    const title = (p.title || '').trim();
    const showTitle = title && !(p.body || '').trim().startsWith(title.slice(0, 20));
    const long = (p.body || '').length > 700 || (p.body || '').split('\n').length > 22;
    const nameEl = p.demo || !p.authorUid
      ? h('b', {}, p.authorName || 'anonymous')
      : h('a', { class: 'name', href: `/u/${p.authorUid}`, 'data-link': '' }, p.authorName || 'anonymous');
    const slot = h('li', { class: 'slot', style: `--i:${n % 10};--d:${Math.min(n, 12)}` },
      h('article', { class: `card skin-${skinId}`, style: `--acc:${acc}` },
        cube(p.authorName, acc),
        h('div', { class: 'card-main' },
          h('div', { class: 'who' }, nameEl,
            h('a', { class: 'when', href: `/p/${p.id}`, 'data-link': '' }, p.createdAt ? formatDate(p.createdAt) : '방금'),
            p.demo ? h('span', { class: 'tag' }, '샘플') : mine ? h('span', { class: 'tag' }, '나') : null),
          showTitle ? h('h3', {}, title) : null,
          h('div', { class: 'md body' + (long ? ' clip' : ''), html: mdLite(p.body || '') }),
          h('div', { class: 'foot-row' }, h('a', { href: `/p/${p.id}`, 'data-link': '' }, long ? '더 보기 →' : '열기 →')))));
    n++;
    return slot;
  }
  function updateFeed(list) {
    clearInterval(spinner);
    loading.hidden = true;
    note.hidden = !demo;
    counts.textContent = demo ? 'waiting for the first signal' : `${list.length} logs · ${new Set(list.map((p) => p.authorName)).size} voices`;
    fillTicker();
    const ids = new Set(list.map((p) => p.id));
    for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
    const fresh = list.filter((p) => !els.has(p.id));
    if (first) fresh.forEach((p) => { const el = buildCard(p); els.set(p.id, el); plane.append(el); });
    else fresh.slice().reverse().forEach((p) => { const el = buildCard(p); el.classList.add('fresh'); els.set(p.id, el); plane.prepend(el); });
    first = false;
  }

  // ── 모드 전환 ──
  const tabs = h('nav', { class: 'mode-tabs', 'aria-label': '보기 방식' });
  const body = h('div', { class: 'home-body' });
  const root = h('section', { class: 'home' }, hero, tabs, body);
  let navInst = null, navToken = 0, sig = '', redraw = 0;

  function drawTabs() {
    tabs.replaceChildren(...MODES.map((m) =>
      h('button', { type: 'button', class: 'tab' + (m.id === mode ? ' on' : ''), 'aria-pressed': m.id === mode ? 'true' : 'false',
        onClick() { if (mode === m.id) return; mode = m.id; page = 0; storage.set('loog.mode', mode); drawMode(); } },
        h('span', { class: 'tab-ico' }, m.icon), h('span', {}, m.label))));
  }

  function drawMode() {
    navInst?.destroy(); navInst = null; navToken++;
    drawTabs();
    if (mode === 'feed') {
      hero.hidden = false;
      body.replaceChildren(feedWrap);
      mountHero();
      return;
    }
    hero.hidden = true; unmountHero();
    const per = PAGE[mode];
    const pages = Math.max(1, Math.ceil(all.length / per));
    page = Math.min(page, pages - 1);
    const slice = mode === 'slot' ? all.slice(0, per) : all.slice(page * per, page * per + per);
    const box = h('div', { class: 'nav-stage', 'data-kind': mode });
    const panel = h('div', { class: 'nav-panel' });
    const pager = h('div', { class: 'pager' });
    if (mode !== 'slot' && pages > 1) {
      pager.append(
        h('button', { class: 'pg', type: 'button', disabled: page === 0, 'aria-label': '이전', onClick() { page--; drawMode(); } }, '◀'),
        h('span', { class: 'pg-info' }, `${page + 1} / ${pages}`),
        h('button', { class: 'pg', type: 'button', disabled: page >= pages - 1, 'aria-label': '다음', onClick() { page++; drawMode(); } }, '▶'));
    }
    body.replaceChildren(box, panel, pager);
    const my = navToken;
    createNav(mode, { box, panel, posts: slice, go }).then((inst) => { if (!alive || my !== navToken) inst.destroy(); else navInst = inst; });
  }

  const onData = (list, isDemo) => {
    all = list; demo = isDemo;
    updateFeed(list);
    const s = list.map((p) => p.id).join(',');
    if (s !== sig) {
      sig = s;
      if (mode !== 'feed') { clearTimeout(redraw); redraw = setTimeout(() => alive && drawMode(), 700); }
    }
  };
  const unsub = subscribePosts(
    (list) => onData(list.length ? list : DEMO_POSTS, !list.length),
    (e) => { console.error(e); toast('타임라인을 불러오지 못했어요. 규칙/인덱스 배포를 확인해 주세요.', 4200); onData(DEMO_POSTS, true); }
  );
  drawMode();

  // ── 타임라인 평면 전체가 살아 있는 3D처럼 흔들리고 포인터를 따라 기웁니다 (모든 카드가 같은 방향) ──
  const reduce = prefersReducedMotion();
  const mp = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { mp.tx = (e.clientX / innerWidth) * 2 - 1; mp.ty = (e.clientY / innerHeight) * 2 - 1; };
  addEventListener('pointermove', onMove, { passive: true });
  let raf = 0;
  const t0 = performance.now();
  const tilt = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(tilt);
    if (mode !== 'feed') return;
    const t = reduce ? 0 : (now - t0) / 1000;
    mp.x += (mp.tx - mp.x) * 0.06; mp.y += (mp.ty - mp.y) * 0.06;
    plane.style.transform = `rotateX(${(Math.sin(t * 0.3) * 1.0 - mp.y * 2.2).toFixed(2)}deg) rotateY(${(Math.cos(t * 0.25) * 1.4 + mp.x * 3.2).toFixed(2)}deg)`;
  };
  raf = requestAnimationFrame(tilt);

  return {
    el: root,
    destroy() {
      alive = false; cancelAnimationFrame(raf); clearInterval(spinner); clearTimeout(redraw);
      removeEventListener('pointermove', onMove);
      unsub(); offSession?.(); hero3d?.destroy(); navInst?.destroy();
    },
  };
}
