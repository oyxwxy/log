// 로그인 / 추천인 코드로 가입
import { LOGO } from './ascii-art.js';
import { h, toast } from './util.js';
import { signIn, signUp, resetPassword, authMessage, session } from './store.js';

export default async function authView(ctx) {
  const { bg, navigate, query } = ctx;
  bg.focus('dial', { side: true }); // 다이얼을 옆으로 비켜 두어 로고·입력창이 가려지지 않게
  bg.setTheme('light');

  if (session.user && session.profile) {
    navigate('/me');
    return { el: h('div') };
  }

  const next = query.get('next') || '/';
  let tab = query.get('code') ? 'signup' : 'login';

  const msg = h('p', { class: 'form-msg', role: 'alert' });
  const root = h('section', { class: 'auth' }, h('pre', { class: 'logo-art', 'aria-hidden': 'true' }, LOGO.join('\n')));
  const card = h('div', { class: 'auth-card' });
  root.append(card);

  function draw() {
    msg.textContent = '';
    const tabs = h('div', { class: 'seg' },
      h('button', { type: 'button', class: tab === 'login' ? 'on' : '', onClick() { tab = 'login'; draw(); } }, '로그인'),
      h('button', { type: 'button', class: tab === 'signup' ? 'on' : '', onClick() { tab = 'signup'; draw(); } }, '추천인 코드로 가입'));

    const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, placeholder: 'email@example.com' });
    const pw = h('input', { type: 'password', name: 'password', autocomplete: tab === 'login' ? 'current-password' : 'new-password', required: true, minlength: 6, placeholder: '비밀번호 (6자 이상)' });
    const btn = h('button', { class: 'btn big', type: 'submit' }, tab === 'login' ? '로그인' : '가입하기');

    let extra = [];
    let name, code;
    if (tab === 'signup') {
      code = h('input', { name: 'code', required: true, maxlength: 12, placeholder: 'ABCD2345', class: 'code-in', autocapitalize: 'characters', value: (query.get('code') || '').toUpperCase() });
      name = h('input', { name: 'name', required: true, maxlength: 24, placeholder: '표시 이름(닉네임)', autocomplete: 'nickname' });
      extra = [h('label', { class: 'fld' }, h('span', {}, '추천인 코드'), code), h('label', { class: 'fld' }, h('span', {}, '이름'), name)];
    }

    const form = h('form', {
      class: 'auth-form',
      async onSubmit(e) {
        e.preventDefault();
        btn.disabled = true;
        msg.textContent = '';
        try {
          if (tab === 'login') await signIn(email.value.trim(), pw.value);
          else await signUp({ email: email.value.trim(), password: pw.value, name: name.value.trim(), code: code.value });
          toast(tab === 'login' ? '어서 와요' : '가입 완료! 내 추천인 코드는 내 페이지에서 볼 수 있어요.');
          navigate(tab === 'login' ? next : '/me');
        } catch (err) {
          console.error(err);
          msg.textContent = authMessage(err);
          btn.disabled = false;
        }
      },
    },
      ...extra,
      h('label', { class: 'fld' }, h('span', {}, '이메일'), email),
      h('label', { class: 'fld' }, h('span', {}, '비밀번호'), pw),
      msg,
      btn,
      tab === 'login'
        ? h('button', {
            class: 'link-btn', type: 'button',
            async onClick() {
              if (!email.value) return (msg.textContent = '이메일을 먼저 적어 주세요.');
              try { await resetPassword(email.value.trim()); toast('재설정 메일을 보냈어요'); } catch (e) { msg.textContent = authMessage(e); }
            },
          }, '비밀번호를 잊었어요')
        : h('p', { class: 'hint' }, '가입은 이미 가입한 사람의 추천인 코드가 있어야 해요. 코드가 없어도 글 읽기·댓글은 누구나 가능해요.'));

    card.replaceChildren(h('h1', { class: 'page-h' }, tab === 'login' ? '로그인' : '가입'), tabs, form);
  }
  draw();
  return { el: root };
}
