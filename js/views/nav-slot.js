// 슬롯머신 네비게이션 — 레버를 당기면 3개의 릴이 돌아가고, 멈춘 자리의 글을 열 수 있어요.
import { h, s, clip, rng, hashStr } from '../util.js';

const ITEM = 112; // 릴 한 칸 높이(px) — css .reel-item 과 맞춰야 합니다
const WIN = 150; // 창 높이(px)
const HEART = 'M12 21.5C5 15.8 2 12.7 2 8.6 2 5.6 4.3 3.5 7 3.5c2 0 3.8 1.1 5 3 1.2-1.9 3-3 5-3 2.7 0 5 2.1 5 5.1 0 4.1-3 7.2-10 12.9z';

function heart() {
  return s('svg', { viewBox: '0 0 24 24', class: 'reel-heart', 'aria-hidden': 'true' }, s('path', { d: HEART }));
}

export default function slotNav(posts, { go, tagline, bg }) {
  const seed = hashStr(posts.map((p) => p.id).join('') || 'slot');
  const rand = rng(seed ^ Date.now());

  // 릴에 들어갈 칸: 글 + 가끔 'nothing'
  function buildStrip() {
    const items = [];
    const pool = posts.length ? posts : [];
    const len = 18;
    for (let i = 0; i < len; i++) {
      if (!pool.length || rand() < 0.14) items.push(null);
      else items.push(pool[Math.floor(rand() * pool.length)]);
    }
    return items;
  }

  const wrap = h('div', { class: 'slot' });
  const top = h('div', { class: 'slot-top' },
    h('span', { class: 'slot-swirl' }),
    h('span', { class: 'slot-title' }, 'You give me…')
  );
  const win = h('div', { class: 'slot-window' });
  const btns = h('div', { class: 'slot-buttons' });
  const plate = h('div', { class: 'slot-plate' },
    h('b', {}, 'WARNING:'),
    h('span', { class: 'slot-msg' }, tagline || '레버를 당겨 보세요')
  );
  const msg = plate.querySelector('.slot-msg');

  const reels = [0, 1, 2].map((i) => {
    const strip = h('div', { class: 'reel-strip' });
    const reel = h('div', { class: 'reel' }, strip);
    const state = { items: buildStrip(), idx: 0, post: null };
    const paint = () => {
      strip.replaceChildren(
        ...state.items.map((p) =>
          h('div', { class: 'reel-item' + (p ? '' : ' nothing') },
            p ? heart() : null,
            h('span', {}, p ? clip(p.title, 22) : 'nothing'))
        )
      );
    };
    paint();
    const place = (idx) => {
      state.idx = idx;
      strip.style.transform = `translateY(${WIN / 2 - ITEM / 2 - idx * ITEM}px)`;
    };
    // 첫 화면은 임의 칸에 정지
    strip.style.transition = 'none';
    place(1 + Math.floor(rand() * 4));
    state.post = state.items[state.idx];

    const btn = h('button', {
      class: 'slot-btn', type: 'button', 'aria-label': `${i + 1}번 릴의 글 열기`,
      onClick() { if (state.post) go(state.post); else msg.textContent = 'nothing… 다시 당겨 볼까요?'; },
    });
    win.append(reel);
    btns.append(btn);
    return { strip, state, btn, place, paint };
  });
  const sync = () =>
    reels.forEach((r) => r.btn.classList.toggle('on', !!r.state.post));
  sync();

  let spinning = false;
  const lever = h('button', { class: 'slot-lever', type: 'button', 'aria-label': '레버 당기기' },
    h('span', { class: 'rod' }), h('span', { class: 'knob' }));

  function pull() {
    if (spinning) return;
    spinning = true;
    lever.classList.add('pulled');
    setTimeout(() => lever.classList.remove('pulled'), 380);
    bg?.pulse();
    msg.textContent = '…';
    win.classList.add('spinning');
    let done = 0;
    reels.forEach((r, i) => {
      r.state.items = buildStrip();
      r.paint();
      r.strip.style.transition = 'none';
      r.place(0);
      void r.strip.offsetHeight; // reflow
      const target = 10 + Math.floor(rand() * 6) + i; // 칸 수가 18이므로 최대 17 미만
      const ms = 1500 + i * 650 + rand() * 300;
      r.strip.style.transition = `transform ${ms}ms cubic-bezier(.14,.68,.12,1)`;
      r.place(Math.min(target, r.state.items.length - 2));
      r.state.post = r.state.items[r.state.idx];
      setTimeout(() => {
        navigator.vibrate?.(10);
        if (++done === 3) {
          spinning = false;
          win.classList.remove('spinning');
          sync();
          const hit = reels.filter((x) => x.state.post).length;
          msg.textContent =
            hit === 3 ? 'everything! 셋 다 열어볼까요?' : hit === 0 ? 'nothing… 다시 한 번?' : `${hit}개가 걸렸어요. 아래 버튼을 눌러요.`;
        }
      }, ms + 40);
    });
    reels.forEach((r) => r.btn.classList.remove('on'));
  }
  lever.addEventListener('click', pull);
  window.addEventListener('keydown', function onKey(e) {
    if (!wrap.isConnected) return window.removeEventListener('keydown', onKey);
    if (e.code === 'Space' && !/input|textarea|button|select/i.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      pull();
    }
  });

  const body = h('div', { class: 'slot-body' }, top, win, btns, plate);
  wrap.append(body, lever);
  return wrap;
}
