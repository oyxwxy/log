// 글쓰기 / 수정 — 3단계
//  1) 쓰기       : 제목 · 본문(+도구)만 보여요
//  2) 미리보기   : 글 화면 전체를 그대로 미리 보고, '모양 고르기' 팝업에서 스킨을 골라요
//  3) 공개 · 색  : 공개 범위 · 비밀번호 · 댓글 · 포인트 색을 정하고 올려요
import { h, mdLite, toast, imageToAscii, debounce, appPath, storage, formatDate, genId, makeDraggable } from './util.js';
import { getPost, createPost, updatePost, prepareImage, uploadBlob, session, isMember, isAdmin } from './store.js';
import { SKINS, VISIBILITY, skinOf, visOf } from './skins.js';
import { colorPicker } from './colorpicker.js';
import { ICON, LOCK_ART, LOCK_TAG } from './ascii-art.js';
import { decoFor, prizeLine, openArticle } from './postlook.js';
import { unlockText, rememberPw, knownPw, MIN_PW } from './lock.js';

const STEPS = ['쓰기', '모양', '공개 · 색'];

export default async function editor(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');

  if (!isMember()) {
    toast('로그인이 필요해요.');
    navigate('/login?next=' + encodeURIComponent(appPath()));
    return { el: h('div') };
  }

  const editId = ctx.params[0];
  let original = null;
  if (editId) {
    try { original = await getPost(editId); } catch (e) { /* 권한 없음 */ }
    if (!original || original.demo || (original.authorUid !== session.user.uid && !isAdmin())) {
      toast('수정할 수 없는 글이에요.');
      navigate('/');
      return { el: h('div') };
    }
  }

  const root = h('section', { class: 'editor' });
  let cleanup = () => {};

  // ── 비밀번호가 걸린 글을 고칠 때: 먼저 풀어야 본문을 볼 수 있어요 ──
  function gate(msg) {
    const pw = h('input', { type: 'password', class: 'pw-in', placeholder: '비밀번호', autocomplete: 'off', 'aria-label': '비밀번호', required: true });
    const err = h('small', { class: 'pw-err' }, msg || '');
    const btn = h('button', { class: 'btn', type: 'submit' }, '열기');
    root.replaceChildren(
      h('h1', { class: 'page-h' }, '로그 수정'),
      h('form', {
        class: 'panel-card lock-box',
        async onSubmit(e) {
          e.preventDefault();
          if (!pw.value) return;
          btn.disabled = true;
          try {
            const plain = await unlockText(original.body, original.enc, pw.value);
            rememberPw(editId, pw.value);
            start(plain, pw.value);
          } catch (x) {
            err.textContent = x?.code === 'app/bad-password' ? '비밀번호가 맞지 않아요.' : (x?.message || '열지 못했어요.');
            pw.select(); btn.disabled = false;
          }
        },
      },
        h('pre', { class: 'lock-art', 'aria-hidden': 'true' }, LOCK_ART.join('\n')),
        h('p', { class: 'lock-t' }, '비밀번호가 걸린 글이에요'),
                h('div', { class: 'row-c' }, pw, btn), err,
        h('div', { class: 'row-c' }, h('a', { class: 'btn ghost', href: `/p/${editId}`, 'data-link': '' }, '취소'))));
    setTimeout(() => pw.focus({ preventScroll: true }), 0);
  }

  if (original?.locked && original.enc) {
    const pw = knownPw(editId);
    if (pw) { try { start(await unlockText(original.body, original.enc, pw), pw); } catch (e) { gate(); } } else gate();
  } else start(original?.body || '', '');

  return { el: root, destroy() { cleanup(); } };

  // ───────────────────────── 본체 ─────────────────────────
  function start(initialBody, initialPw) {
    const state = {
      step: 1,
      skin: original?.skin || storage.get('loog.skin') || 'sticky',
      visibility: original?.visibility || 'public',
      accent: original?.accent || session.profile?.accent || storage.get('loog.accent') || '#1fd17f',
      lock: !!original?.locked,
      password: initialPw, // 수정 중인 글의 기존 비밀번호(비워 두면 그대로 유지)
      comments: !original?.noComments,
      reactions: !(original?.noReactions ?? original?.noComments), // noReactions 가 없던 예전 글은 댓글 설정을 따라가요
      anonymous: !!original?.anonymous,
    };
    if (!SKINS.some((s) => s.id === state.skin)) state.skin = 'sticky';
    if (!VISIBILITY.some((v) => v.id === state.visibility)) state.visibility = 'public';

    // ───── 1단계: 쓰기 ─────
    const titleIn = h('input', { class: 'title-in', maxlength: 120, placeholder: '제목', value: original?.title || '', required: true });
    const bodyIn = h('textarea', { class: 'body-in', rows: 14, maxlength: 60000, placeholder: '로그를 적어 주세요…' });
    bodyIn.value = initialBody;

    const insert = (text) => {
      const a = bodyIn.selectionStart ?? bodyIn.value.length;
      const b = bodyIn.selectionEnd ?? a;
      bodyIn.value = bodyIn.value.slice(0, a) + text + bodyIn.value.slice(b);
      bodyIn.focus();
      bodyIn.selectionStart = bodyIn.selectionEnd = a + text.length;
    };
    const wrapSel = (l, r = l) => {
      const mid = bodyIn.value.slice(bodyIn.selectionStart, bodyIn.selectionEnd) || '텍스트';
      insert(l + mid + r);
    };

    // 사진: 편집이 끝나면 바로 글에 자리를 넣고, 업로드는 뒤에서 진행해요 (기다리는 동안 계속 쓸 수 있어요)
    const pending = new Map(); // id → 진행률(0~1)
    const upStat = h('div', { class: 'up-stat', hidden: true, role: 'status' });
    const drawUp = () => {
      upStat.hidden = !pending.size;
      if (!pending.size) return;
      const avg = [...pending.values()].reduce((a, v) => a + v, 0) / pending.size;
      upStat.textContent = `사진 올리는 중 ${Math.round(avg * 100)}%${pending.size > 1 ? ` (${pending.size}장)` : ''}`;
    };
    const setBody = (from, to) => { bodyIn.value = bodyIn.value.replace(from, to); bodyIn.dispatchEvent(new Event('input', { bubbles: true })); };
    const fileImg = h('input', { type: 'file', accept: 'image/*', hidden: true });
    fileImg.addEventListener('change', async () => {
      const f = fileImg.files[0]; fileImg.value = '';
      if (!f) return;
      let blob;
      try { blob = await prepareImage(f, { title: '글에 넣을 사진 편집' }); } catch (e) { console.error(e); return toast(e.message || '사진을 열지 못했어요.', 4000); }
      if (!blob) return;
      const id = genId(5);
      const ph = `![사진](https://uploading.invalid/${id})`;
      insert(`\n${ph}\n`);
      pending.set(id, 0); drawUp();
      uploadBlob(blob, { onProgress(p) { pending.set(id, p); drawUp(); } })
        .then((url) => setBody(ph, `![사진](${url})`))
        .catch((err) => { console.error(err); setBody(`\n${ph}\n`, ''); toast('사진 업로드 실패: ' + (err.message || ''), 4200); })
        .finally(() => { pending.delete(id); drawUp(); });
    });

    // ASCII 변환 — 너비는 슬라이더 대신 − / + 버튼
    let asciiFile = null, cols = 80, invert = false;
    const asciiOut = h('pre', { class: 'ascii-art ascii-preview' }, '');
    const colsLabel = h('span', { class: 'stepper-v' }, `${cols}열`);
    const fileAscii = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const renderAscii = debounce(async () => {
      colsLabel.textContent = `${cols}열`;
      if (!asciiFile) return;
      try { asciiOut.textContent = await imageToAscii(asciiFile, cols, { invert }); } catch (e) { asciiOut.textContent = '이미지를 변환하지 못했어요.'; }
    }, 100);
    const step = (d) => { cols = Math.max(30, Math.min(140, cols + d)); renderAscii(); };
    const invBtn = h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': 'false', onClick() { invert = !invert; invBtn.classList.toggle('on', invert); invBtn.setAttribute('aria-pressed', String(invert)); renderAscii(); } }, '밝기 반전');
    fileAscii.addEventListener('change', () => { asciiFile = fileAscii.files[0] || null; fileAscii.value = ''; renderAscii(); });
    const asciiPanel = h('div', { class: 'ascii-panel', hidden: true },
      h('div', { class: 'row-l' },
        h('button', { class: 'btn ghost', type: 'button', onClick() { fileAscii.click(); } }, '이미지 고르기'),
        h('span', { class: 'stepper' },
          h('button', { type: 'button', 'aria-label': '좁게', onClick() { step(-10); } }, '−'), colsLabel,
          h('button', { type: 'button', 'aria-label': '넓게', onClick() { step(10); } }, '+')),
        invBtn,
        h('button', { class: 'btn', type: 'button', onClick() {
          const t = asciiOut.textContent;
          if (!asciiFile || !t) return toast('먼저 이미지를 골라 주세요.');
          insert('\n```ascii\n' + t + '\n```\n');
          asciiPanel.hidden = true;
        } }, '본문에 넣기')),
      asciiOut, fileAscii);

    const tool = (label, title, fn) => h('button', { class: 'tool', type: 'button', title, 'aria-label': title, onClick: fn }, label);
    const toolbar = h('div', { class: 'toolbar' },
      tool('B', '굵게', () => wrapSel('**')), tool('i', '기울임', () => wrapSel('*')),
      tool('H', '제목', () => insert('\n# ')), tool('“”', '인용', () => insert('\n> ')),
      tool('•', '목록', () => insert('\n- ')), tool('↗', '링크', () => insert('[텍스트](https://)')),
      h('span', { class: 'tool-sep' }),
      tool('사진', '사진', () => fileImg.click()),
      tool('ASCII', '사진 → ASCII', () => (asciiPanel.hidden = !asciiPanel.hidden)),
      fileImg);

    const nextFrom1 = h('button', { class: 'btn big', type: 'button', onClick() { go(2); } }, '다음 →');
    const step1 = h('div', { class: 'step' },
      h('section', { class: 'panel-card' }, titleIn, toolbar, upStat, asciiPanel, bodyIn),
      h('div', { class: 'wiz-nav' },
        h('a', { class: 'btn ghost', href: original ? `/p/${editId}` : '/', 'data-link': '' }, '취소'),
        h('span', { class: 'grow' }), nextFrom1));

    // ───── 2단계: 미리보기(전체 페이지) + 모양 팝업 ─────
    const prevWrap = h('div', { class: 'post-wrap prev-wrap' });
    const skinBtn = h('button', { class: 'btn', type: 'button', onClick() { openSkinPicker(); } });
    const step2 = h('div', { class: 'step step-preview' },
      h('div', { class: 'prev-bar' },
        h('span', { class: 'prev-tag' }, '미리보기'),
        h('span', { class: 'grow' }), skinBtn),
      prevWrap,
      h('div', { class: 'wiz-nav' },
        h('button', { class: 'btn ghost', type: 'button', onClick() { go(1); } }, '← 글 고치기'),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn big', type: 'button', onClick() { go(3); } }, '다음 →')));

    function drawPreview(animate = false) {
      const skin = skinOf(state.skin);
      bg.setShape(skin.shape);
      bg.setTheme(skin.dark ? 'dark' : 'light');
      document.body.classList.toggle('dark-skin', !!skin.dark);
      skinBtn.textContent = `${skin.glyph} 모양 고르기 · ${skin.name}`;
      const article = h('article', { class: `post skin-${skin.id}`, style: `--acc:${state.accent}` },
        ...decoFor(skin.id),
        h('header', { class: 'post-head' },
          h('h1', {}, titleIn.value.trim() || '(제목 없음)'),
          h('div', { class: 'meta' }, h('span', {}, state.anonymous ? '익명' : (session.profile?.displayName || '나')), state.anonymous ? h('span', { class: 'badge' }, '익명') : null, h('time', {}, formatDate(new Date())))),
        h('div', { class: 'post-body md', html: mdLite(bodyIn.value) }));
      if (skin.id === 'map') article.append(prizeLine());
      prevWrap.replaceChildren(article);
      if (animate) openArticle(article, skin.id); else article.classList.add('open');
    }

    // 모양 고르기 팝업
    let pop = null;
    const onPopKey = (e) => { if (e.key === 'Escape') closeSkinPicker(); };
    function openSkinPicker() {
      closeSkinPicker();
      const grid = h('div', { class: 'skin-grid', role: 'radiogroup', 'aria-label': '글 모양' });
      const draw = () => grid.replaceChildren(...SKINS.map((k) =>
        h('button', { type: 'button', class: 'skin-card' + (state.skin === k.id ? ' on' : ''), role: 'radio', 'aria-checked': String(state.skin === k.id),
          onClick() { state.skin = k.id; storage.set('loog.skin', k.id); draw(); drawPreview(true); } },
          h('pre', { class: 'skin-ico', 'aria-hidden': 'true' }, ICON[k.id].join('\n')),
          h('b', {}, `${k.glyph} ${k.name}`))));
      draw();
      // 뒤의 미리보기를 가리지 않게 떠 있는 창 — 제목줄을 잡고 끌어서 옮길 수 있어요
      const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, '모양 고르기'),
        h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: closeSkinPicker }, '✕'));
      const card = h('div', { class: 'modal-card', role: 'dialog', 'aria-label': '모양 고르기' }, head, grid);
      pop = h('div', { class: 'modal sheet floating' }, card);
      makeDraggable(card, head);
      document.body.append(pop);
      document.addEventListener('keydown', onPopKey);
    }
    function closeSkinPicker() {
      pop?.remove(); pop = null;
      document.removeEventListener('keydown', onPopKey);
    }

    // ───── 3단계: 공개 범위 · 비밀번호 · 댓글 · 포인트 색 ─────
    const visSeg = h('div', { class: 'seg wrap', role: 'radiogroup', 'aria-label': '공개 범위' });
    const visNote = h('small', { class: 'hint vis-note' });
    const drawVis = () => {
      visSeg.replaceChildren(...VISIBILITY.map((v) =>
        h('button', { type: 'button', class: state.visibility === v.id ? 'on' : '', role: 'radio', 'aria-checked': String(state.visibility === v.id),
          onClick() { state.visibility = v.id; drawVis(); drawCard(); } }, v.name)));
      visNote.hidden = true;
    };

    // 스위치 한 줄
    const toggleRow = (title, get, set) => {
      const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': title });
      const paint = () => { sw.classList.toggle('on', get()); sw.setAttribute('aria-checked', String(get())); };
      sw.addEventListener('click', () => { set(!get()); paint(); });
      paint();
      return { el: h('div', { class: 'sw-row' }, h('div', {}, h('b', {}, title)), sw), paint };
    };

    const pwIn = h('input', { type: 'password', class: 'pw-in', autocomplete: 'new-password', maxlength: 64, 'aria-label': '글 비밀번호' });
    const pwShow = h('button', { type: 'button', class: 'chip-btn', onClick() { const show = pwIn.type === 'password'; pwIn.type = show ? 'text' : 'password'; pwShow.textContent = show ? '숨기기' : '보기'; } }, '보기');
    const pwBox = h('div', { class: 'pw-box' },
      h('div', { class: 'row-l' }, pwIn, pwShow),
      h('small', { class: 'hint' }, `${MIN_PW}자 이상 · 잊으면 본문을 복구할 수 없어요`));
    const drawPw = () => {
      pwBox.hidden = !state.lock;
      pwIn.placeholder = original?.locked && state.password ? '비워 두면 지금 비밀번호 그대로' : '비밀번호';
    };
    const lockRow = toggleRow(`${LOCK_TAG} 비밀번호 걸기`, () => state.lock, (v) => { state.lock = v; drawPw(); drawCard(); if (v) setTimeout(() => pwIn.focus({ preventScroll: true }), 0); });
    const anonRow = toggleRow('[?] 익명으로 쓰기', () => state.anonymous, (v) => { state.anonymous = v; drawCard(); });
    const cmtRow = toggleRow('댓글 받기', () => state.comments, (v) => { state.comments = v; });
    const reactRow = toggleRow('반응 받기', () => state.reactions, (v) => { state.reactions = v; });

    const cp = colorPicker({ value: state.accent, onChange(c) { state.accent = c; storage.set('loog.accent', c); drawCard(); } });

    // 목록 카드 미리보기(색·모양·잠금이 같이 보여요)
    const cardName = h('b', {}, session.profile?.displayName || '나');
    const cardTitle = h('h3', {});
    const cardBody = h('div', { class: 'md body' });
    const cardIco = h('pre', { class: 'card-ico', 'aria-hidden': 'true' });
    const card = h('article', { class: 'card preview-card' }, cardIco,
      h('div', { class: 'card-main' }, h('div', { class: 'who' }, cardName, h('span', { class: 'when' }, '목록 카드 미리보기')), cardTitle, cardBody));
    function drawCard() {
      cardName.textContent = state.anonymous ? '익명' : (session.profile?.displayName || '나');
      card.className = `card preview-card skin-${state.skin}`;
      card.style.setProperty('--acc', state.accent);
      cardIco.textContent = ICON[state.skin].join('\n');
      cardTitle.textContent = titleIn.value.trim();
      cardBody.className = 'md body' + (bodyIn.value.length > 700 ? ' clip' : '');
      cardBody.innerHTML = state.lock ? `<p class="hint">${LOCK_TAG} 비밀번호가 걸린 글이에요</p>` : mdLite(bodyIn.value);
    }

    const saveBtn = h('button', { class: 'btn big', type: 'button', onClick: save }, original ? '저장' : '올리기');
    const step3 = h('div', { class: 'step' },
      h('section', { class: 'panel-card' },
        h('h2', {}, '공개 범위'), visSeg, visNote,
        h('div', { class: 'toggles' }, anonRow.el, lockRow.el, pwBox, cmtRow.el, reactRow.el)),
      h('section', { class: 'panel-card' },
        h('h2', {}, '포인트 색'), cp.el,
        h('div', { class: 'card-prev' }, card)),
      h('div', { class: 'wiz-nav' },
        h('button', { class: 'btn ghost', type: 'button', onClick() { go(2); } }, '← 모양으로'),
        h('span', { class: 'grow' }), saveBtn));

    // ───── 저장 ─────
    async function save() {
      if (!titleIn.value.trim()) { go(1); titleIn.focus(); return toast('제목을 적어 주세요.'); }
      if (pending.size) return toast('사진을 올리는 중이에요. 끝나면 다시 눌러 주세요.');
      let password = '';
      if (state.lock) {
        password = pwIn.value || state.password;
        if (!password) return toast('비밀번호를 적어 주세요.');
        if ([...password].length < MIN_PW) return toast(`비밀번호는 ${MIN_PW}자 이상이어야 해요.`);
      }
      const data = {
        title: titleIn.value, body: bodyIn.value, skin: state.skin, visibility: state.visibility, accent: state.accent,
        noComments: !state.comments, noReactions: !state.reactions, anonymous: state.anonymous, password,
        ogTitle: original?.ogTitle || '', ogDesc: original?.ogDesc || '', ogImage: original?.ogImage || '',
      };
      saveBtn.disabled = true;
      try {
        let id = editId;
        if (original) { await updatePost(editId, original, data); toast('저장했어요'); }
        else { id = await createPost(data); toast('올렸어요'); }
        if (password) rememberPw(id, password);
        navigate(`/p/${id}`);
      } catch (err) {
        console.error(err);
        toast('저장하지 못했어요: ' + (err.code === 'permission-denied' ? '권한/규칙을 확인해 주세요 (firestore.rules 를 다시 게시해야 해요)' : err.message), 4600);
        saveBtn.disabled = false;
      }
    }

    // ───── 단계 이동 ─────
    const stepEls = { 1: step1, 2: step2, 3: step3 };
    const stage = h('div', { class: 'stage' });
    const pills = h('ol', { class: 'wiz-steps' });
    const drawPills = () => pills.replaceChildren(...STEPS.map((name, i) =>
      h('li', { class: state.step === i + 1 ? 'on' : state.step > i + 1 ? 'done' : '' },
        h('button', { type: 'button', onClick() { go(i + 1); }, 'aria-current': state.step === i + 1 ? 'step' : null }, h('i', {}, String(i + 1)), name))));
    function go(n) {
      if (n > 1 && !titleIn.value.trim()) { titleIn.focus(); return toast('제목을 먼저 적어 주세요.'); }
      closeSkinPicker();
      state.step = n;
      drawPills();
      stage.replaceChildren(stepEls[n]);
      root.classList.toggle('wide', n === 2);
      if (n === 2) drawPreview(true);
      else {
        bg.setShape('rings'); bg.setTheme('light');
        document.body.classList.remove('dark-skin');
      }
      if (n === 3) { drawVis(); drawPw(); lockRow.paint(); anonRow.paint(); cmtRow.paint(); reactRow.paint(); drawCard(); }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    root.replaceChildren(
      h('h1', { class: 'page-h' }, original ? '로그 수정' : '새 로그'),
      pills, stage);
    drawPills();
    stage.replaceChildren(step1);
    setTimeout(() => (original ? bodyIn : titleIn).focus({ preventScroll: true }), 0);

    cleanup = () => {
      closeSkinPicker();
      document.body.classList.remove('dark-skin');
      bg.setTheme('light');
    };
  }
}
