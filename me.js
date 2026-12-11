// 내 페이지: 처음엔 '프로필'(사진·이름·소개 + 내가 쓴 글)이 떠요. 수정은 버튼을 눌러야 열려요.
// 관리자가 '코드 공유'를 켜 준 회원에게만 추천인 코드 패널이 보여요.
import { h, toast, formatDate, excerpt, clip, accentStyle } from './util.js';
import {
  session, signOut, listMyPosts, deletePost, isAdmin, saveProfile, uploadImage, refreshProfile,
  canShareInvite, listMyInvites, createInvite, INVITE_MAX_MEMBER,
} from './store.js';
import { inviteRow } from './invite-ui.js';
import { skinOf, visOf } from './skins.js';
import { memoWall, viewSwitch } from './wall.js';
import { colorPicker } from './colorpicker.js';
import { ICON } from './ascii-art.js';

export default async function meView(ctx) {
  const { bg, navigate, query } = ctx;
  bg.setTheme('light');
  if (!session.user || !session.profile) {
    navigate('/login?next=/me');
    return { el: h('div') };
  }
  await refreshProfile().catch(() => {}); // 관리자가 방금 켠 '코드 공유'를 바로 반영
  const me = session.profile;
  const acc = me.accent || '#1fd17f';

  // ───────── 프로필 보기 (기본 화면) ─────────
  const face = (cls) => h('i', { class: cls }, [...me.displayName][0].toUpperCase());
  const avatarEl = me.avatar
    ? h('img', { class: 'ava big', src: me.avatar, alt: '' })
    : h('span', { class: 'cube-wrap big', 'aria-hidden': 'true' }, h('span', { class: 'cube' }, face('f'), face('b'), face('r'), face('l'), face('t'), face('d')));

  const editBtn = h('button', { class: 'btn ghost', type: 'button', 'aria-expanded': 'false', onClick() { toggleEdit(); } }, '프로필 수정');
  const head = h('div', { class: 'profile-head' },
    avatarEl,
    h('div', { class: 'profile-info' },
      h('h1', { class: 'page-h' }, me.displayName, isAdmin() ? h('span', { class: 'chip role' }, 'ADMIN') : null),
      h('p', { class: 'bio' }, me.bio || ''),
      h('p', { class: 'meta' }, me.createdAt ? h('span', {}, `${formatDate(me.createdAt, false)} 입장`) : null),
      h('div', { class: 'row-l' },
        h('a', { class: 'btn', href: '/write', 'data-link': '' }, '새 로그'),
        editBtn,
        isAdmin() ? h('a', { class: 'btn ghost', href: '/admin', 'data-link': '' }, '관리자') : null,
        h('span', { class: 'grow' }),
        h('button', { class: 'link-btn', type: 'button', async onClick() { await signOut(); toast('로그아웃했어요'); navigate('/'); } }, '로그아웃'))));

  // ───────── 프로필 수정 (눌렀을 때만 열림) ─────────
  let avatar = me.avatar || '';
  const editFace = h('div', { class: 'ava-edit' });
  const nameIn = h('input', { maxlength: 24, value: me.displayName, required: true });
  const drawFace = () => {
    editFace.replaceChildren(avatar
      ? h('img', { class: 'ava big', src: avatar, alt: '프로필 사진' })
      : h('span', { class: 'ava big ph' }, [...(nameIn.value || me.displayName)][0].toUpperCase()));
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    try {
      const url = await uploadImage(f, { avatar: true }); // 사진 편집기(동그란 프로필 자르기)가 열려요. 취소하면 null
      if (!url) return;
      avatar = url;
      drawFace(); toast('사진을 골랐어요. 저장을 눌러 주세요.');
    } catch (e) { console.error(e); toast('업로드 실패: ' + (e.message || ''), 4000); }
  });
  const bioIn = h('textarea', { rows: 3, maxlength: 160, placeholder: '한두 줄 소개' });
  bioIn.value = me.bio || '';
  const count = h('small', { class: 'hint' }, `${bioIn.value.length}/160`);
  bioIn.addEventListener('input', () => { count.textContent = `${bioIn.value.length}/160`; });
  nameIn.addEventListener('input', () => { if (!avatar) drawFace(); });
  const cp = colorPicker({ value: me.accent || '#1fd17f' });
  drawFace();

  const editPanel = h('form', {
    class: 'panel-card edit-panel', hidden: true,
    async onSubmit(e) {
      e.preventDefault();
      const displayName = nameIn.value.trim();
      if (!displayName) return toast('이름을 적어 주세요.');
      try {
        await saveProfile(session.user.uid, { displayName, bio: bioIn.value.trim().slice(0, 160), accent: cp.get(), avatar });
        toast('저장했어요');
        navigate('/me'); // 같은 주소면 화면만 다시 그려요
      } catch (err) { console.error(err); toast('저장하지 못했어요. 규칙 배포를 확인해 주세요.', 4000); }
    },
  },
    h('h2', {}, '프로필 수정'),
    h('div', { class: 'me-top' },
      h('div', { class: 'ava-col' }, editFace,
        h('button', { class: 'btn ghost', type: 'button', onClick() { file.click(); } }, '사진 바꾸기'),
        h('button', { class: 'link-btn', type: 'button', onClick() { avatar = ''; drawFace(); } }, '사진 지우기'), file),
      h('div', { class: 'me-fields' },
        h('label', { class: 'fld' }, h('span', {}, '이름'), nameIn),
        h('label', { class: 'fld' }, h('span', {}, '소개'), bioIn, count),
        h('div', { class: 'fld' }, h('span', {}, '내 포인트 색 (새 글의 기본 색)'), cp.el))),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', type: 'button', onClick() { toggleEdit(false); } }, '닫기'),
      h('button', { class: 'btn', type: 'submit' }, '저장')));

  function toggleEdit(force) {
    const open = typeof force === 'boolean' ? force : editPanel.hidden;
    editPanel.hidden = !open;
    editBtn.setAttribute('aria-expanded', String(open));
    editBtn.textContent = open ? '수정 닫기' : '프로필 수정';
    if (open) editPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ───────── 추천인 코드 (관리자가 켜 준 회원만) ─────────
  let invitePanel = null;
  if (canShareInvite()) {
    const list = h('ul', { class: 'rows invite-rows' }, h('li', { class: 'empty' }, '불러오는 중…'));
    const cap = isAdmin() ? 1000 : INVITE_MAX_MEMBER;
    const countIn = h('input', { class: 'num-in', type: 'number', inputmode: 'numeric', min: 1, max: cap, value: 1, 'aria-label': '사용 횟수' });
    const clampCount = () => { countIn.value = Math.max(1, Math.min(cap, Math.round(+countIn.value || 1))); };
    countIn.addEventListener('change', clampCount);
    const bump = (d) => { countIn.value = (+countIn.value || 1) + d; clampCount(); };
    const memoIn = h('input', { maxlength: 40, placeholder: '메모 (누구에게 줄 코드인지, 선택)' });
    async function loadInvites() {
      try {
        const items = await listMyInvites(session.user.uid);
        list.replaceChildren(...(items.length ? items.map((i) => inviteRow(i, loadInvites)) : []));
      } catch (e) { console.error(e); list.replaceChildren(h('li', { class: 'empty' }, '코드를 불러오지 못했어요.')); }
    }
    const makeBtn = h('button', { class: 'btn', type: 'button', async onClick() {
      clampCount();
      makeBtn.disabled = true;
      try { const c = await createInvite({ maxUses: +countIn.value, memo: memoIn.value }); memoIn.value = ''; toast(`새 코드: ${c}`); await loadInvites(); }
      catch (e) { console.error(e); toast(e?.code === 'permission-denied' ? '코드를 만들 권한이 없어요. 관리자에게 물어 주세요.' : '만들지 못했어요'); }
      finally { makeBtn.disabled = false; }
    } }, '＋ 코드 만들기');
    invitePanel = h('section', { class: 'panel-card invite-pane' },
      h('h2', {}, '내 추천인 코드'),
            h('div', { class: 'invite-new' },
        h('span', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': '횟수 줄이기', onClick() { bump(-1); } }, '−'), countIn,
          h('button', { type: 'button', 'aria-label': '횟수 늘리기', onClick() { bump(1); } }, '+')),
        h('span', { class: 'unit' }, '회 사용'), memoIn, makeBtn),
      list);
    loadInvites();
  }

  // ───────── 쓴 글: 메모벽(기본) / 목록 ─────────  (프로필 아래 탭: 쓴 글 | 내 추천인 코드)
  let view = 'wall', wall = null, hasPosts = false;
  const list = h('ul', { class: 'post-list' }, h('li', { class: 'empty' }, '불러오는 중…'));
  const wallBox = h('div', { class: 'wall-box' });
  const postsHead = h('h2', { class: 'sec-h' }, '쓴 글');
  const seg = viewSwitch(() => view, (v) => { view = v; paintView(); });
  seg.hidden = true;
  const head2 = h('div', { class: 'sec-row' }, postsHead, h('span', { class: 'grow' }), seg);
  function paintView() {
    wallBox.hidden = !hasPosts || view !== 'wall';
    list.hidden = hasPosts && view === 'wall';
    seg.hidden = !hasPosts;
  }
  async function loadPosts() {
    try {
      const posts = await listMyPosts(session.user.uid);
      hasPosts = posts.length > 0;
      postsHead.replaceChildren('쓴 글 ', h('span', { class: 'sec-n' }, String(posts.length)));
      wall?.destroy(); wall = null;
      if (hasPosts) { wall = memoWall(posts, (p) => navigate(`/p/${p.id}`)); wallBox.replaceChildren(wall.el); } else wallBox.replaceChildren();
      list.replaceChildren(...(posts.length
        ? posts.map((p) => h('li', { class: `post-item skin-${p.skin}`, style: accentStyle(p.accent, acc) },
            h('pre', { class: 'item-ico', 'aria-hidden': 'true' }, (ICON[p.skin] || ICON.sticky).join('\n')),
            h('div', { class: 'item-main' },
              h('a', { class: 'my-title', href: `/p/${p.id}`, 'data-link': '' }, p.title),
              h('p', { class: 'item-ex' }, p.locked ? '[#] 비밀번호가 걸린 글' : p.hideText ? '[~] 미리보기를 가린 글' : clip(excerpt(p.body, 110), 110)),
              h('div', { class: 'item-meta' },
                h('span', { class: 'chip' }, skinOf(p.skin).name),
                p.visibility !== 'public' ? h('span', { class: 'chip lock' }, visOf(p.visibility).name) : null,
                p.locked ? h('span', { class: 'chip lock' }, '[#] 비밀번호') : null,
                p.anonymous ? h('span', { class: 'chip lock' }, '익명') : null,
                h('time', {}, formatDate(p.createdAt, false)),
                h('span', { class: 'grow' }),
                h('a', { class: 'link-btn', href: `/edit/${p.id}`, 'data-link': '' }, '수정'),
                h('button', { class: 'link-btn danger', type: 'button', async onClick() {
                  if (!confirm(`"${p.title}" 을(를) 삭제할까요?`)) return;
                  await deletePost(p.id).then(loadPosts).catch(() => toast('삭제 실패'));
                } }, '삭제')))))
        : []));
      paintView();
    } catch (e) { console.error(e); list.replaceChildren(h('li', { class: 'empty' }, '목록을 불러오지 못했어요.')); }
  }
  loadPosts();

  // ───────── 탭: 쓴 글 / 내 추천인 코드 (코드 공유가 켜진 회원·관리자만 두 번째 탭이 보여요) ─────────
  const postsPane = h('div', { class: 'me-pane' }, head2, wallBox, list);
  const panes = { posts: postsPane, invite: invitePanel };
  const tabDefs = [['posts', '쓴 글'], invitePanel ? ['invite', '내 추천인 코드'] : null].filter(Boolean);
  let tab = tabDefs.some(([id]) => id === query.get('tab')) ? query.get('tab') : 'posts';
  const tabBar = h('div', { class: 'seg me-tabs', role: 'tablist', hidden: tabDefs.length < 2 });
  const body = h('div', { class: 'me-body' });
  function drawTab() {
    tabBar.replaceChildren(...tabDefs.map(([id, name]) => h('button', {
      type: 'button', role: 'tab', class: tab === id ? 'on' : '', 'aria-selected': String(tab === id),
      onClick() { tab = id; drawTab(); history.replaceState(null, '', `#/me${id === 'posts' ? '' : '?tab=' + id}`); },
    }, name)));
    body.replaceChildren(panes[tab]);
  }
  drawTab();

  const root = h('section', { class: 'profile me', style: `--acc:${acc}` }, head, editPanel, tabBar, body);
  return { el: root, destroy() { wall?.destroy(); wall = null; } };
}
