// 홈: 공용 타임라인 + 히어로 3D 옆에 떠다니는 다이얼 · 슬롯 별. 별에 마우스를 올리면 그 별만 아스키아트로 변하고, 누르면 팝업이 열려요.
// (지도로 걷기는 없앴고, 메모벽은 프로필 페이지로 옮겼어요. 랜덤 뽑기는 상단 탭 대신 슬롯 별 팝업으로 열려요.)
import { h, toast, mdLite, formatDate, clip, imageToAscii, storage, prefersReducedMotion, copyText, postShareUrl } from './util.js';
import { subscribePosts, DEMO_POSTS, createPost, session, isMember, onSession, getUserCached } from './store.js';
import { colorPicker } from './colorpicker.js';
import { createHero } from './hero3d.js';
import { createNav, accentOf, GREEN, PINK, PAGE } from './nav3d.js';
import { SKINS } from './skins.js';
import { ICON } from './ascii-art.js';
import { whoVar } from './postlook.js';
import { accentStyle } from './util.js';
import { openExcerptDialog, closeExcerptDialog } from './excerpt-card.js';

// 입장 구역(왼쪽 → 오른쪽) — 둘 다 팝업(모달)으로 열려요. id 는 nav3d.js 의 BUILDERS 와 같아요.
const DOCK = [
  { id: 'dial', icon: '☎', label: '다이얼', sub: '번호로 글 찾기' },
  { id: 'slot', icon: '♥', label: '슬롯', sub: '랜덤 뽑기' },
];

const LOGO = String.raw` _      ___   ___   ____
| |    / _ \ / _ \ / ___|
| |   | | | | | | | |  _
| |___| |_| | |_| | |_| |
|_____|\___/ \___/ \____|`;

function cube(name, acc, uid) {
  const face = (cls) => h('i', { class: cls }, [...(name || '?')][0].toUpperCase());
  const wrap = h('span', { class: 'cube-wrap', style: `--acc:${acc}`, 'aria-hidden': 'true' },
    h('span', { class: 'cube' }, face('f'), face('b'), face('r'), face('l'), face('t'), face('d')));
  // 사진은 perspective 래퍼 안에서만 돌려요 — 3D 카드 면과 겹치면 반쪽만 보였어요
  if (uid) getUserCached(uid).then((u) => { if (u?.avatar) wrap.replaceWith(h('span', { class: 'ava-wrap', 'aria-hidden': 'true' }, h('img', { class: 'ava', src: u.avatar, alt: '', loading: 'lazy' }))); });
  return wrap;
}

