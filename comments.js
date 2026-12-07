// 댓글 + 반응 (비회원 가능, 실시간)
import { h, formatDate, toast, storage } from './util.js';
import { subscribeComments, addComment, deleteComment, session, isAdmin } from './store.js';

const REACTS = ['❤', '✦', '☺', '☹', '✿', '@'];
const NAME_KEY = 'loog.nick';
const LAST_KEY = 'loog.lastComment';

export function commentsSection(post) {
  const demo = !!post.demo;
  const sec = h('section', { class: 'comments', 'aria-label': 'comments' });
  const reactBar = h('div', { class: 'react-bar' });
  const list = h('ul', { class: 'comment-list' });
  const count = h('span', { class: 'mono' }, '');
  const defaultName = () => session.profile?.displayName || storage.get(NAME_KEY) || '';

  function throttle() {
    const last = +storage.get(LAST_KEY) || 0;
    if (Date.now() - last < 4000) { toast('잠시 후 재시도'); return false; }
    storage.set(LAST_KEY, String(Date.now()));
    return true;
  }

  const chipEls = new Map();
  REACTS.forEach((emo) => {
    const chip = h('button', {
      class: 'react-chip', type: 'button', 'aria-label': `reaction ${emo}`,
      async onClick() {
        if (demo) return toast('샘플 글');
        if (!throttle()) return;
        try {
          await addComment(post.id, { name: defaultName() || '익명', body: emo, kind: 'react' });
          chip.classList.add('pop'); setTimeout(() => chip.classList.remove('pop'), 400);
        } catch (e) { toast('실패'); }
      },
    }, h('span', { class: 'e' }, emo), h('span', { class: 'n mono' }, '0'));
    chipEls.set(emo, chip);
    reactBar.append(chip);
  });

  const nameIn = h('input', { name: 'name', maxlength: 24, placeholder: '이름', autocomplete: 'nickname', required: true });
  nameIn.value = defaultName();
  const bodyIn = h('textarea', { name: 'body', maxlength: 600, rows: 3, placeholder: '댓글', required: true, disabled: demo });
  const trap = h('input', { name: 'website', tabindex: -1, autocomplete: 'off', class: 'hp', 'aria-hidden': 'true' });
  const submit = h('button', { class: 'btn', type: 'submit', disabled: demo }, '등록');
  const form = h('form', {
    class: 'comment-form',
    async onSubmit(e) {
      e.preventDefault();
      if (trap.value) return;
      const name = nameIn.value.trim(), body = bodyIn.value.trim();
      if (!name || !body || !throttle()) return;
      submit.disabled = true;
      try {
        storage.set(NAME_KEY, name);
        await addComment(post.id, { name, body, kind: 'text' });
        bodyIn.value = '';
      } catch (err) { console.error(err); toast('실패'); }
      finally { submit.disabled = false; }
    },
  }, nameIn, bodyIn, trap, h('div', { class: 'row end' }, submit));

  sec.append(h('h2', { class: 'sec-h mono' }, '// COMMENTS ', count), reactBar, form, list);

  if (demo) {
    list.append(h('li', { class: 'empty mono' }, '-'));
    return { el: sec, destroy() {} };
  }

  const canDelete = (c) => isAdmin() || (session.user && (c.uid === session.user.uid || post.authorUid === session.user.uid));
  const unsub = subscribeComments(
    post.id,
    (items) => {
      const reacts = {}, texts = [];
      items.forEach((c) => (c.kind === 'react' ? (reacts[c.body] = (reacts[c.body] || 0) + 1) : texts.push(c)));
      chipEls.forEach((chip, emo) => {
        const n = reacts[emo] || 0;
        chip.querySelector('.n').textContent = String(n);
        chip.classList.toggle('has', n > 0);
      });
      count.textContent = texts.length ? `(${texts.length})` : '';
      list.replaceChildren(
        ...(texts.length
          ? texts.map((c) =>
              h('li', { class: 'comment' },
                h('div', { class: 'meta' },
                  h('b', {}, c.name), h('time', { class: 'mono' }, formatDate(c.createdAt)),
                  canDelete(c)
                    ? h('button', { class: 'link-btn', type: 'button', async onClick() { if (confirm('삭제?')) await deleteComment(post.id, c.id).catch(() => toast('실패')); } }, '삭제')
                    : null),
                h('p', {}, c.body)))
          : [h('li', { class: 'empty mono' }, '-')])
      );
    },
    (err) => { console.error(err); list.replaceChildren(h('li', { class: 'empty mono' }, '불러오기 실패')); }
  );
  return { el: sec, destroy: unsub };
}
