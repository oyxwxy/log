// 내 페이지: 내 추천인 코드·초대 링크, 내 글 목록, 로그아웃
import { h, toast, copyText, formatDate, appUrl } from './util.js';
import { session, signOut, listMyPosts, deletePost, isAdmin, saveProfile } from './store.js';
import { skinOf, VISIBILITY } from './skins.js';

export default async function meView(ctx) {
  const { bg, navigate } = ctx;
  bg.setShape('knot');
  bg.setTheme('light');

  if (!session.user || !session.profile) {
    navigate('/login?next=/me');
    return { el: h('div') };
  }
  const me = session.profile;
  const inviteLink = appUrl(`/login?code=${me.inviteCode}`);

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


  // ── 프로필 설정 ──
  const nameIn = h('input', { maxlength: 24, value: me.displayName, required: true });
  const bioIn = h('textarea', { rows: 3, maxlength: 160, placeholder: '한두 줄 소개 (160자)' });
  bioIn.value = me.bio || '';
  let accent = me.accent || '#1fd17f';
  const colorIn = h('input', { type: 'color', value: accent, 'aria-label': '직접 고르기' });
  const sw = h('div', { class: 'swatches' });
  const paint = () => {
    sw.replaceChildren(...['#1fd17f', '#ff4f9a'].map((c) =>
      h('button', { type: 'button', class: 'sw' + (accent.toLowerCase() === c ? ' on' : ''), style: `--c:${c}`, 'aria-label': c === '#1fd17f' ? '초록' : '핑크',
        onClick() { accent = c; colorIn.value = c; paint(); } })), colorIn);
    profileCard.style.setProperty('--acc', accent);
  };
  colorIn.addEventListener('input', () => { accent = colorIn.value; paint(); });
  const profileCard = h('form', { class: 'panel-card profile-form', onSubmit: async (e) => {
    e.preventDefault();
    const displayName = nameIn.value.trim();
    if (!displayName) return toast('이름을 적어 주세요.');
    try { await saveProfile(session.user.uid, { displayName, bio: bioIn.value.trim().slice(0, 160), accent }); toast('프로필을 저장했어요'); }
    catch (err) { console.error(err); toast('저장하지 못했어요. 규칙 배포를 확인해 주세요.'); }
  } },
    h('h2', {}, '내 프로필'),
    h('label', { class: 'fld' }, h('span', {}, '이름'), nameIn),
    h('label', { class: 'fld' }, h('span', {}, '소개'), bioIn),
    h('div', { class: 'fld' }, h('span', {}, '내 포인트 컬러 (새 글의 기본 색)'), sw),
    h('div', { class: 'row' }, h('a', { class: 'link-btn', href: `/u/${session.user.uid}`, 'data-link': '' }, '내 프로필 보기 →'), h('button', { class: 'btn', type: 'submit' }, '저장')));
  paint();

  const root = h('section', { class: 'me' },
    h('h1', { class: 'page-h' }, '내 정보'),
    profileCard,
    h('div', { class: 'panel-card' },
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
