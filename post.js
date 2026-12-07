// 글 화면 — 스킨별 장식 + 본문 + 공유 링크 + 댓글
import { h, s, mdLite, formatDate, excerpt, setMeta, toast, copyText, prefersReducedMotion, postShareUrl } from './util.js';
import { getPost, getUserCached, deletePost, session, isAdmin, getSite } from './store.js';
import { skinOf, VISIBILITY } from './skins.js';
import { commentsSection } from './comments.js';

function miniDial() {
  const svg = s('svg', { viewBox: '0 0 120 120', class: 'mini-dial', 'aria-hidden': 'true' });
  svg.append(s('circle', { cx: 60, cy: 60, r: 57, fill: '#b4b7b0', stroke: '#6a6d67', 'stroke-width': 1.5 }));
  const wheel = s('g', { class: 'mini-wheel' });
  for (let i = 0; i < 10; i++) {
    const a = ((-40 + 55 + i * 30) * Math.PI) / 180;
    wheel.append(s('circle', { cx: 60 + Math.cos(a) * 41, cy: 60 - Math.sin(a) * 41, r: 8.5, fill: '#f7f4ea', stroke: '#15201e', 'stroke-width': 1 }));
  }
  svg.append(wheel, s('circle', { cx: 60, cy: 60, r: 25, fill: '#3fb3cc', stroke: '#fff', 'stroke-opacity': 0.6 }),
    s('path', { d: 'M60 60 m-2 0 a2 2 0 1 1 4 0 a6 6 0 1 1 -11 0 a11 11 0 1 1 20 0', fill: 'none', stroke: '#0e4a45', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
  return svg;
}

function decoFor(skinId, post) {
  switch (skinId) {
    case 'sticky':
      return h('i', { class: 'deco tape' });
    case 'dial':
      return h('div', { class: 'deco dial-deco' }, miniDial());
    case 'map':
      return h('div', { class: 'deco map-deco' }, h('span', { class: 'pin' }), h('span', { class: 'map-label' }, 'YOU ARE HERE'));
    case 'slot':
      return h('div', { class: 'deco slot-deco' }, h('span', { class: 'slot-swirl' }), h('span', { class: 'slot-title' }, 'You give me…'));
    case 'terminal':
      return h('div', { class: 'deco term-deco' }, `┌─ loog://p/${post.id} ${'─'.repeat(12)}┐`);
    default:
      return null;
  }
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
  bg.focus(skin.world, { side: true });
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
  const author = post.demo || !post.authorUid ? null : await getUserCached(post.authorUid).catch(() => null);
  const name = author?.displayName || post.authorName || 'anonymous';
  const canEdit = !post.demo && session.user && (post.authorUid === session.user.uid || isAdmin());

  const article = h('article', { class: `post skin-${skin.id}`, style: `--acc:${post.accent || '#1fd17f'}` });
  article.append(
    decoFor(skin.id, post),
    h('header', { class: 'post-head' },
      h('h1', {}, post.title),
      h('div', { class: 'meta' },
        author?.avatar ? h('img', { class: 'by-ava', src: author.avatar, alt: '', referrerpolicy: 'no-referrer' }) : null,
        post.demo || !post.authorUid ? h('span', {}, name) : h('a', { href: `/u/${post.authorUid}`, 'data-link': '' }, name),
        h('time', {}, formatDate(post.createdAt)),
        post.visibility && post.visibility !== 'public' ? h('span', { class: 'badge' }, vis?.name) : null,
        post.demo ? h('span', { class: 'badge' }, '샘플') : null),
      author?.bio ? h('p', { class: 'by-bio' }, author.bio) : null),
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
  bg.focus('away');
  bg.setTheme('light');
  return {
    el: h('div', { class: 'notfound' },
      h('h1', {}, '404'),
      h('p', { class: 'hand' }, msg),
      h('a', { class: 'btn', href: '/', 'data-link': '' }, '타임라인으로')),
  };
}
