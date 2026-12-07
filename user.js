// 사용자 프로필 페이지: 이름 · 소개 · 포인트 컬러 · 올린 글
import { h, formatDate, excerpt, clip } from './util.js';
import { getUser, listUserPosts, session } from './store.js';
import { skinOf } from './skins.js';

export default async function userView(ctx) {
  const { bg } = ctx;
  bg.setTheme('light');
  const uid = ctx.params[0];
  let user = null;
  try { user = await getUser(uid); } catch (e) { console.error(e); }
  if (!user) {
    return { el: h('div', { class: 'notfound' }, h('h1', {}, '404'), h('p', {}, '없는 사용자예요.'), h('a', { class: 'btn', href: '/', 'data-link': '' }, '타임라인으로')) };
  }
  const acc = user.accent || '#1fd17f';
  const list = h('ul', { class: 'my-posts' }, h('li', { class: 'empty' }, '불러오는 중…'));
  listUserPosts(uid).then((posts) => {
    list.replaceChildren(...(posts.length
      ? posts.map((p) => h('li', { class: 'u-post' },
          h('a', { class: 'my-title', href: `/p/${p.id}`, 'data-link': '' }, p.title),
          h('span', { class: 'chip' }, skinOf(p.skin).name),
          h('time', {}, formatDate(p.createdAt, false)),
          h('p', { class: 'hint' }, clip(excerpt(p.body, 90), 90))))
      : [h('li', { class: 'empty' }, '아직 올린 글이 없어요.')]));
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
          session.user?.uid === uid ? h('a', { class: 'btn ghost', href: '/me', 'data-link': '' }, '프로필 편집') : null))),
    h('h2', { class: 'sec-h' }, '올린 로그'),
    list);
  return { el: root };
}
