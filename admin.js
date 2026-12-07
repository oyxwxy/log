// 관리자: 사이트 문구 + 메인 OG 태그 만들기, 추천인 코드, 회원, 글 관리
import { h, toast, copyText, formatDate, clip, appUrl } from './util.js';
import {
  session, isAdmin, getSite, saveSite, SITE_DEFAULT, uploadImage,
  listInvites, createInvite, deleteInvite, listUsers, setUserRole, listAllPosts, deletePost,
} from './store.js';

export default async function adminView(ctx) {
  const { bg, navigate } = ctx;
  bg.setShape('rings');
  bg.setTheme('light');

  if (!session.user || !isAdmin()) {
    toast('관리자만 들어올 수 있어요.');
    navigate('/');
    return { el: h('div') };
  }
  const site = await getSite(true);

  // ── 사이트/메인 OG ──
  const f = {
    siteTitle: h('input', { maxlength: 40, value: site.siteTitle }),
    tagline: h('input', { maxlength: 80, value: site.tagline }),
    ogTitle: h('input', { maxlength: 120, value: site.ogTitle }),
    ogDesc: h('textarea', { rows: 2, maxlength: 300 }),
    ogImage: h('input', { type: 'url', maxlength: 600, value: site.ogImage, placeholder: 'https://…' }),
  };
  f.ogDesc.value = site.ogDesc;
  const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const card = h('div', { class: 'og-card' });
  const drawCard = () => {
    const img = f.ogImage.value.trim();
    card.replaceChildren(
      img ? h('div', { class: 'og-img', style: { backgroundImage: `url("${img.replace(/"/g, '%22')}")` } }) : h('div', { class: 'og-img none' }, '이미지 없음'),
      h('div', { class: 'og-txt' }, h('small', {}, location.host), h('b', {}, clip(f.ogTitle.value || f.siteTitle.value, 60)), h('span', {}, clip(f.ogDesc.value, 110))));
  };
  const snippet = h('textarea', { rows: 9, readonly: true, class: 'snippet', 'aria-label': '복사할 OG 태그' });
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  function drawSnippet() {
    const t = esc(f.ogTitle.value || f.siteTitle.value);
    const d = esc(f.ogDesc.value);
    const i = esc(f.ogImage.value.trim());
    snippet.value = `<!--OG-->
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(f.siteTitle.value)}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${i}">
<meta name="twitter:card" content="${i ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${i}">
<!--/OG-->`;
  }
  Object.values(f).forEach((el) => el.addEventListener('input', () => { drawCard(); drawSnippet(); }));
  drawCard();
  drawSnippet();
  fileIn.addEventListener('change', async () => {
    const file = fileIn.files[0];
    fileIn.value = '';
    if (!file) return;
    try { toast('업로드 중…'); f.ogImage.value = await uploadImage(file); drawCard(); drawSnippet(); } catch (e) { toast('업로드 실패'); }
  });

  const siteForm = h('form', {
    class: 'card admin-form',
    async onSubmit(e) {
      e.preventDefault();
      try {
        await saveSite({
          siteTitle: f.siteTitle.value.trim() || SITE_DEFAULT.siteTitle,
          tagline: f.tagline.value.trim(),
          ogTitle: f.ogTitle.value.trim(),
          ogDesc: f.ogDesc.value.trim(),
          ogImage: f.ogImage.value.trim(),
        });
        toast('저장했어요 (OG는 아래 태그를 index.html에 붙여 넣어야 반영돼요)', 3600);
      } catch (err) {
        console.error(err);
        toast('저장 실패');
      }
    },
  },
    h('h2', {}, '사이트 · 메인 OG'),
    h('label', { class: 'fld' }, h('span', {}, '사이트 이름'), f.siteTitle),
    h('label', { class: 'fld' }, h('span', {}, '메인 한 줄 문구(다이얼 가운데)'), f.tagline),
    h('label', { class: 'fld' }, h('span', {}, 'OG 제목'), f.ogTitle),
    h('label', { class: 'fld' }, h('span', {}, 'OG 설명'), f.ogDesc),
    h('label', { class: 'fld' }, h('span', {}, 'OG 이미지'), h('div', { class: 'row' }, f.ogImage, h('button', { class: 'btn ghost', type: 'button', onClick() { fileIn.click(); } }, '업로드'), fileIn)),
    card,
    h('div', { class: 'fld' },
      h('span', {}, 'index.html 에 붙여 넣을 OG 태그'),
      snippet,
      h('p', { class: 'hint' }, '카톡·트위터 같은 미리보기는 index.html 안의 태그를 읽어요. 위 내용을 복사해서 index.html 의 <!--OG--> ~ <!--/OG--> 부분을 통째로 바꿔 주세요. 저장 버튼은 사이트 이름·한 줄 문구에만 적용돼요.'),
      h('button', { class: 'btn ghost', type: 'button', async onClick() { toast((await copyText(snippet.value)) ? '태그를 복사했어요' : '복사 실패'); } }, '태그 복사')),
    h('div', { class: 'row end' }, h('button', { class: 'btn big', type: 'submit' }, '저장')));

  // ── 초대 코드 ──
  const invList = h('ul', { class: 'rows' });
  async function loadInvites() {
    try {
      const items = await listInvites();
      invList.replaceChildren(...items.map((i) =>
        h('li', {},
          h('code', {}, i.id), h('span', { class: 'chip' }, i.ownerName || ''), h('time', {}, formatDate(i.createdAt, false)),
          h('span', { class: 'grow' }),
          h('button', { class: 'link-btn', type: 'button', async onClick() { toast((await copyText(appUrl(`/login?code=${i.id}`))) ? '초대 링크 복사' : '실패'); } }, '링크'),
          h('button', { class: 'link-btn danger', type: 'button', async onClick() { if (confirm(`코드 ${i.id} 를 삭제할까요? 이 코드로는 더 이상 가입할 수 없어요.`)) await deleteInvite(i.id).then(loadInvites).catch(() => toast('실패')); } }, '삭제'))));
    } catch (e) { invList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }
  loadInvites();

  // ── 회원 ──
  const userList = h('ul', { class: 'rows' });
  async function loadUsers() {
    try {
      const items = await listUsers();
      userList.replaceChildren(...items.map((u) =>
        h('li', {},
          h('b', {}, u.displayName), h('span', { class: 'chip' }, u.role), h('small', {}, `← ${u.invitedByCode || '-'}`), h('time', {}, formatDate(u.createdAt, false)),
          h('span', { class: 'grow' }),
          u.id === session.user.uid ? null
            : h('button', {
                class: 'link-btn', type: 'button',
                async onClick() {
                  const to = u.role === 'admin' ? 'member' : 'admin';
                  if (confirm(`${u.displayName} 님을 ${to} 로 바꿀까요?`)) await setUserRole(u.id, to).then(loadUsers).catch(() => toast('실패'));
                },
              }, u.role === 'admin' ? '관리자 해제' : '관리자로'))));
    } catch (e) { userList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }
  loadUsers();

  // ── 글 ──
  const postList = h('ul', { class: 'rows' });
  async function loadPosts() {
    try {
      const items = await listAllPosts();
      postList.replaceChildren(...items.map((p) =>
        h('li', {},
          h('a', { href: `/p/${p.id}`, 'data-link': '', class: 'my-title' }, clip(p.title, 40)),
          h('span', { class: 'chip' }, p.authorName), h('span', { class: 'chip' }, p.visibility), h('time', {}, formatDate(p.createdAt, false)),
          h('span', { class: 'grow' }),
          h('a', { class: 'link-btn', href: `/edit/${p.id}`, 'data-link': '' }, '수정'),
          h('button', { class: 'link-btn danger', type: 'button', async onClick() { if (confirm(`"${p.title}" 삭제?`)) await deletePost(p.id).then(loadPosts).catch(() => toast('실패')); } }, '삭제'))));
    } catch (e) { postList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }
  loadPosts();

  const root = h('section', { class: 'admin' },
    h('h1', { class: 'page-h' }, '관리자'),
    siteForm,
    h('div', { class: 'panel-card' },
      h('div', { class: 'row' }, h('h2', {}, '추천인 코드'), h('span', { class: 'grow' }),
        h('button', { class: 'btn', type: 'button', async onClick() { try { const c = await createInvite(); toast(`새 코드: ${c}`); loadInvites(); } catch (e) { toast('실패'); } } }, '＋ 새 코드')),
      invList),
    h('div', { class: 'panel-card' }, h('h2', {}, '회원'), userList),
    h('div', { class: 'panel-card' }, h('h2', {}, '모든 글'), postList));
  return { el: root };
}
