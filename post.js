// 글 화면 — 스킨별 장식 + 본문 + 공유 링크 + 댓글
import { h, mdLite, formatDate, excerpt, setMeta, toast, copyText, postShareUrl } from './util.js';
import { getPost, deletePost, session, isAdmin, getSite } from './store.js';
import { skinOf, visOf } from './skins.js';
import { commentsSection } from './comments.js';
import { decoFor, prizeLine, openArticle } from './postlook.js';
import { unlockText, rememberPw, knownPw } from './lock.js';
import { LOCK_ART } from './ascii-art.js';

export default async function postView(ctx) {
  const { bg, navigate } = ctx;
  const id = ctx.params[0];
  let post;
  try {
    post = await getPost(id);
  } catch (e) {
    console.error(e);
    return notFound(bg, session.user ? '이 글을 볼 수 있는 권한이 없어요.' : '볼 수 없는 글이에요. 회원 공개 글이라면 로그인 후 다시 열어 보세요.', !session.user);
  }
  if (!post) return notFound(bg, '찾을 수 없는 글이에요.');

  const skin = skinOf(post.skin);
  bg.setShape(skin.shape);
  bg.setTheme(skin.dark ? 'dark' : 'light');
  document.body.classList.toggle('dark-skin', !!skin.dark);

  const site = await getSite();
  const url = postShareUrl(post.id);
  setMeta({
    title: post.ogTitle || post.title,
    desc: post.ogDesc || (post.locked ? '비밀번호가 걸린 글이에요.' : excerpt(post.body, 120)) || site.ogDesc,
    image: post.ogImage || site.ogImage || '',
    url,
  });

  const vis = visOf(post.visibility);
  const canEdit = !post.demo && session.user && (post.authorUid === session.user.uid || isAdmin());

  const bodyEl = h('div', { class: 'post-body md' });
  const article = h('article', { class: `post skin-${skin.id}`, style: `--acc:${post.accent || '#1fd17f'}` });
  article.append(
    ...decoFor(skin.id),
    h('header', { class: 'post-head' },
      h('h1', {}, post.title),
      h('div', { class: 'meta' },
        post.demo || !post.authorUid ? h('span', {}, post.authorName || 'anonymous') : h('a', { href: `/u/${post.authorUid}`, 'data-link': '' }, post.authorName || 'anonymous'),
        h('time', {}, formatDate(post.createdAt)),
        post.visibility && post.visibility !== 'public' ? h('span', { class: 'badge' }, vis.name) : null,
        post.locked ? h('span', { class: 'badge' }, '[#] 비밀번호') : null,
        post.demo ? h('span', { class: 'badge' }, '샘플') : null)),
    bodyEl
  );
  if (skin.id === 'map') article.append(prizeLine());

  // 댓글 영역 — 잠긴 글은 풀린 뒤에만, 닫아 둔 글은 안내만
  const commentsBox = h('div', { class: 'comments-box' });
  let comments = null;
  const mountComments = () => {
    if (comments || !commentsBox) return;
    if (post.noComments) { commentsBox.replaceChildren(h('p', { class: 'hint comments-off' }, '이 글은 댓글과 반응이 닫혀 있어요.')); return; }
    comments = commentsSection(post);
    commentsBox.replaceChildren(comments.el);
  };

  // 본문 그리기 — 비밀번호 글이면 잠금 화면 → 풀면 본문
  const showBody = (text) => {
    bodyEl.innerHTML = mdLite(text);
    mountComments();
  };
  if (post.locked && post.enc) {
    const lockUi = (msg) => {
      const pw = h('input', { type: 'password', class: 'pw-in', placeholder: '비밀번호', autocomplete: 'off', 'aria-label': '비밀번호', required: true });
      const err = h('small', { class: 'pw-err' }, msg || '');
      const btn = h('button', { class: 'btn', type: 'submit' }, '열기');
      const form = h('form', {
        class: 'lock-box',
        async onSubmit(e) {
          e.preventDefault();
          if (!pw.value) return;
          btn.disabled = true;
          try {
            const plain = await unlockText(post.body, post.enc, pw.value);
            rememberPw(post.id, pw.value);
            showBody(plain);
          } catch (x) {
            err.textContent = x?.code === 'app/bad-password' ? '비밀번호가 맞지 않아요.' : (x?.message || '열지 못했어요.');
            pw.select();
            btn.disabled = false;
          }
        },
      },
        h('pre', { class: 'lock-art', 'aria-hidden': 'true' }, LOCK_ART.join('\n')),
        h('p', { class: 'lock-t' }, '비밀번호가 걸린 글이에요'),
        h('div', { class: 'row-c' }, pw, btn), err);
      bodyEl.replaceChildren(form);
      setTimeout(() => pw.focus({ preventScroll: true }), 0);
    };
    const saved = knownPw(post.id);
    if (saved) {
      try { showBody(await unlockText(post.body, post.enc, saved)); } catch (e) { lockUi(); }
    } else lockUi();
  } else showBody(post.body);
  // 공유/관리 버튼
  const share = h('div', { class: 'post-actions' },
    h('button', {
      class: 'btn', type: 'button',
      async onClick() { toast((await copyText(url)) ? '링크를 복사했어요' : '복사에 실패했어요. 주소창의 링크를 사용해 주세요.'); },
    }, '🔗 링크 복사'),
    navigator.share
      ? h('button', { class: 'btn ghost', type: 'button', onClick() { navigator.share({ title: post.title, url }).catch(() => {}); } }, '공유')
      : null,
    canEdit ? h('a', { class: 'btn ghost', href: `/edit/${post.id}`, 'data-link': '' }, '수정') : null,
    canEdit
      ? h('button', {
          class: 'btn ghost danger', type: 'button',
          async onClick() {
            if (!confirm('이 로그를 삭제할까요? 되돌릴 수 없어요.')) return;
            try {
              await deletePost(post.id);
              toast('삭제했어요');
              navigate('/');
            } catch (e) {
              toast('삭제하지 못했어요.');
            }
          },
        }, '삭제')
      : null
  );

  const back = h('a', { class: 'back', href: '/', 'data-link': '' }, '← 목록으로');

  const root = h('div', { class: 'post-wrap' }, back, article, share, commentsBox);

  // 종이학 스킨: 접힌 모양에서 펼쳐지며 등장
  openArticle(article, skin.id);

  return {
    el: root,
    destroy() {
      comments?.destroy?.();
      document.body.classList.remove('dark-skin');
      bg.setTheme('light');
    },
  };
}

function notFound(bg, msg, askLogin = false) {
  bg.setShape('rings');
  bg.setTheme('light');
  return {
    el: h('div', { class: 'notfound' },
      h('h1', {}, '404'),
      h('p', { class: 'hand' }, msg),
      h('div', { class: 'row-c' },
        askLogin ? h('a', { class: 'btn', href: '/login?next=' + encodeURIComponent(location.hash.slice(1)), 'data-link': '' }, '로그인') : null,
        h('a', { class: askLogin ? 'btn ghost' : 'btn', href: '/', 'data-link': '' }, '타임라인으로'))),
  };
}
