// 사용자 프로필 페이지: 이름 · 소개 · 포인트 컬러 · 올린 글
import { h, formatDate, excerpt, clip } from './util.js';
import { getUser, listUserPosts, session } from './store.js';
import { skinOf } from './skins.js';
import { memoWall, viewSwitch } from './wall.js';
import { ICON } from './ascii-art.js';

export default async function userView(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  const uid = ctx.params[0];
  if (session.user && session.user.uid === uid) { navigate('/me', { replace: true }); return { el: h('div') }; } // 내 프로필은 내 페이지에서
  let user = null;
  try { user = await getUser(uid); } catch (e) { console.error(e); }
  if (!user) {
    return { el: h('div', { class: 'notfound' }, h('h1', {}, '404'), h('p', {}, '없는 사용자예요.'), h('a', { class: 'btn', href: '/', 'data-link': '' }, '타임라인으로')) };
  }
  const acc = user.accent || '#1fd17f';
  // 쓴 글: 메모벽(기본) / 목록
  let view = 'wall', wall = null, hasPosts = false, gone = false;
  const list = h('ul', { class: 'post-list' }, h('li', { class: 'empty' }, '불러오는 중…'));
  const wallBox = h('div', { class: 'wall-box' });
  const seg = viewSwitch(() => view, (v) => { view = v; paintView(); });
  seg.hidden = true;
  function paintView() {
    wallBox.hidden = !hasPosts || view !== 'wall';
    list.hidden = hasPosts && view === 'wall';
    seg.hidden = !hasPosts;
  }
  listUserPosts(uid).then((posts) => {
    if (gone) return;
    hasPosts = posts.length > 0;
    if (hasPosts) { wall = memoWall(posts, (p) => navigate(`/p/${p.id}`)); wallBox.replaceChildren(wall.el); }
    list.replaceChildren(...(posts.length
      ? posts.map((p) => h('li', { class: `post-item skin-${p.skin}`, style: `--acc:${p.accent || acc}` },
          h('pre', { class: 'item-ico', 'aria-hidden': 'true' }, (ICON[p.skin] || ICON.sticky).join('\n')),
          h('div', { class: 'item-main' },
            h('a', { class: 'my-title', href: `/p/${p.id}`, 'data-link': '' }, p.title),
            h('p', { class: 'item-ex' }, p.locked ? '[#] 비밀번호가 걸린 글' : clip(excerpt(p.body, 110), 110)),
            h('div', { class: 'item-meta' }, h('span', { class: 'chip' }, skinOf(p.skin).name), p.locked ? h('span', { class: 'chip lock' }, '[#] 비밀번호') : null, h('time', {}, formatDate(p.createdAt, false))))))
      : [h('li', { class: 'empty' }, '아직 올린 글이 없어요.')]));
    paintView();
  }).catch(() => list.replaceChildren(h('li', { class: 'empty' }, '글을 불러오지 못했어요.')));

  const face = (cls) => h('i', { class: cls }, [...user.displayName][0].toUpperCase());
  const avatarEl = user.avatar
    ? h('img', { class: 'ava big', src: user.avatar, alt: '' })
    : h('span', { class: 'cube-wrap big', 'aria-hidden': 'true' }, h('span', { class: 'cube' }, face('f'), face('b'), face('r'), face('l'), face('t'), face('d')));
  const root = h('section', { class: 'profile', style: `--acc:${acc}` },
    h('div', { class: 'profile-head' },
      avatarEl,
      h('div', {},
        h('h1', { class: 'page-h' }, user.displayName),
        h('p', { class: 'bio' }, user.bio || '아직 소개가 없어요.'),
        h('p', { class: 'meta' }, h('span', {}, user.createdAt ? `${formatDate(user.createdAt, false)} 입장` : ''),
          null))),
    h('div', { class: 'sec-row' }, h('h2', { class: 'sec-h' }, '쓴 글'), h('span', { class: 'grow' }), seg),
    wallBox, list);
  return { el: root, destroy() { gone = true; wall?.destroy(); wall = null; } };
}
