// 글 화면(post.js)과 에디터 미리보기(editor.js)가 같이 쓰는 '글 모양' 조각들
import { h, prefersReducedMotion } from './util.js';
import { ICON } from './ascii-art.js';

/** 스킨별 장식(마스킹 테이프 + ASCII 아이콘) */
export function decoFor(skinId, onCopy, opt = {}) {
  const art = (ICON[skinId] || ICON.sticky).join('\n');
  const hex = String(opt.accent || '#1fd17f').replace('#', '').toUpperCase();
  return [
    skinId === 'sticky' ? h('i', { class: 'deco tape' }) : null,
    // ── 5차 스킨 장식 (나머지 모양은 style.css 의 ::before/::after 로 그려요) ──
    skinId === 'pantone' ? h('span', { class: 'deco pt-chip' }, `LOOG® · ${hex}`) : null,
    skinId === 'idcard' ? [h('i', { class: 'deco id-lanyard' }), h('i', { class: 'deco id-clip' }), h('span', { class: 'deco id-title' }, 'MEMBER\nCARD')] : null,
    skinId === 'folder' ? [h('i', { class: 'deco fd-stain' }), h('i', { class: 'deco fd-clip' }), h('span', { class: 'deco fd-stamp' }, 'ARCHIVED')] : null,
    skinId === 'ticket' ? h('span', { class: 'deco tk-top' }, 'LOOG RECORDS · ARCHIVE') : null,
    // 6차 스킨
    skinId === 'sdcard' ? h('i', { class: 'deco sd-tab' }) : null,
    skinId === 'iphone' ? [h('span', { class: 'deco ip-status' }, h('b', {}, '9:41'), h('i', {}, '●●●  ▮')), h('span', { class: 'deco ip-nav' }, h('b', {}, '‹ 메모'), h('b', {}, '완료'))] : null,
    skinId === 'lined' ? [h('i', { class: 'deco ln-clip' }), h('i', { class: 'deco ln-bclip' })] : null,
    // 오른쪽 위 아스키아트를 누르면 링크가 복사돼요 (onCopy 가 있을 때)
    onCopy
      ? h('button', { type: 'button', class: 'deco post-ico copy', title: '링크 복사', 'aria-label': '링크 복사', onClick: onCopy }, art)
      : h('pre', { class: 'deco post-ico', 'aria-hidden': 'true' }, art),
  ].flat().filter(Boolean);
}

/** 메신저 스킨이 쓰는 ‘말하는 사람’ 이름 — style 속성에 --who 로 넣어요 */
export const whoVar = (name) => `--who:${JSON.stringify(String(name || '나').slice(0, 24))}`;

/** 지도 스킨의 맨 아래 한 줄 */
export const prizeLine = () =>
  h('p', { class: 'prize-line' }, h('span', {}, 'Prize:'), h('i', {}), h('span', { class: 'hand' }, '여기까지 읽어줘서 고마워 ★'));

/** 글이 나타나는 연출 — 종이학은 접힌 모양에서 펼쳐져요 */
export function openArticle(article, skinId) {
  article.classList.remove('unfolding', 'unfolded', 'open');
  if (skinId === 'paper' && !prefersReducedMotion()) {
    article.classList.add('unfolding');
    requestAnimationFrame(() => requestAnimationFrame(() => article.classList.add('unfolded')));
    setTimeout(() => article.classList.add('open'), 1100);
  } else article.classList.add('open');
}

/** 사진 미리보기 방지(img.veil): 눌러(또는 Enter) 보고, 다시 누르면 다시 가려요. */
export function bindVeil(el) {
  const toggle = (e) => {
    const im = e.target.closest?.('img.veil');
    if (!im || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    im.classList.toggle('open');
    im.setAttribute('aria-label', im.classList.contains('open') ? '사진 — 눌러서 다시 가리기' : '가려진 사진 — 눌러서 보기');
  };
  el.addEventListener('click', toggle);
  el.addEventListener('keydown', toggle);
}