export default async function home(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  let alive = true;
  const go = (p) => navigate(`/p/${p.id}`);

  let all = [];
  let demo = false;

  // ── 히어로 (타임라인 화면에서만) ──
  const stage = h('div', { class: 'hero-3d' });
  const counts = h('span', {}, '…');
  const tick = h('div', { class: 'ticker', 'aria-hidden': 'true' }, h('div', { class: 'ticker-in' }));
  const fillTicker = () => {
    tick.firstChild.textContent = `◎ LOOG — a little archive of logs ◎ ${counts.textContent} ◎ `.repeat(4);
  };
  // 키보드·스크린리더용 버튼(평소엔 숨김). 3D를 못 켜면 아스키 아이콘 버튼으로 보여요.
  const starBtns = h('div', { class: 'hero-stars sr-only' },
    ...DOCK.map((d, i) => h('button', {
      type: 'button', class: 'hero-star-btn', 'aria-label': `${d.label} · ${d.sub}`,
      onClick() { openModal(d.id); },
      onFocus() { hero3d?.setHover(i); },
      onBlur() { hero3d?.setHover(-1); },
    }, h('pre', { class: 'hero-star-ico', 'aria-hidden': 'true' }, (ICON[d.id] || ICON.dial).join('\n')), h('span', {}, d.label))),
    // 행성 = 기본 발췌기 (글 없이 아무 글이나 이미지 카드로)
    h('button', {
      type: 'button', class: 'hero-star-btn', 'aria-label': '발췌 이미지 만들기 · 아무 글이나 카드 이미지로',
      onClick() { openExcerpt(); },
      onFocus() { hero3d?.setHover(2); },
      onBlur() { hero3d?.setHover(-1); },
    }, h('pre', { class: 'hero-star-ico', 'aria-hidden': 'true' }, (ICON.sticky || []).join('\n')), h('span', {}, '발췌')));
  const hero = h('header', { class: 'hero' }, stage, starBtns,
    h('div', { class: 'hero-copy' },
      h('pre', { class: 'ascii-logo', 'aria-label': 'LOOG' }, LOGO),
      h('p', {}, '© LOOG · a little archive of logs')),
    tick);
  let hero3d = null, heroToken = 0;
  function mountHero() {
    if (hero3d) return;
    const my = ++heroToken;
    createHero(stage, { onOpen: (id) => (id === 'excerpt' ? openExcerpt() : openModal(id)) }).then((r) => {
      if (!alive || my !== heroToken) { r.destroy(); return; }
      hero3d = r;
      if (!r.ok) starBtns.classList.remove('sr-only');
    });
  }
  // 기본 발췌기: 글을 고르지 않고도 열려요(내 스킨·포인트 색을 기억해서 이어 써요)
  function openExcerpt() {
    closeModal();
    openExcerptDialog({ post: { authorName: session.profile?.displayName || '나', accent: session.profile?.accent }, text: '' });
  }
  function unmountHero() { heroToken++; hero3d?.destroy(); hero3d = null; }

  // ── 피드 ──
  const loading = h('p', { class: 'loading' }, '신호 수신 중 ');
  const plane = h('ul', { class: 'plane' });
  // 카드 어디를 눌러도 글이 열려요(더 보기를 안 눌러도). 링크·버튼·사진 같은 건 제 동작 그대로.
  // 메인에서는 글이 선택·드래그되지 않아요.
  plane.addEventListener('click', (e) => {
    if (e.target.closest('a, button, input, textarea, video, audio')) return;
    const id = e.target.closest('.card')?.dataset.pid;
    if (id) location.hash = `#/p/${id}`;
  });
  plane.addEventListener('dragstart', (e) => e.preventDefault());
  plane.addEventListener('selectstart', (e) => e.preventDefault());
  const feed = h('div', { class: 'feed' }, plane);
  const feedWrap = h('div', { class: 'feed-wrap' }, loading, feed);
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
    const locked = !!p.locked;
    const hiddenText = !locked && !!p.hideText; // 글 미리보기 가림
    const long = !locked && !hiddenText && ((p.body || '').length > 160 || (p.body || '').split('\n').length > 4);
    const anon = !!p.anonymous;
    const nameEl = p.demo || !p.authorUid || anon
      ? h('b', {}, anon ? '익명' : p.authorName || 'anonymous')
      : h('a', { class: 'name', href: `/u/${p.authorUid}`, 'data-link': '' }, p.authorName || 'anonymous');
    const slot = h('li', { class: 'slot', style: `--i:${n % 10};--d:${Math.min(n, 12)}` },
      h('article', { class: `card skin-${skinId}`, style: `${accentStyle(p.accent, acc)};${whoVar(anon ? '익명' : p.authorName)}` },
        p.demo
          ? h('pre', { class: 'card-ico', 'aria-hidden': 'true' }, (ICON[skinId] || ICON.sticky).join('\n'))
          : h('button', { type: 'button', class: 'card-ico copy', title: '링크 복사', 'aria-label': '링크 복사',
              async onClick(e) { e.stopPropagation(); toast((await copyText(postShareUrl(p.id))) ? '링크를 복사했어요' : '복사하지 못했어요'); } },
              (ICON[skinId] || ICON.sticky).join('\n')),
        cube(anon ? '?' : p.authorName, acc, p.demo || anon ? null : p.authorUid),
        h('div', { class: 'card-main' },
          h('div', { class: 'who' }, nameEl,
            h('a', { class: 'when', href: `/p/${p.id}`, 'data-link': '' }, p.createdAt ? formatDate(p.createdAt) : '방금'),
            p.demo ? h('span', { class: 'tag' }, '샘플') : mine ? h('span', { class: 'tag' }, anon ? '나 · 익명' : '나') : null),
          locked || hiddenText || showTitle ? h('h3', {}, title) : null,
          locked
            ? h('p', { class: 'locked-note' }, '[#]')
            : hiddenText
              ? h('p', { class: 'locked-note hide-note' }, '[~] 미리보기를 가린 글이에요')
              : h('div', { class: 'md body' + (long ? ' clip' : ''), html: mdLite(p.body || '', { embed: false, hideImages: !!p.hideImages, speakers: p.speakers, chat: p.chatOpts }) }),
          long ? h('div', { class: 'foot-row' }, h('a', { href: `/p/${p.id}`, 'data-link': '' }, '더 보기 →')) : null)));
    // 카드 어디를 눌러도 글이 열려요 (링크·버튼·사진 확대 등은 그대로)
    if (!p.demo) slot.firstChild.dataset.pid = p.id; // 클릭은 아래 plane 에서 한 번에 받아요
    n++;
    return slot;
  }
  function updateFeed(list) {
    clearInterval(spinner);
    loading.hidden = true;
    counts.textContent = demo ? 'waiting for the first signal' : `${list.length} logs · ${new Set(list.map((p) => (p.anonymous ? p.authorUid : p.authorName))).size} voices`;
    fillTicker();
    const ids = new Set(list.map((p) => p.id));
    for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
    const fresh = list.filter((p) => !els.has(p.id));
    if (first) fresh.forEach((p) => { const el = buildCard(p); els.set(p.id, el); plane.append(el); });
    else fresh.slice().reverse().forEach((p) => { const el = buildCard(p); el.classList.add('fresh'); els.set(p.id, el); plane.prepend(el); });
    first = false;
  }

  // ── 팝업(다이얼·슬롯) — 히어로의 별을 누르면 열려요 ──
  const body = h('div', { class: 'home-body' }, feedWrap);
  const root = h('section', { class: 'home' }, hero, body);

  let modal = null, modalKind = null, mPage = 0, navInst = null, navToken = 0, sig = '', redraw = 0;
  const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
  function closeModal() {
    navInst?.destroy(); navInst = null; navToken++;
    modal?.remove(); modal = null; modalKind = null;
    document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', onKey);
  }
  function openModal(kind) {
    closeModal(); mPage = 0; modalKind = kind;
    document.body.classList.add('modal-open');
    document.addEventListener('keydown', onKey);
    drawModal();
  }
  function drawModal() {
    navInst?.destroy(); navInst = null; navToken++;
    const kind = modalKind;
    const meta = DOCK.find((d) => d.id === kind);
    const per = PAGE[kind];
    const pages = Math.max(1, Math.ceil(all.length / per));
    mPage = Math.min(mPage, pages - 1);
    const slice = all.slice(mPage * per, mPage * per + per);
    const box = h('div', { class: 'nav-stage', 'data-kind': kind });
    const panel = h('div', { class: 'nav-panel' });
    const pager = h('div', { class: 'pager' });
    if (pages > 1) {
      pager.append(
        h('button', { class: 'pg', type: 'button', disabled: mPage === 0, 'aria-label': '이전', onClick() { mPage--; drawModal(); } }, '◀'),
        h('span', { class: 'pg-info' }, `${mPage + 1} / ${pages}`),
        h('button', { class: 'pg', type: 'button', disabled: mPage >= pages - 1, 'aria-label': '다음', onClick() { mPage++; drawModal(); } }, '▶'));
    }
    const card = h('div', { class: 'modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': meta.label },
      h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, h('i', {}, meta.icon), meta.label),
        h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: closeModal }, '✕')),
      box, panel, pager);
    if (!modal) {
      modal = h('div', { class: 'modal', onPointerdown(e) { if (e.target === modal) closeModal(); } });
      document.body.append(modal);
    }
    modal.replaceChildren(card);
    const my = navToken;
    createNav(kind, { box, panel, posts: slice, go: (p) => { closeModal(); go(p); } })
      .then((inst) => { if (!alive || my !== navToken) inst.destroy(); else navInst = inst; });
  }

  const onData = (list, isDemo) => {
    all = list; demo = isDemo;
    updateFeed(list);
    const s = list.map((p) => p.id).join(',');
    if (s !== sig) {
      sig = s;
      if (modalKind) { clearTimeout(redraw); redraw = setTimeout(() => alive && modalKind && drawModal(), 700); }
    }
  };
  // 로그인한 회원이면 '회원 공개' 글도 같이 받아요. 로그인 상태가 바뀌면 다시 구독해요.
  let unsub = null, subbedMember = null;
  const subscribe = () => {
    const m = isMember();
    if (m === subbedMember) return;
    subbedMember = m;
    unsub?.();
    unsub = subscribePosts(
      (list) => onData(list.length ? list : DEMO_POSTS, !list.length),
      (e) => { console.error(e); toast('타임라인을 불러오지 못했어요. 규칙/인덱스 배포를 확인해 주세요.', 4200); onData(DEMO_POSTS, true); },
      120, m);
  };
  subscribe();
  const offSession = onSession(subscribe);
  mountHero();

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
      unsub?.(); offSession?.(); hero3d?.destroy(); closeModal(); closeExcerptDialog();
    },
  };
}
