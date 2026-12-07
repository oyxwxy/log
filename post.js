// 글 화면 — 스킨별 장식 + 본문 + 공유 링크 + 댓글
import { h, mdLite, formatDate, excerpt, setMeta, toast, copyText, prefersReducedMotion, postShareUrl } from './util.js';
import { getPost, deletePost, session, isAdmin, getSite } from './store.js';
import { skinOf, VISIBILITY } from './skins.js';
import { commentsSection } from './comments.js';
import { ICON } from './ascii-art.js';

function decoFor(skinId) {
  return [
    skinId === 'sticky' ? h('i', { class: 'deco tape' }) : null,
    h('pre', { class: 'deco post-ico', 'aria-hidden': 'true' }, (ICON[skinId] || ICON.sticky).join('\n')),
  ];
}

export default async function postView(ctx) {
  const { bg, navigate } = ctx;
  const id = ctx.params[0];
  let post;
  try {
    post = await getPost(id);
  } catch (e) {
    console.error(e);
    return notFound(bg, '이 글을 볼 수 있는 권한이 없어요.');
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
    desc: post.ogDesc || excerpt(post.body, 120) || site.ogDesc,
    image: post.ogImage || site.ogImage || '',
    url,
  });

  const vis = VISIBILITY.find((v) => v.id === post.visibility);
  const canEdit = !post.demo && session.user && (post.authorUid === session.user.uid || isAdmin());

  const article = h('article', { class: `post skin-${skin.id}`, style: `--acc:${post.accent || '#1fd17f'}` });
  article.append(
    ...decoFor(skin.id).filter(Boolean),
    h('header', { class: 'post-head' },
      h('h1', {}, post.title),
      h('div', { class: 'meta' },
        post.demo || !post.authorUid ? h('span', {}, post.authorName || 'anonymous') : h('a', { href: `/u/${post.authorUid}`, 'data-link': '' }, post.authorName || 'anonymous'),
        h('time', {}, formatDate(post.createdAt)),
        post.visibility && post.visibility !== 'public' ? h('span', { class: 'badge' }, vis?.name) : null,
        post.demo ? h('span', { class: 'badge' }, '샘플') : null)),
    h('div', { class: 'post-body md', html: mdLite(post.body) })
  );
  if (skin.id === 'map') article.append(h('p', { class: 'prize-line' }, h('span', {}, 'Prize:'), h('i', {}), h('span', { class: 'hand' }, '끝까지 읽었다 ★')));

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
  const comments = commentsSection(post);

  const root = h('div', { class: 'post-wrap' }, back, article, share, comments.el);

  // 종이학 스킨: 접힌 모양에서 펼쳐지며 등장
  if (skin.id === 'paper' && !prefersReducedMotion()) {
    article.classList.add('unfolding');
    requestAnimationFrame(() => requestAnimationFrame(() => article.classList.add('unfolded')));
    setTimeout(() => article.classList.add('open'), 1100);
  } else article.classList.add('open');

  return {
    el: root,
    destroy() {
      comments.destroy?.();
      document.body.classList.remove('dark-skin');
      bg.setTheme('light');
    },
  };
}

function notFound(bg, msg) {
  bg.setShape('rings');
  bg.setTheme('light');
  return {
    el: h('div', { class: 'notfound' },
      h('h1', {}, '404'),
      h('p', { class: 'hand' }, msg),
      h('a', { class: 'btn', href: '/', 'data-link': '' }, '타임라인으로')),
  };
}
