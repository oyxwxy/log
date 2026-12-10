// 글 화면 — 스킨별 장식 + 본문 + 공유 링크 + 댓글
import { h, mdLite, formatDate, excerpt, setMeta, toast, copyText, postShareUrl } from './util.js';
import { getPost, deletePost, session, isAdmin, getSite } from './store.js';
import { skinOf, visOf } from './skins.js';
import { commentsSection } from './comments.js';
import { decoFor, prizeLine, openArticle, whoVar, bindVeil } from './postlook.js';
import { unlockText, rememberPw, knownPw } from './lock.js';
import { LOCK_ART } from './ascii-art.js';
import { unlockPanel } from './keypad3d.js';
import { attachExcerpt } from './excerpt-card.js';
import { fontRemote } from './remote.js';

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
    // 미리보기 방지: 링크를 공유했을 때 보이는 설명·사진에도 글 내용이 새지 않게 해요
    desc: post.hideText ? '미리보기가 가려진 글이에요.' : post.ogDesc || (post.locked ? '비밀번호가 걸린 글이에요.' : excerpt(post.body, 120)) || site.ogDesc,
    image: post.hideImages ? site.ogImage || '' : post.ogImage || site.ogImage || '',
    url,
  });

  const vis = visOf(post.visibility);
  const canEdit = !post.demo && session.user && (post.authorUid === session.user.uid || isAdmin());

  const bodyEl = h('div', { class: 'post-body md' });
  const article = h('article', { class: `post skin-${skin.id}`, style: `--acc:${post.accent || '#1fd17f'};${whoVar(post.anonymous ? '익명' : post.authorName)}` });
  article.append(
    ...decoFor(skin.id, post.demo ? null : async () => toast((await copyText(url)) ? '링크를 복사했어요' : '복사하지 못했어요'), { accent: post.accent }),
    h('header', { class: 'post-head' },
      h('h1', {}, post.title),
      h('div', { class: 'meta' },
        post.demo || !post.authorUid || post.anonymous
          ? h('span', {}, post.anonymous ? '익명' : post.authorName || 'anonymous')
          : h('a', { href: `/u/${post.authorUid}`, 'data-link': '' }, post.authorName || 'anonymous'),
        post.anonymous && session.user && post.authorUid === session.user.uid ? h('span', { class: 'badge' }, '내가 쓴 익명 글') : null,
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
    comments = commentsSection(post); // 댓글/반응이 닫혀 있어도 이미 달린 것은 읽을 수 있어요
    commentsBox.replaceChildren(comments.el);
  };

  // 본문 그리기 — 비밀번호 글이면 잠금 화면 → 풀면 본문
  const showBody = (text) => {
    bodyEl.innerHTML = mdLite(text, { veil: !!post.hideImages, speakers: post.speakers });
    mountComments();
  };
  let pinUi = null;
  if (post.locked && post.enc) {
    const lockUi = () => {
      pinUi?.destroy();
      pinUi = unlockPanel({
        async attempt(pw) {
          const plain = await unlockText(post.body, post.enc, pw); // 틀리면 throw → 키패드가 흔들려요
          rememberPw(post.id, pw);
          pinUi?.destroy(); pinUi = null;
          showBody(plain);
        },
      });
      bodyEl.replaceChildren(h('div', { class: 'lock-box' },
        h('pre', { class: 'lock-art', 'aria-hidden': 'true' }, LOCK_ART.join('\n')),
        h('p', { class: 'lock-t' }, '비밀번호가 걸린 글이에요'),
        h('p', { class: 'hint' }, '숫자 키패드를 눌러 주세요'),
        pinUi.el));
      setTimeout(() => pinUi?.focus(), 0);
    };
    const saved = knownPw(post.id);
    if (saved) {
      try { showBody(await unlockText(post.body, post.enc, saved)); } catch (e) { lockUi(); }
    } else lockUi();
  } else showBody(post.body);
  const fsr = fontRemote(article); // 글자 크기 리모콘
  bindVeil(bodyEl); // 사진 미리보기 방지: 가려진 사진은 눌러야 보여요
  // 글에서 문장을 드래그하면 뜨는 '발췌 이미지' 버튼 + 아래 버튼
  const xc = attachExcerpt({ bodyEl, post });
  // 수정/삭제 (링크 복사는 오른쪽 위 아스키아트를 눌러요)
  const share = h('div', { class: 'post-actions' },
    canEdit ? h('a', { class: 'btn ghost', href: `/edit/${post.id}`, 'data-link': '' }, '수정') : null,
    canEdit ? h('button', {
      class: 'btn ghost danger', type: 'button',
      async onClick() {
        if (!confirm('이 로그를 삭제할까요? 되돌릴 수 없어요.')) return;
        try { await deletePost(post.id); toast('삭제했어요'); navigate('/'); } catch (e) { toast('삭제하지 못했어요.'); }
      },
    }, '삭제') : null,
    h('button', { class: 'btn ghost', type: 'button', title: '글에서 문장을 드래그해도 돼요', onClick: () => xc.openFromButton() }, '발췌 이미지'));

  const back = h('a', { class: 'back', href: '/', 'data-link': '' }, '← 목록으로');

  const root = h('div', { class: 'post-wrap' }, back, article, share, commentsBox);

  // 종이학 스킨: 접힌 모양에서 펼쳐지며 등장
  openArticle(article, skin.id);

  return {
    el: root,
    destroy() {
      pinUi?.destroy();
      xc.destroy();
      fsr.destroy();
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
