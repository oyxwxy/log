// 홈: 모두가 함께 쓰는 공용 타임라인. 로그인한 사람은 바로 위에서 한 줄 남기고, 글은 실시간으로 올라옵니다.
import { h, toast, mdLite, formatDate, clip, imageToAscii, storage, prefersReducedMotion } from './util.js';
import { subscribePosts, DEMO_POSTS, createPost, session, isMember, isAdmin, onSession } from './store.js';
import { createHero } from './hero3d.js';

const GREEN = '#1fd17f';
const PINK = '#ff4f9a';
const hashOf = (str) => [...String(str)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const accentOf = (p) => p.accent || (hashOf(p.authorName || '') % 2 ? PINK : GREEN);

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
  const { bg } = ctx;
  bg.setTheme('light');

  // ── 상단 히어로: 실제 3D 오브젝트 + ASCII 로고 + 흐르는 전광판 ──
  const stage = h('div', { class: 'hero-3d' });
  const counts = h('span', {}, '…');
  const tickText = () => `◎ LOOG — 누구나 한 줄 남기는 가상의 타임라인 ◎ ${counts.textContent} ◎ signal is alive ◎ `;
  const tick = h('div', { class: 'ticker', 'aria-hidden': 'true' }, h('div', { class: 'ticker-in' }));
  const fillTicker = () => { tick.firstChild.textContent = tickText().repeat(4); };
  const hero = h('header', { class: 'hero' },
    stage,
    h('div', { class: 'hero-copy' },
      h('pre', { class: 'ascii-logo', 'aria-label': 'LOOG' }, LOGO),
      h('p', {}, '여기는 가상의 세계. 들어와서 한 줄, 혹은 한 장의 ASCII를 남겨 두세요.')),
    tick);

  // ── 작성창 ──
  let accent = storage.get('loog.accent') || GREEN;
  const composer = h('section', { class: 'composer' });
  function drawComposer() {
    if (!isMember()) {
      composer.replaceChildren(
        h('p', { class: 'guest' }, '읽는 건 누구나. 말을 걸려면 ',
          h('a', { href: '/login', 'data-link': '' }, '로그인 →')));
      return;
    }
    const ta = h('textarea', { rows: 3, maxlength: 4000, placeholder: '지금 이 세계에 남길 한 줄…' });
    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': '포인트 색' });
    const color = h('input', { type: 'color', value: accent, 'aria-label': '직접 고르기' });
    const paint = () => {
      composer.style.setProperty('--acc', accent);
      swatches.replaceChildren(...[GREEN, PINK].map((c) =>
        h('button', { type: 'button', class: 'sw' + (accent.toLowerCase() === c ? ' on' : ''), style: `--c:${c}`, 'aria-label': c === GREEN ? '초록' : '핑크',
          onClick() { accent = c; color.value = c; storage.set('loog.accent', c); paint(); } })), color);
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
      const first = text.split('\n').find((l) => l.trim() && !l.startsWith('```')) || '로그';
      const title = clip(first.replace(/^[#>\-*\s]+/, ''), 60) || '로그';
      send.disabled = true;
      try {
        await createPost({ title, body: text, skin: 'sticky', visibility: 'public', accent });
        ta.value = ''; bg.pulse(); hero3d?.pulse();
      } catch (e) {
        console.error(e);
        toast('보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      } finally { send.disabled = false; }
    });
    composer.replaceChildren(
      ta,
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
  const root = h('section', { class: 'home' }, hero, composer, note, loading, feed);

  const spin = ['|', '/', '-', '\\'];
  let si = 0;
  const spinner = setInterval(() => { loading.textContent = '신호 수신 중 ' + spin[si++ % 4]; }, 140);

  const els = new Map();
  let n = 0;
  let first = true;
  function buildCard(p) {
    const acc = accentOf(p);
    const mine = session.user && p.authorUid === session.user.uid;
    const title = (p.title || '').trim();
    const showTitle = title && !(p.body || '').trim().startsWith(title.slice(0, 20));
    const long = (p.body || '').length > 700 || (p.body || '').split('\n').length > 22;
    const slot = h('li', { class: 'slot', style: `--i:${n % 10};--d:${Math.min(n, 12)}` },
      h('article', { class: 'card', style: `--acc:${acc}` },
        cube(p.authorName, acc),
        h('div', { class: 'card-main' },
          h('div', { class: 'who' },
            h('b', {}, p.authorName || 'anonymous'),
            h('a', { class: 'when', href: `/p/${p.id}`, 'data-link': '' }, p.createdAt ? formatDate(p.createdAt) : '방금'),
            p.demo ? h('span', { class: 'tag' }, '샘플') : mine ? h('span', { class: 'tag' }, '나') : null),
          showTitle ? h('h3', {}, title) : null,
          h('div', { class: 'md body' + (long ? ' clip' : ''), html: mdLite(p.body || '') }),
          h('div', { class: 'foot-row' },
            h('a', { href: `/p/${p.id}`, 'data-link': '' }, long ? '더 보기 →' : '열기 →')))));
    n++;
    return slot;
  }

  function update(list, demo) {
    clearInterval(spinner);
    loading.hidden = true;
    note.hidden = !demo;
    counts.textContent = demo ? 'waiting for the first signal' : `${list.length} logs · ${new Set(list.map((p) => p.authorName)).size} voices`;
    fillTicker();
    const ids = new Set(list.map((p) => p.id));
    for (const [id, el] of els) if (!ids.has(id)) { el.remove(); els.delete(id); }
    const fresh = list.filter((p) => !els.has(p.id));
    if (first) {
      fresh.forEach((p) => { const el = buildCard(p); els.set(p.id, el); plane.append(el); });
    } else {
      fresh.slice().reverse().forEach((p) => {
        const el = buildCard(p); el.classList.add('fresh'); els.set(p.id, el); plane.prepend(el);
      });
    }
    first = false;
  }

  let real = [];
  const unsub = subscribePosts(
    (list) => { real = list; update(list.length ? list : DEMO_POSTS, !list.length); },
    (e) => { console.error(e); toast('타임라인을 불러오지 못했어요. 규칙/인덱스 배포를 확인해 주세요.', 4200); update(DEMO_POSTS, true); }
  );

  // ── 타임라인 전체가 살아 있는 3D 평면처럼 천천히 흔들리고, 포인터를 따라 기웁니다 (모든 카드가 같은 방향) ──
  let hero3d = null;
  createHero(stage).then((r) => { hero3d = r; if (!alive) r.destroy(); });
  const reduce = prefersReducedMotion();
  const mp = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e) => { mp.tx = (e.clientX / innerWidth) * 2 - 1; mp.ty = (e.clientY / innerHeight) * 2 - 1; };
  addEventListener('pointermove', onMove, { passive: true });
  let alive = true, raf = 0;
  const t0 = performance.now();
  const tilt = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(tilt);
    const t = reduce ? 0 : (now - t0) / 1000;
    mp.x += (mp.tx - mp.x) * 0.06; mp.y += (mp.ty - mp.y) * 0.06;
    const ry = Math.cos(t * 0.25) * 1.4 + mp.x * 3.2;
    const rx = Math.sin(t * 0.3) * 1.0 - mp.y * 2.2;
    plane.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
  };
  raf = requestAnimationFrame(tilt);

  return {
    el: root,
    destroy() {
      alive = false; cancelAnimationFrame(raf); clearInterval(spinner);
      removeEventListener('pointermove', onMove);
      unsub(); offSession?.(); hero3d?.destroy();
    },
  };
}
