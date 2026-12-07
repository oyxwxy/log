// 로그인 / 추천인 코드 가입
import { h, toast } from './util.js';
import { signIn, signUp, resetPassword, authMessage, session } from './store.js';
import { LOGO } from './ascii-art.js';

export default async function authView(ctx) {
  const { navigate, query } = ctx;
  if (session.user && session.profile) { navigate('/me'); return { el: h('div') }; }

  const next = query.get('next') || '/';
  let tab = query.get('code') ? 'signup' : 'login';
  const msg = h('p', { class: 'form-msg mono', role: 'alert' });
  const card = h('div', { class: 'panel narrow' });
  const root = h('section', { class: 'auth' }, h('pre', { class: 'logo-art', 'aria-hidden': 'true' }, LOGO.join('\n')), card);

  function draw() {
    msg.textContent = '';
    const tabs = h('div', { class: 'seg mono' },
      h('button', { type: 'button', class: tab === 'login' ? 'on' : '', onClick() { tab = 'login'; draw(); } }, 'LOGIN'),
      h('button', { type: 'button', class: tab === 'signup' ? 'on' : '', onClick() { tab = 'signup'; draw(); } }, 'SIGN UP'));

    const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, placeholder: 'email' });
    const pw = h('input', { type: 'password', name: 'password', autocomplete: tab === 'login' ? 'current-password' : 'new-password', required: true, minlength: 6, placeholder: 'password' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, tab === 'login' ? '로그인' : '가입');
    let extra = [], name, code;
    if (tab === 'signup') {
      code = h('input', { name: 'code', required: true, maxlength: 12, placeholder: 'CODE', class: 'code-in', autocapitalize: 'characters', value: (query.get('code') || '').toUpperCase() });
      name = h('input', { name: 'name', required: true, maxlength: 24, placeholder: 'name', autocomplete: 'nickname' });
      extra = [h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'INVITE CODE'), code), h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'NAME'), name)];
    }
    const form = h('form', {
      class: 'auth-form',
      async onSubmit(e) {
        e.preventDefault();
        btn.disabled = true; msg.textContent = '';
        try {
          if (tab === 'login') await signIn(email.value.trim(), pw.value);
          else await signUp({ email: email.value.trim(), password: pw.value, name: name.value.trim(), code: code.value });
          toast(tab === 'login' ? '로그인됨' : '가입됨');
          navigate(tab === 'login' ? next : '/me');
        } catch (err) { console.error(err); msg.textContent = authMessage(err); btn.disabled = false; }
      },
    },
      ...extra,
      h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'EMAIL'), email),
      h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'PASSWORD'), pw),
      msg, btn,
      tab === 'login'
        ? h('button', {
            class: 'link-btn', type: 'button',
            async onClick() {
              if (!email.value) return (msg.textContent = '이메일 입력');
              try { await resetPassword(email.value.trim()); toast('메일 전송됨'); } catch (e) { msg.textContent = authMessage(e); }
            },
          }, '비밀번호 재설정')
        : null);
    card.replaceChildren(tabs, form);
  }
  draw();
  return { el: root };
}
