// 글 화면
import { h, mdLite, formatDate, excerpt, setMeta, toast, copyText, postShareUrl } from './util.js';
import { getPost, getUser, deletePost, session, isAdmin } from './store.js';
import { skinOf, VISIBILITY, accentFor } from './skins.js';
import { ICON } from './ascii-art.js';
import { commentsSection } from './comments.js';

export default async function postView(ctx) {
  const { bg, navigate } = ctx;
  const id = ctx.params[0];
  let post;
  try {
    post = await getPost(id);
  } catch (e) {
    console.error(e);
    return fail('권한 없음');
  }
  if (!post) return fail('없는 글');

  const skin = skinOf(post.skin);
  const accent = accentFor(post);
  bg.focus(skin.world, { side: true });
  setMeta({ title: post.title, desc: excerpt(post.body, 120), url: location.href });

  const author = (await getUser(post.authorUid)) || null;
  const name = author?.displayName || post.authorName || 'anonymous';
  const url = postShareUrl(post.id);
  const canEdit = !post.demo && session.user && (post.authorUid === session.user.uid || isAdmin());
  const vis = VISIBILITY.find((v) => v.id === post.visibility);

  const byline = h('div', { class: 'byline' },
    author?.avatar
      ? h('img', { class: 'avatar', src: author.avatar, alt: '', referrerpolicy: 'no-referrer' })
      : h('i', { class: 'avatar ph' }, [...name][0] || '·'),
    h('div', { class: 'by-txt' },
      h('b', {}, name),
      author?.bio ? h('span', { class: 'bio' }, author.bio) : null),
    h('time', { class: 'mono' }, formatDate(post.createdAt)),
    post.visibility && post.visibility !== 'public' ? h('span', { class: 'tag mono' }, vis?.name) : null,
    post.demo ? h('span', { class: 'tag mono' }, 'SAMPLE') : null);

  const article = h('article', { class: `post skin-${skin.id}`, style: { '--accent': accent } },
    h('pre', { class: 'ico', 'aria-hidden': 'true' }, ICON[skin.id].join('\n')),
    h('header', {}, h('h1', {}, post.title), byline),
    h('div', { class: 'md', html: mdLite(post.body) }));

  const actions = h('div', { class: 'actions' },
    h('button', { class: 'btn', type: 'button', async onClick() { toast((await copyText(url)) ? '복사됨' : '복사 실패'); } }, 'LINK'),
    navigator.share ? h('button', { class: 'btn', type: 'button', onClick() { navigator.share({ title: post.title, url }).catch(() => {}); } }, 'SHARE') : null,
    canEdit ? h('a', { class: 'btn', href: `/edit/${post.id}`, 'data-link': '' }, '수정') : null,
    canEdit
      ? h('button', {
          class: 'btn danger', type: 'button',
          async onClick() {
            if (!confirm('삭제?')) return;
            try { await deletePost(post.id); toast('삭제됨'); navigate('/'); } catch (e) { toast('삭제 실패'); }
          },
        }, '삭제')
      : null);

  const comments = commentsSection(post);
  const root = h('div', { class: 'post-wrap', style: { '--accent': accent } },
    h('a', { class: 'back mono', href: '/', 'data-link': '' }, '< HOME'),
    article, actions, comments.el);

  return { el: root, destroy() { comments.destroy?.(); } };
}

function fail(msg) {
  return {
    el: h('div', { class: 'panel narrow center' },
      h('p', { class: 'mono big' }, msg),
      h('a', { class: 'btn', href: '/', 'data-link': '' }, '홈')),
  };
}
