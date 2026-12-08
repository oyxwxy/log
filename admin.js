// 관리자: 탭(회원 · 추천인 코드 · 글 · 사이트)으로 나눈 관리 화면
// - 추천인 코드는 관리자만 만들 수 있고, 만들 때 사용 횟수를 정해요.
// - 회원마다 '코드 공유' 스위치를 켜면 그 회원도 (최대 10회짜리) 코드를 직접 만들어 나눠 줄 수 있어요.
import { h, toast, copyText, formatDate, clip } from './util.js';
import {
  session, isAdmin, getSite, saveSite, SITE_DEFAULT, uploadImage,
  listInvites, createInvite, setInviteMax, inviteLeft, INVITE_MAX_ADMIN,
  listUsers, setUserRole, setCanInvite, listAllPosts, deletePost,
} from './store.js';
import { skinOf, visOf } from './skins.js';
import { inviteRow } from './invite-ui.js';

const TABS = [
  { id: 'users', name: '회원' },
  { id: 'invites', name: '추천인 코드' },
  { id: 'posts', name: '글' },
  { id: 'site', name: '사이트' },
];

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
    try {
      const url = await uploadImage(file, { title: 'OG 이미지 편집' }); // 사진 편집기가 열려요
      if (!url) return;
      f.ogImage.value = url; drawCard(); drawSnippet();
    } catch (e) { console.error(e); toast('업로드 실패: ' + (e.message || '')); }
  });

  const siteForm = h('form', {
    class: 'panel-card admin-form',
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
      h('p', { class: 'hint' }, 'index.html 의 <!--OG--> ~ <!--/OG--> 를 위 내용으로 바꿔 주세요.'),
      h('button', { class: 'btn ghost', type: 'button', async onClick() { toast((await copyText(snippet.value)) ? '태그를 복사했어요' : '복사 실패'); } }, '태그 복사')),
    h('div', { class: 'row end' }, h('button', { class: 'btn big', type: 'submit' }, '저장')));


  // ───────── 요약 숫자 ─────────
  const stat = { users: '–', invites: '–', posts: '–' };
  const statEl = h('div', { class: 'stats' });
  const drawStats = () => statEl.replaceChildren(
    ...[['회원', stat.users], ['사용 가능한 코드', stat.invites], ['글', stat.posts]].map(([k, v]) =>
      h('div', { class: 'stat' }, h('b', {}, String(v)), h('small', {}, k))));
  drawStats();

  // ───────── 회원 탭 ─────────
  const userList = h('ul', { class: 'rows user-rows' });
  const nameOf = new Map(); // uid → 이름 (익명 글의 실제 작성자를 관리자에게만 보여 줘요)
  async function loadUsers() {
    try {
      const items = await listUsers();
      stat.users = items.length; drawStats();
      items.forEach((u) => nameOf.set(u.id, u.displayName));
      drawPosts();
      userList.replaceChildren(...items.map((u) => {
        const me = u.id === session.user.uid;
        const admin = u.role === 'admin';
        const ava = u.avatar
          ? h('img', { class: 'ava sm', src: u.avatar, alt: '' })
          : h('span', { class: 'ava sm ph' }, [...(u.displayName || '?')][0].toUpperCase());
        const share = admin
          ? h('span', { class: 'sw-fixed', title: '관리자는 항상 코드를 만들 수 있어요' }, '코드 공유 · 항상')
          // 라벨은 스위치 밖(.sw-lab)에 둬요 — 스위치(46×26) 안에 글자를 넣으면 튀어나와요
          : h('span', { class: 'sw-lab' + (u.canInvite ? ' on' : '') },
              h('span', {}, '코드 공유'),
              h('button', {
                type: 'button', class: 'switch' + (u.canInvite ? ' on' : ''), role: 'switch', 'aria-checked': String(!!u.canInvite), 'aria-label': `${u.displayName} 코드 공유`,
                title: '켜면 이 회원이 추천인 코드를 직접 만들어 나눠 줄 수 있어요',
                async onClick(e) {
                  const btn = e.currentTarget;
                  const to = !u.canInvite;
                  btn.disabled = true;
                  try { await setCanInvite(u.id, to); toast(`${u.displayName} 님 코드 공유 ${to ? '켬' : '끔'}`); await loadUsers(); }
                  catch (err) { console.error(err); toast('바꾸지 못했어요. 규칙 배포를 확인해 주세요.'); btn.disabled = false; }
                },
              }));
        return h('li', { class: 'user-row' },
          ava,
          h('div', { class: 'u-main' },
            h('div', { class: 'u-name' }, h('b', {}, u.displayName), admin ? h('span', { class: 'chip role' }, 'ADMIN') : null, me ? h('span', { class: 'chip' }, '나') : null),
            h('small', {}, `${u.createdAt ? formatDate(u.createdAt, false) : ''} 입장 · 코드 ${u.invitedByCode || '-'}`)),
          share,
          me ? null : h('button', {
            class: 'link-btn', type: 'button',
            async onClick() {
              const to = admin ? 'member' : 'admin';
              if (confirm(`${u.displayName} 님을 ${to === 'admin' ? '관리자' : '일반 회원'}으로 바꿀까요?`)) await setUserRole(u.id, to).then(loadUsers).catch(() => toast('실패'));
            },
          }, admin ? '관리자 해제' : '관리자로'));
      }));
    } catch (e) { console.error(e); userList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }

  // ───────── 추천인 코드 탭 ─────────
  const invList = h('ul', { class: 'rows invite-rows' });
  const countIn = h('input', { class: 'num-in', type: 'number', inputmode: 'numeric', min: 1, max: INVITE_MAX_ADMIN, value: 1, 'aria-label': '사용 횟수' });
  const clampCount = () => { countIn.value = Math.max(1, Math.min(INVITE_MAX_ADMIN, Math.round(+countIn.value || 1))); };
  countIn.addEventListener('change', clampCount);
  const bump = (d) => { countIn.value = (+countIn.value || 1) + d; clampCount(); };
  const memoIn = h('input', { maxlength: 40, placeholder: '메모 (선택) — 예: 친구 A' });
  async function loadInvites() {
    try {
      const items = await listInvites();
      stat.invites = items.filter((i) => inviteLeft(i) > 0).length; drawStats();
      invList.replaceChildren(...(items.length
        ? items.map((i) => inviteRow(i, loadInvites, {
            showOwner: true,
            async onEdit(inv) {
              const v = prompt(`코드 ${inv.id} 의 사용 가능 횟수 (이미 ${inv.uses || 0}회 사용됨)`, String(inv.maxUses ?? ''));
              if (v == null) return;
              const n = Math.round(Number(v));
              if (!Number.isFinite(n) || n < Math.max(1, inv.uses || 0) || n > INVITE_MAX_ADMIN) return toast(`${Math.max(1, inv.uses || 0)}~${INVITE_MAX_ADMIN} 사이로 적어 주세요.`);
              await setInviteMax(inv.id, n).then(loadInvites).catch(() => toast('바꾸지 못했어요'));
            },
          }))
        : []));
    } catch (e) { console.error(e); invList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }
  const makeBtn = h('button', { class: 'btn', type: 'button', async onClick() {
    clampCount();
    makeBtn.disabled = true;
    try {
      const c = await createInvite({ maxUses: +countIn.value, memo: memoIn.value });
      memoIn.value = '';
      toast((await copyText(c)) ? `새 코드 ${c} (복사됨)` : `새 코드: ${c}`);
      await loadInvites();
    } catch (e) { console.error(e); toast('만들지 못했어요. 규칙 배포를 확인해 주세요.'); }
    finally { makeBtn.disabled = false; }
  } }, '＋ 코드 만들기');
  const inviteTab = h('div', {},
    h('section', { class: 'panel-card' },
      h('h2', {}, '새 추천인 코드'),
            h('div', { class: 'invite-new' },
        h('span', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': '횟수 줄이기', onClick() { bump(-1); } }, '−'), countIn,
          h('button', { type: 'button', 'aria-label': '횟수 늘리기', onClick() { bump(1); } }, '+')),
        h('span', { class: 'unit' }, '회 사용'), memoIn, makeBtn)),
    h('section', { class: 'panel-card' }, h('h2', {}, '코드 목록'), invList));

  // ───────── 글 탭 ─────────
  const postList = h('ul', { class: 'rows' });
  let allPosts = [];
  const findIn = h('input', { type: 'search', placeholder: '제목·작성자로 찾기', 'aria-label': '글 찾기' });
  function drawPosts() {
    const q = findIn.value.trim().toLowerCase();
    const items = allPosts.filter((p) => !q || `${p.title} ${p.authorName}`.toLowerCase().includes(q));
    postList.replaceChildren(...(items.length ? items.map((p) =>
      h('li', { class: 'post-row' },
        h('a', { href: `/p/${p.id}`, 'data-link': '', class: 'my-title' }, clip(p.title, 40)),
        h('span', { class: 'chip' }, p.anonymous ? `익명 · ${nameOf.get(p.authorUid) || '?'}` : p.authorName), h('span', { class: 'chip' }, skinOf(p.skin).name),
        p.visibility !== 'public' ? h('span', { class: 'chip lock' }, visOf(p.visibility).name) : null,
        p.locked ? h('span', { class: 'chip lock' }, '[#] 비밀번호') : null,
        h('time', {}, formatDate(p.createdAt, false)),
        h('span', { class: 'grow' }),
        h('a', { class: 'link-btn', href: `/edit/${p.id}`, 'data-link': '' }, '수정'),
        h('button', { class: 'link-btn danger', type: 'button', async onClick() { if (confirm(`"${p.title}" 삭제?`)) await deletePost(p.id).then(loadPosts).catch(() => toast('실패')); } }, '삭제')))
      : []));
  }
  findIn.addEventListener('input', drawPosts);
  async function loadPosts() {
    try { allPosts = await listAllPosts(); stat.posts = allPosts.length; drawStats(); drawPosts(); }
    catch (e) { console.error(e); postList.replaceChildren(h('li', { class: 'empty' }, '불러오지 못했어요.')); }
  }
  const postsTab = h('section', { class: 'panel-card' }, h('h2', {}, '모든 글'), h('div', { class: 'fld' }, findIn), postList);

  // ───────── 탭 전환 ─────────
  const body = h('div', { class: 'admin-body' });
  const panes = {
    users: h('section', { class: 'panel-card' }, h('h2', {}, '회원'), userList),
    invites: inviteTab,
    posts: postsTab,
    site: siteForm,
  };
  let tab = TABS.some((t) => t.id === ctx.query.get('tab')) ? ctx.query.get('tab') : 'users';
  const seg = h('div', { class: 'seg admin-seg', role: 'tablist' });
  function drawTab() {
    seg.replaceChildren(...TABS.map((t) => h('button', {
      type: 'button', role: 'tab', class: tab === t.id ? 'on' : '', 'aria-selected': String(tab === t.id),
      onClick() { tab = t.id; drawTab(); },
    }, t.name)));
    body.replaceChildren(panes[tab]);
  }
  drawTab();
  loadUsers(); loadInvites(); loadPosts(); // 요약 숫자를 위해 한 번에 불러와요

  const root = h('section', { class: 'admin' },
    h('h1', { class: 'page-h' }, '관리자'),
    statEl, seg, body);
  return { el: root };
}
