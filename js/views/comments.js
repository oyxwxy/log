// 댓글 + 이모지 반응 (비회원도 가능, 실시간)
import { h, formatDate, toast } from '../util.js';
import { subscribeComments, addComment, deleteComment, session, isAdmin } from '../store.js';

const REACTS = ['❤️', '✨', '🙂', '😢', '🔥', '🌀'];
const NAME_KEY = 'loog.nick';
const LAST_KEY = 'loog.lastComment';

export function commentsSection(post) {
  const demo = !!post.demo;
  const sec = h('section', { class: 'comments', 'aria-label': '반응' });
  const reactBar = h('div', { class: 'react-bar' });
  const list = h('ul', { class: 'comment-list' });
  const count = h('span', { class: 'count' }, '');

  const defaultName = () =>
    session.profile?.displayName || localStorage.getItem(NAME_KEY) || '';

  // 반응 칩
  const chipEls = new Map();
  REACTS.forEach((emo) => {
    const chip = h('button', {
      class: 'react-chip', type: 'button', 'aria-label': `${emo} 반응 남기기`,
      async onClick() {
        if (demo) return toast('샘플 글에는 남길 수 없어요.');
        if (!throttle()) return;
        try {
          await addComment(post.id, { name: defaultName() || '익명', body: emo, kind: 'react' });
          chip.classList.add('pop');
          setTimeout(() => chip.classList.remove('pop'), 500);
        } catch (e) {
          toast('반응을 남기지 못했어요.');
        }
      },
    }, h('span', { class: 'e' }, emo), h('span', { class: 'n' }, '0'));
    chipEls.set(emo, chip);
    reactBar.append(chip);
  });

  function throttle() {
    const last = +localStorage.getItem(LAST_KEY) || 0;
    if (Date.now() - last < 4000) {
      toast('잠깐만요, 너무 빨라요.');
      return false;
    }
    localStorage.setItem(LAST_KEY, String(Date.now()));
    return true;
  }

  // 입력 폼
  const nameIn = h('input', { name: 'name', maxlength: 24, placeholder: '이름(닉네임)', autocomplete: 'nickname', required: true });
  nameIn.value = defaultName();
  const bodyIn = h('textarea', { name: 'body', maxlength: 600, rows: 3, placeholder: demo ? '샘플 글에는 댓글을 남길 수 없어요' : '한 줄 남기기…', required: true, disabled: demo });
  const trap = h('input', { name: 'website', tabindex: -1, autocomplete: 'off', class: 'hp', 'aria-hidden': 'true' });
  const submit = h('button', { class: 'btn', type: 'submit', disabled: demo }, '남기기');
  const form = h('form', {
    class: 'comment-form',
    async onSubmit(e) {
      e.preventDefault();
      if (trap.value) return; // 봇
      const name = nameIn.value.trim();
      const body = bodyIn.value.trim();
      if (!name || !body) return;
      if (!throttle()) return;
      submit.disabled = true;
      try {
        localStorage.setItem(NAME_KEY, name);
        await addComment(post.id, { name, body, kind: 'text' });
        bodyIn.value = '';
      } catch (err) {
        console.error(err);
        toast('댓글을 남기지 못했어요.');
      } finally {
        submit.disabled = false;
      }
    },
  }, nameIn, bodyIn, trap, h('div', { class: 'row' }, h('small', {}, '회원가입 없이 남길 수 있어요'), submit));

  sec.append(h('h2', { class: 'comments-h' }, '반응 ', count), reactBar, form, list);

  if (demo) {
    list.append(h('li', { class: 'empty' }, '샘플 글입니다. 직접 쓴 글에서는 여기에 실시간으로 댓글이 쌓여요.'));
    return { el: sec, destroy() {} };
  }

  const canDelete = (c) =>
    isAdmin() ||
    (session.user && (c.uid === session.user.uid || post.authorUid === session.user.uid));

  const unsub = subscribeComments(
    post.id,
    (items) => {
      const reacts = {};
      const texts = [];
      items.forEach((c) => (c.kind === 'react' ? (reacts[c.body] = (reacts[c.body] || 0) + 1) : texts.push(c)));
      chipEls.forEach((chip, emo) => {
        const n = reacts[emo] || 0;
        chip.querySelector('.n').textContent = String(n);
        chip.classList.toggle('has', n > 0);
      });
      count.textContent = texts.length ? `· ${texts.length}` : '';
      list.replaceChildren(
        ...(texts.length
          ? texts.map((c) =>
              h('li', { class: 'comment' },
                h('div', { class: 'meta' },
                  h('b', {}, c.name), h('time', {}, formatDate(c.createdAt)),
                  canDelete(c)
                    ? h('button', {
                        class: 'link-btn', type: 'button', 'aria-label': '댓글 삭제',
                        async onClick() { if (confirm('이 댓글을 삭제할까요?')) await deleteComment(post.id, c.id).catch(() => toast('삭제 실패')); },
                      }, '삭제')
                    : null),
                h('p', {}, c.body)))
          : [h('li', { class: 'empty' }, '아직 댓글이 없어요. 첫 마디를 남겨 보세요.')])
      );
    },
    (err) => {
      console.error(err);
      list.replaceChildren(h('li', { class: 'empty' }, '댓글을 불러오지 못했어요.'));
    }
  );
  return { el: sec, destroy: unsub };
}
