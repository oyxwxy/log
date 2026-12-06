// 내 설정: 프로필(사진·이름·소개·색) · 초대 코드 · 내 로그 · 로그아웃
import { h, toast, copyText, formatDate, appUrl } from './util.js';
import { session, signOut, listMyPosts, deletePost, isAdmin, saveProfile, uploadImage } from './store.js';
import { skinOf, VISIBILITY } from './skins.js';
import { colorPicker } from './colorpicker.js';

export default async function meView(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  if (!session.user || !session.profile) {
    navigate('/login?next=/me');
    return { el: h('div') };
  }
  const me = session.profile;
  const inviteLink = appUrl(`/login?code=${me.inviteCode}`);

  // ── 프로필 ──
  let avatar = me.avatar || '';
  const face = h('div', { class: 'ava-edit' });
  const drawFace = () => {
    face.replaceChildren(avatar
      ? h('img', { class: 'ava big', src: avatar, alt: '프로필 사진' })
      : h('span', { class: 'ava big ph' }, [...(nameIn.value || me.displayName)][0].toUpperCase()));
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    try {
      toast('사진 올리는 중… (위치·기기 정보는 지워져요)', 3000);
      avatar = await uploadImage(f, { avatar: true });
      drawFace(); toast('사진을 골랐어요. 저장을 눌러 주세요.');
    } catch (e) { console.error(e); toast('업로드 실패: ' + (e.message || ''), 4000); }
  });
  const nameIn = h('input', { maxlength: 24, value: me.displayName, required: true });
  const bioIn = h('textarea', { rows: 3, maxlength: 160, placeholder: '한두 줄 소개' });
  bioIn.value = me.bio || '';
  const count = h('small', { class: 'hint' }, `${bioIn.value.length}/160`);
  bioIn.addEventListener('input', () => { count.textContent = `${bioIn.value.length}/160`; });
  nameIn.addEventListener('input', () => { if (!avatar) drawFace(); });
  const cp = colorPicker({ value: me.accent || '#1fd17f' });
  drawFace();

  const profile = h('form', { class: 'panel-card', onSubmit: async (e) => {
    e.preventDefault();
    const displayName = nameIn.value.trim();
    if (!displayName) return toast('이름을 적어 주세요.');
    try {
      await saveProfile(session.user.uid, { displayName, bio: bioIn.value.trim().slice(0, 160), accent: cp.get(), avatar });
      toast('저장했어요');
    } catch (err) { console.error(err); toast('저장하지 못했어요. 규칙 배포를 확인해 주세요.', 4000); }
  } },
    h('h2', {}, '프로필'),
    h('div', { class: 'me-top' },
      h('div', { class: 'ava-col' }, face,
        h('button', { class: 'btn ghost', type: 'button', onClick() { file.click(); } }, '사진 바꾸기'),
        h('button', { class: 'link-btn', type: 'button', onClick() { avatar = ''; drawFace(); } }, '사진 지우기'), file),
      h('div', { class: 'me-fields' },
        h('label', { class: 'fld' }, h('span', {}, '이름'), nameIn),
        h('label', { class: 'fld' }, h('span', {}, '소개'), bioIn, count))),
    h('div', { class: 'opt-row' },
      h('div', {}, h('h2', {}, '내 포인트 색'), cp.el, h('small', { class: 'hint' }, '새 글의 기본 색이에요.')),
      h('div', { class: 'end-col' }, h('a', { class: 'link-btn', href: `/u/${session.user.uid}`, 'data-link': '' }, '내 프로필 보기 →'), h('button', { class: 'btn', type: 'submit' }, '저장'))));

  // ── 내 로그 ──
  const list = h('ul', { class: 'my-posts' }, h('li', { class: 'empty' }, '불러오는 중…'));
  async function loadPosts() {
    try {
      const posts = await listMyPosts(session.user.uid);
      list.replaceChildren(...(posts.length
        ? posts.map((p) => h('li', {},
            h('a', { class: 'my-title', href: `/p/${p.id}`, 'data-link': '' }, p.title),
            h('span', { class: 'chip' }, skinOf(p.skin).name),
            h('span', { class: 'chip' }, VISIBILITY.find((v) => v.id === p.visibility)?.name || ''),
            h('time', {}, formatDate(p.createdAt, false)),
            h('span', { class: 'grow' }),
            h('a', { class: 'link-btn', href: `/edit/${p.id}`, 'data-link': '' }, '수정'),
            h('button', { class: 'link-btn danger', type: 'button', async onClick() {
              if (!confirm(`"${p.title}" 을(를) 삭제할까요?`)) return;
              await deletePost(p.id).then(loadPosts).catch(() => toast('삭제 실패'));
            } }, '삭제')))
        : [h('li', { class: 'empty' }, '아직 쓴 로그가 없어요.')]));
    } catch (e) { console.error(e); list.replaceChildren(h('li', { class: 'empty' }, '목록을 불러오지 못했어요.')); }
  }
  loadPosts();

  const root = h('section', { class: 'me' },
    h('h1', { class: 'page-h' }, '설정'),
    profile,
    h('section', { class: 'panel-card' },
      h('h2', {}, '내 추천인 코드'),
      h('p', { class: 'hint' }, '이 코드로 가입한 사람은 로그를 올릴 수 있어요.'),
      h('div', { class: 'code-box' },
        h('code', {}, me.inviteCode),
        h('button', { class: 'btn ghost', type: 'button', async onClick() { toast((await copyText(me.inviteCode)) ? '코드를 복사했어요' : '복사 실패'); } }, '코드 복사'),
        h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(inviteLink)) ? '초대 링크를 복사했어요' : '복사 실패'); } }, '초대 링크 복사'))),
    h('section', { class: 'panel-card' }, h('h2', {}, '내 로그'), list),
    h('div', { class: 'row-l' },
      h('a', { class: 'btn', href: '/write', 'data-link': '' }, '새 로그'),
      isAdmin() ? h('a', { class: 'btn ghost', href: '/admin', 'data-link': '' }, '관리자') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', type: 'button', async onClick() { await signOut(); toast('로그아웃했어요'); navigate('/'); } }, '로그아웃')));
  return { el: root };
}
