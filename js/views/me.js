// 내 페이지: 내 추천인 코드·초대 링크, 내 글 목록, 로그아웃
import { h, toast, copyText, formatDate } from '../util.js';
import { session, signOut, listMyPosts, deletePost, isAdmin } from '../store.js';
import { skinOf, VISIBILITY } from '../skins.js';

export default async function meView(ctx) {
  const { bg, navigate } = ctx;
  bg.setShape('knot');
  bg.setTheme('light');

  if (!session.user || !session.profile) {
    navigate('/login?next=/me');
    return { el: h('div') };
  }
  const me = session.profile;
  const inviteLink = `${location.origin}/login?code=${me.inviteCode}`;

  const list = h('ul', { class: 'my-posts' }, h('li', { class: 'empty' }, '불러오는 중…'));
  async function loadPosts() {
    try {
      const posts = await listMyPosts(session.user.uid);
      list.replaceChildren(
        ...(posts.length
          ? posts.map((p) =>
              h('li', {},
                h('a', { class: 'my-title', href: `/p/${p.id}`, 'data-link': '' }, p.title),
                h('span', { class: 'chip' }, skinOf(p.skin).name),
                h('span', { class: 'chip' }, VISIBILITY.find((v) => v.id === p.visibility)?.name || ''),
                h('time', {}, formatDate(p.createdAt, false)),
                h('span', { class: 'grow' }),
                h('a', { class: 'link-btn', href: `/edit/${p.id}`, 'data-link': '' }, '수정'),
                h('button', {
                  class: 'link-btn danger', type: 'button',
                  async onClick() {
                    if (!confirm(`"${p.title}" 을(를) 삭제할까요?`)) return;
                    await deletePost(p.id).then(loadPosts).catch(() => toast('삭제 실패'));
                  },
                }, '삭제')))
          : [h('li', { class: 'empty' }, '아직 쓴 로그가 없어요.')])
      );
    } catch (e) {
      console.error(e);
      list.replaceChildren(h('li', { class: 'empty' }, '목록을 불러오지 못했어요.'));
    }
  }
  loadPosts();

  const root = h('section', { class: 'me' },
    h('h1', { class: 'page-h' }, me.displayName),
    h('div', { class: 'card' },
      h('h2', {}, '내 추천인 코드'),
      h('p', { class: 'hint' }, '이 코드로 가입한 사람은 로그를 올릴 수 있어요.'),
      h('div', { class: 'code-box' },
        h('code', {}, me.inviteCode),
        h('button', { class: 'btn ghost', type: 'button', async onClick() { toast((await copyText(me.inviteCode)) ? '코드를 복사했어요' : '복사 실패'); } }, '코드 복사'),
        h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(inviteLink)) ? '초대 링크를 복사했어요' : '복사 실패'); } }, '초대 링크 복사'))),
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: '/write', 'data-link': '' }, '＋ 새 로그'),
      isAdmin() ? h('a', { class: 'btn ghost', href: '/admin', 'data-link': '' }, '관리자') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', type: 'button', async onClick() { await signOut(); toast('로그아웃했어요'); navigate('/'); } }, '로그아웃')),
    h('h2', { class: 'sec-h' }, '내 로그'),
    list);
  return { el: root };
}
