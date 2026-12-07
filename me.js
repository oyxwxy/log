// 프로필: 이름, 소개, 아바타(메타데이터 제거 후 정사각 크롭), 추천인 코드
import { h, toast, copyText, appUrl } from './util.js';
import { session, signOut, saveProfile, uploadImage, isAdmin } from './store.js';

export default async function meView(ctx) {
  const { navigate } = ctx;
  if (!session.user || !session.profile) { navigate('/login?next=/me'); return { el: h('div') }; }
  const me = session.profile;
  const inviteLink = appUrl(`/login?code=${me.inviteCode}`);
  let avatar = me.avatar || '';

  const preview = h('div', { class: 'avatar-lg' });
  const drawAvatar = () =>
    preview.replaceChildren(avatar ? h('img', { src: avatar, alt: '', referrerpolicy: 'no-referrer' }) : h('i', {}, [...me.displayName][0] || '·'));
  drawAvatar();

  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      toast('업로드 중');
      avatar = await uploadImage(f, { square: 256 }); // 정사각 256px, 메타데이터 제거
      drawAvatar();
      toast('메타데이터 제거 후 업로드됨');
    } catch (e) { console.error(e); toast('실패: ' + (e.message || '')); }
  });

  const nameIn = h('input', { maxlength: 24, value: me.displayName, required: true });
  const bioIn = h('textarea', { rows: 3, maxlength: 160, placeholder: '소개' });
  bioIn.value = me.bio || '';

  const form = h('form', {
    class: 'panel',
    async onSubmit(e) {
      e.preventDefault();
      try { await saveProfile({ displayName: nameIn.value, bio: bioIn.value, avatar }); toast('저장됨'); }
      catch (err) { console.error(err); toast('실패: ' + (err.message || '')); }
    },
  },
    h('span', { class: 'lbl mono' }, 'PROFILE'),
    h('div', { class: 'profile-row' },
      preview,
      h('div', { class: 'col' },
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onClick() { file.click(); } }, '사진'),
          h('button', { class: 'btn', type: 'button', onClick() { avatar = ''; drawAvatar(); } }, '제거'), file))),
    h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'NAME'), nameIn),
    h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'BIO'), bioIn),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, '저장')));

  const invite = h('div', { class: 'panel' },
    h('span', { class: 'lbl mono' }, 'INVITE CODE'),
    h('div', { class: 'code-box' },
      h('code', {}, me.inviteCode),
      h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(me.inviteCode)) ? '복사됨' : '실패'); } }, '코드'),
      h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(inviteLink)) ? '복사됨' : '실패'); } }, '링크')));

  const root = h('section', { class: 'me narrow-col' },
    h('h1', { class: 'page-h' }, 'ME'),
    form, invite,
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: '/write', 'data-link': '' }, '쓰기'),
      isAdmin() ? h('a', { class: 'btn', href: '/admin', 'data-link': '' }, '관리') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', type: 'button', async onClick() { await signOut(); toast('로그아웃됨'); navigate('/'); } }, '로그아웃')));
  return { el: root };
}
