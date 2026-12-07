// 관리자: 사이트 문구 + 메인 OG 태그 만들기, 추천인 코드, 회원, 글 관리
import { h, toast, copyText, formatDate, clip, appUrl } from './util.js';
import {
  session, isAdmin, getSite, saveSite, SITE_DEFAULT, uploadImage,
  listInvites, createInvite, deleteInvite, listUsers, setUserRole, listAllPosts, deletePost,
} from './store.js';

export default async function adminView(ctx) {
  const { bg, navigate } = ctx;
  bg.focus('away');

  if (!session.user || !isAdmin()) {
    toast('권한 없음');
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
      img ? h('div', { class: 'og-img', style: { backgroundImage: `url("${img.replace(/"/g, '%22')}")` } }) : h('div', { class: 'og-img none' }, 'NO IMAGE'),
      h('div', { class: 'og-txt' }, h('small', {}, location.host), h('b', {}, clip(f.ogTitle.value || f.siteTitle.value, 60)), h('span', {}, clip(f.ogDesc.value, 110))));
  };
  const snippet = h('textarea', { rows: 9, readonly: true, class: 'snippet', 'aria-label': 'og tags' });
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
    try { toast('업로드 중'); f.ogImage.value = await uploadImage(file); drawCard(); drawSnippet(); } catch (e) { toast('실패'); }
  });

  const siteForm = h('form', {
    class: 'panel admin-form',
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
        toast('저장됨');
      } catch (err) {
        console.error(err);
        toast('실패');
      }
    },
  },
    h('h2', { class: 'sec-h mono' }, '// SITE · MAIN OG'),
    h('label', { class: 'fld' }, h('span', {}, 'SITE NAME'), f.siteTitle),
    h('label', { class: 'fld' }, h('span', {}, 'TAGLINE'), f.tagline),
    h('label', { class: 'fld' }, h('span', {}, 'OG TITLE'), f.ogTitle),
    h('label', { class: 'fld' }, h('span', {}, 'OG DESC'), f.ogDesc),
    h('label', { class: 'fld' }, h('span', {}, 'OG IMAGE'), h('div', { class: 'row' }, f.ogImage, h('button', { class: 'btn', type: 'button', onClick() { fileIn.click(); } }, '업로드'), fileIn)),
    card,
    h('div', { class: 'fld' },
      h('span', {}, 'TAG → index.html'),
      snippet,
      h('p', { class: 'hint mono' }, '<!--OG--> … <!--/OG-->'),
      h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(snippet.value)) ? '복사됨' : '복사 실패'); } }, '복사')),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, '저장')));

  // ── 초대 코드 ──
  const invList = h('ul', { class: 'rows' });
  async function loadInvites() {
    try {
      const items = await listInvites();
      invList.replaceChildren(...items.map((i) =>
        h('li', {},
          h('code', {}, i.id), h('span', { class: 'chip' }, i.ownerName || ''), h('time', {}, formatDate(i.createdAt, false)),
          h('span', { class: 'grow' }),
          h('button', { class: 'link-btn', type: 'button', async onClick() { toast((await copyText(appUrl(`/login?code=${i.id}`))) ? '복사됨' : '실패'); } }, '링크'),
          h('button', { class: 'link-btn danger', type: 'button', async onClick() { if (confirm(`${i.id} 삭제?`)) await deleteInvite(i.id).then(loadInvites).catch(() => toast('실패')); } }, '삭제'))));
    } catch (e) { invList.replaceChildren(h('li', { class: 'empty' }, '불러오기 실패')); }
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
                  if (confirm(`${u.displayName} → ${to}?`)) await setUserRole(u.id, to).then(loadUsers).catch(() => toast('실패'));
                },
              }, u.role === 'admin' ? 'ADMIN 해제' : 'ADMIN'))));
    } catch (e) { userList.replaceChildren(h('li', { class: 'empty' }, '불러오기 실패')); }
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
          h('button', { class: 'link-btn danger', type: 'button', async onClick() { if (confirm('삭제?')) await deletePost(p.id).then(loadPosts).catch(() => toast('실패')); } }, '삭제'))));
    } catch (e) { postList.replaceChildren(h('li', { class: 'empty' }, '불러오기 실패')); }
  }
  loadPosts();

  const root = h('section', { class: 'admin' },
    h('h1', { class: 'page-h' }, 'ADMIN'),
    siteForm,
    h('div', { class: 'panel' },
      h('div', { class: 'row' }, h('h2', { class: 'sec-h mono' }, '// INVITES'), h('span', { class: 'grow' }),
        h('button', { class: 'btn', type: 'button', async onClick() { try { const c = await createInvite(); toast(c); loadInvites(); } catch (e) { toast('실패'); } } }, '+ 코드')),
      invList),
    h('div', { class: 'panel' }, h('h2', { class: 'sec-h mono' }, '// USERS'), userList),
    h('div', { class: 'panel' }, h('h2', { class: 'sec-h mono' }, '// POSTS'), postList));
  return { el: root };
}
