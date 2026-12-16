// 글쓰기 / 수정 — 3단계
//  1) 쓰기       : 제목 · 본문(+도구)만 보여요
//  2) 미리보기   : 글 화면 전체를 그대로 미리 보고, '모양 고르기' 팝업에서 스킨을 골라요
//  3) 공개 · 색  : 공개 범위 · 비밀번호 · 댓글 · 포인트 색을 정하고 올려요
import { cropImage } from './crop.js';
import { h, mdLite, toast, imageToAscii, debounce, appPath, storage, formatDate, genId, makeDraggable, excerpt, postShareUrl, SPEAKER_COLORS, accentStyle, isHex6, normSpeakers, normChat, packChat, hiddenKey, defaultSayName, renameLine, nameSayLine, hideSpeaker, readTalkDefaults, saveTalkDefaults, clearTalkDefaults, readSpkPresets, writeSpkPresets, makeSpkPreset, applySpkPreset, readLine, writeLine } from './util.js';
import { getPost, createPost, updatePost, prepareImage, uploadBlob, listMyPosts, session, isMember, isAdmin } from './store.js';
import { SKINS, VISIBILITY, skinOf, visOf } from './skins.js';
import { colorPicker } from './colorpicker.js';
import { ICON, LOCK_ART, LOCK_TAG } from './ascii-art.js';
import { decoFor, prizeLine, openArticle, whoVar, bindVeil } from './postlook.js';
import { unlockText, rememberPw, knownPw, MIN_PW, MAX_PW } from './lock.js';
import { pinPad, unlockPanel } from './keypad3d.js';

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
  function gate() {
    let ui = null;
    ui = unlockPanel({
      async attempt(pw) {
        const plain = await unlockText(original.body, original.enc, pw); // 틀리면 throw → 키패드가 흔들려요
        rememberPw(editId, pw);
        ui?.destroy(); ui = null;
        start(plain, pw);
      },
    });
    cleanup = () => ui?.destroy();
    root.replaceChildren(
      h('h1', { class: 'page-h' }, '로그 수정'),
      h('div', { class: 'panel-card lock-box' },
        h('pre', { class: 'lock-art', 'aria-hidden': 'true' }, LOCK_ART.join('\n')),
        h('p', { class: 'lock-t' }, '비밀번호가 걸린 글이에요'),
        h('p', { class: 'hint' }, '숫자 키패드를 눌러 주세요'),
        ui.el,
        h('div', { class: 'row-c' }, h('a', { class: 'btn ghost', href: `/p/${editId}`, 'data-link': '' }, '취소'))));
    setTimeout(() => ui?.focus(), 0);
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
      accent: original ? (isHex6(original.accent) ? original.accent : '') : '', // ''(없음) = 스킨 고유 색
      lock: !!original?.locked,
      password: initialPw, // 수정 중인 글의 기존 비밀번호(비워 두면 그대로 유지)
      comments: !original?.noComments,
      reactions: !(original?.noReactions ?? original?.noComments), // noReactions 가 없던 예전 글은 댓글 설정을 따라가요
      anonymous: !!original?.anonymous,
      hideText: !!original?.hideText,
      hideImages: !!original?.hideImages,
      speakers: normSpeakers(original ? original.speakers : readTalkDefaults()?.speakers), // [{ name, color, side, solid, img }]
      chat: normChat(original ? original.chatOpts : readTalkDefaults()?.chat), // { avatar, say, unquote }
    };
    if (!SKINS.some((s) => s.id === state.skin)) state.skin = 'sticky';
    if (!VISIBILITY.some((v) => v.id === state.visibility)) state.visibility = 'public';

    // ───── 1단계: 쓰기 ─────
    const titleIn = h('input', { class: 'title-in', maxlength: 120, placeholder: '제목', value: original?.title || '', required: true });
    const bodyIn = h('textarea', { class: 'body-in', rows: 14, maxlength: 60000, placeholder: '로그를 적어 주세요…' });

    // ── 코드 블록: 긴 코드는 본문 칸에 풀어 쓰지 않고, 따로 접어 두는 칸에 써요 ──
    // 본문에는 ⟦code:abc12⟧ 한 줄만 남고, 저장·미리보기 때 ```html / ```ascii / ``` 블록으로 바뀌어요.
    const TOKEN = /⟦code:([a-z0-9]{3,8})⟧/g;
    const blocks = new Map(); // id → { lang, text, h, open, card, ta, orphan }
    const cbList = h('div', { class: 'cb-list' });
    const LANGS = [['html', 'HTML'], ['ascii', 'ASCII'], ['code', '코드']];
    const fence = (b) => '```' + (b.lang === 'code' ? '' : b.lang) + (b.lang === 'html' && b.h !== 280 ? ' ' + b.h : '') + '\n' + b.text.replace(/```/g, '`\u200b``') + '\n```';
    const serialize = () => bodyIn.value.replace(TOKEN, (_, id) => (blocks.has(id) ? fence(blocks.get(id)) : ''));
    const newId = () => { let id; do id = Math.random().toString(36).slice(2, 7); while (id.length < 3 || blocks.has(id)); return id; };

    function buildCard(id) {
      const b = blocks.get(id);
      const ta = h('textarea', { class: 'cb-ta', rows: 7, maxlength: 60000, spellcheck: 'false', wrap: 'off', 'aria-label': '코드 블록 내용',
        placeholder: b.lang === 'html' ? '<div>HTML 을 그대로 적어요…</div>' : b.lang === 'ascii' ? 'ASCII 아트를 붙여 넣어요' : '코드를 붙여 넣어요',
        onInput() { b.text = ta.value; sum(); autoDraft(); },
        onKeydown(e) { // Tab = 들여쓰기(칸 2개)
          if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input'));
        } });
      ta.value = b.text;
      const summary = h('small', { class: 'cb-sum' });
      const sum = () => { const first = b.text.split('\n').find((l) => l.trim()) || '(비어 있음)'; summary.textContent = `${b.text.split('\n').length}줄 · ${first.trim().slice(0, 36)}`; };
      const orphan = h('div', { class: 'cb-orphan', hidden: true }, h('small', {}, '본문에서 이 블록의 자리가 지워졌어요. 이대로 저장하면 이 블록은 빠져요.'),
        h('button', { type: 'button', class: 'chip-btn', onClick() { insert(`\n⟦code:${id}⟧\n`); syncBlocks(); } }, '본문에 다시 넣기'));
      const seg = h('div', { class: 'seg cb-seg', role: 'radiogroup', 'aria-label': '코드 종류' });
      const drawSeg = () => seg.replaceChildren(...LANGS.map(([v, name]) => h('button', { type: 'button', class: b.lang === v ? 'on' : '', role: 'radio', 'aria-checked': String(b.lang === v),
        onClick() { b.lang = v; drawSeg(); autoDraft(); } }, name)));
      drawSeg();
      const body = h('div', { class: 'cb-body' }, ta, orphan);
      const paintFold = () => { body.hidden = !b.open; fold.textContent = b.open ? '접기' : '펼치기'; fold.setAttribute('aria-expanded', String(b.open)); summary.hidden = b.open; };
      const fold = h('button', { type: 'button', class: 'cb-fold', onClick() { b.open = !b.open; paintFold(); } });
      const del = h('button', { type: 'button', class: 'cb-del', 'aria-label': '코드 블록 지우기', title: '지우기',
        onClick() { if (b.text.trim().length > 40 && !confirm('이 코드 블록을 지울까요?')) return; removeBlock(id); } }, '✕');
      const card = h('div', { class: 'cb-card', 'data-id': id },
        h('div', { class: 'cb-head' }, h('span', { class: 'cb-t' }, '</> 코드 블록'), seg, summary, h('span', { class: 'grow' }), fold, del), body);
      Object.assign(b, { card, ta, orphan });
      sum(); paintFold();
      return card;
    }
    function addBlock(lang, text = '', hh = 280, open = true) {
      const id = newId();
      blocks.set(id, { lang, text, h: hh, open });
      cbList.append(buildCard(id));
      return id;
    }
    function removeBlock(id) {
      const b = blocks.get(id);
      if (!b) return;
      bodyIn.value = bodyIn.value.replace(new RegExp(`\\n?⟦code:${id}⟧\\n?`, 'g'), '\n');
      b.card.remove(); blocks.delete(id); autoDraft();
    }
    // 본문 순서대로 카드를 정렬하고, 자리가 지워진 블록엔 안내를 보여요
    function syncBlocks() {
      const v = bodyIn.value;
      const order = [...blocks.keys()].map((id) => ({ id, at: v.indexOf(`⟦code:${id}⟧`) }));
      order.forEach(({ id, at }) => { const b = blocks.get(id); b.orphan.hidden = at >= 0; b.card.classList.toggle('orphan', at < 0); });
      order.sort((a, b) => (a.at < 0) - (b.at < 0) || a.at - b.at);
      const cur = [...cbList.children].map((el) => el.dataset.id);
      if (order.some((o, i) => o.id !== cur[i])) cbList.append(...order.map((o) => blocks.get(o.id).card));
    }
    // 글(마크다운)을 본문 + 블록들로 나눠 불러와요
    function loadMd(text) {
      blocks.clear(); cbList.replaceChildren();
      bodyIn.value = String(text || '').split(/(```[\s\S]*?```)/g).map((part) => {
        if (!(part.length >= 6 && part.startsWith('```') && part.endsWith('```'))) return part;
        let inner = part.slice(3, -3), lang = '', hh = 280;
        const m = inner.match(/^([a-z]*)(?: (\d{2,3}))?\n/);
        if (m) { lang = m[1]; if (m[2]) hh = Math.max(120, Math.min(720, Number(m[2]))); inner = inner.slice(m[0].length); } else inner = inner.replace(/^\n/, '');
        const id = addBlock(lang === 'html' || lang === 'ascii' ? lang : 'code', inner.replace(/\n$/, '').replace(/`\u200b``/g, '```'), hh, false);
        return `⟦code:${id}⟧`;
      }).join('');
      syncBlocks();
    }
    function insertBlock(lang, text = '') {
      const id = addBlock(lang, text);
      insert(`\n⟦code:${id}⟧\n`); syncBlocks();
      const b = blocks.get(id);
      b.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      b.ta.focus({ preventScroll: true });
    }
    bodyIn.addEventListener('input', syncBlocks);

    // ── 쓰기 모드: 글쓰기(마크다운 + 도구) / 코드(HTML 한 덩어리) ──
    // 코드 모드의 글은 ```html 블록 하나로 저장돼서, 글 화면에서 격리된 창(sandbox)으로 그려져요.
    const FENCE = /^```html\n([\s\S]*)\n```\s*$/;
    const wrapHtml = (c) => '```html\n' + c.replace(/```/g, '`\u200b``') + '\n```';
    const codeIn = h('textarea', {
      class: 'body-in code-in', rows: 16, maxlength: 60000, spellcheck: 'false', wrap: 'off', placeholder: '<div>HTML 을 그대로 적어요…</div>',
      onKeydown(e) { // Tab = 들여쓰기(칸 2개)
        if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault(); codeIn.setRangeText('  ', codeIn.selectionStart, codeIn.selectionEnd, 'end'); codeIn.dispatchEvent(new Event('input'));
      },
    });
    let mode = 'md';
    { const m = initialBody.match(FENCE); if (m && !m[1].includes('```')) { mode = 'code'; codeIn.value = m[1]; } }
    const getBody = () => (mode === 'code' ? wrapHtml(codeIn.value) : serialize());

    // ── 임시저장: 이 브라우저에만 저장돼요. 비밀번호 글은 본문이 그대로 남지 않게 저장하지 않아요. ──
    const DKEY = `loog.draft.${editId || 'new'}`;
    const draftNote = h('small', { class: 'hint draft-note', 'aria-live': 'polite' });
    const readDraft = () => { try { return JSON.parse(storage.get(DKEY) || 'null'); } catch (e) { return null; } };
    const noPlaceholder = (t) => t.replace(/!\[사진\]\(https:\/\/uploading\.invalid\/[^)]*\)\n?/g, '');
    let published = false;
    const canDraft = () => !(original?.locked || state.lock);
    function saveDraft(manual = false) {
      if (published) return;
      if (!canDraft()) { if (manual) toast('비밀번호 글은 임시저장하지 않아요(본문이 이 브라우저에 그대로 남아서요).', 3600); return; }
      const d = { t: titleIn.value, b: noPlaceholder(serialize()), c: codeIn.value, m: mode, sp: state.speakers.map((x) => ({ ...x })), ch: { ...state.chat }, at: Date.now() };
      if (!d.t.trim() && !d.b.trim() && !d.c.trim()) { storage.set(DKEY, ''); draftNote.textContent = ''; return; }
      storage.set(DKEY, JSON.stringify(d));
      draftNote.textContent = `임시저장됨 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
      if (manual) toast('임시저장했어요');
    }
    const autoDraft = debounce(() => saveDraft(false), 800);
    [titleIn, bodyIn, codeIn].forEach((el) => el.addEventListener('input', autoDraft));
    if (mode === 'md') loadMd(initialBody);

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

    // 여러 줄을 고르면 줄마다 따로 감싸요(글자색·배경은 한 줄 안에서만 먹어요)
    const wrapLines = (l, r) => {
      const sel = bodyIn.value.slice(bodyIn.selectionStart, bodyIn.selectionEnd) || '텍스트';
      insert(sel.split('\n').map((ln) => (ln.trim() ? l + ln + r : ln)).join('\n'));
    };
    const stripInline = (t) => t
      .replace(/\[\[(?:c|bg):#[0-9a-fA-F]{3,8}\]\]|\[\[\/(?:c|bg)\]\]/g, '')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/(?<!!)\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, '$1');
    const stripBlock = (t) => t.replace(/^(#{1,3}\s+|>\s?|[-*]\s+)/, '');
    // 서식 지우기: 한 줄 안의 일부를 골랐으면 그 부분의 굵게·기울임·색·링크만, 아니면 고른(또는 커서가 있는) 줄들의 서식 전부.
    // 코드 블록(```)과 사진은 건드리지 않아요.
    function clearFmt() {
      const v = bodyIn.value;
      let a = bodyIn.selectionStart, b = bodyIn.selectionEnd, out;
      if (a !== b && !v.slice(a, b).includes('\n')) out = stripInline(v.slice(a, b));
      else {
        a = v.slice(0, a).lastIndexOf('\n') + 1;
        const e = v.indexOf('\n', b); b = e < 0 ? v.length : e;
        let fence = (v.slice(0, a).match(/^```/gm) || []).length % 2 === 1;
        out = v.slice(a, b).split('\n').map((ln) => {
          if (/^```/.test(ln.trim())) { fence = !fence; return ln; }
          return fence || /^!\[/.test(ln.trim()) ? ln : stripBlock(stripInline(ln));
        }).join('\n');
      }
      bodyIn.focus(); bodyIn.setRangeText(out, a, b, 'select');
      bodyIn.dispatchEvent(new Event('input', { bubbles: true }));
      toast('서식을 지웠어요');
    }

    // 글자색 · 배경 팔레트
    const PALETTE = ['#1fd17f', '#0b8f55', '#ff4f9a', '#d6246f', '#ff8a3d', '#f2c200', '#3b82f6', '#7c5cff', '#111111', '#6b7280', '#ffffff', '#ffe6f0'];
    let palPop = null;
    const onPalOut = (e) => { if (palPop && !palPop.contains(e.target) && !e.target.closest('.tool-color')) closePal(); };
    function closePal() { palPop?.remove(); palPop = null; document.removeEventListener('pointerdown', onPalOut, true); }
    function openPal(btn, tag) {
      const again = palPop?.dataset.tag === tag;
      closePal();
      if (again) return;
      const apply = (hex) => { closePal(); wrapLines(`[[${tag}:${hex}]]`, `[[/${tag}]]`); };
      palPop = h('div', { class: 'pal-pop', role: 'dialog', 'aria-label': tag === 'c' ? '글자색' : '배경색', 'data-tag': tag },
        h('div', { class: 'pal-grid' }, ...PALETTE.map((c) => h('button', { type: 'button', class: 'pal-sw', style: `background:${c}`, 'aria-label': c, onClick() { apply(c); } }))),
        h('label', { class: 'pal-custom' }, h('input', { type: 'color', value: '#ff4f9a', onChange(e) { apply(e.target.value); } }), h('small', { class: 'hint' }, '직접 고르기')));
      palPop.style.left = `${Math.max(0, btn.offsetLeft - 40)}px`;
      toolbarWrap.append(palPop);
      document.addEventListener('pointerdown', onPalOut, true);
    }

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
          insertBlock('ascii', t);
          asciiPanel.hidden = true;
        } }, '본문에 넣기')),
      asciiOut, fileAscii);

    // ── 이전 글 인용: 내가 쓴 글 중에서 골라 인용 블록(> ↪ 제목 + 발췌)으로 넣어요 ──
    let qPop = null, myPosts = null;
    const onQKey = (e) => { if (e.key === 'Escape') closeQuote(); };
    function closeQuote() { qPop?.remove(); qPop = null; document.removeEventListener('keydown', onQKey); }
    async function openQuote() {
      closeQuote();
      const list = h('div', { class: 'q-list' }, h('p', { class: 'hint' }, '불러오는 중…'));
      const search = h('input', { type: 'search', class: 'q-search', placeholder: '제목·내용으로 찾기', 'aria-label': '이전 글 찾기' });
      const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, '↩ 이전 글 인용'),
        h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: closeQuote }, '✕'));
      const card = h('div', { class: 'modal-card q-card', role: 'dialog', 'aria-label': '이전 글 인용' }, head, search, h('small', { class: 'hint' }, '내가 쓴 글만 보여요. 공개 글은 제목 + 앞부분이, 그 밖의 글은 제목 + 링크만 들어가요.'), list);
      qPop = h('div', { class: 'modal sheet', onClick(e) { if (e.target === qPop) closeQuote(); } }, card);
      document.body.append(qPop);
      document.addEventListener('keydown', onQKey);
      setTimeout(() => search.focus({ preventScroll: true }), 0);
      try { myPosts ||= await listMyPosts(session.user.uid); } catch (e) { list.replaceChildren(h('p', { class: 'hint' }, '글 목록을 불러오지 못했어요.')); return; }
      const pick = (p) => {
        const share = p.visibility === 'public' && !p.locked;
        const lines = [`> ↪ [${(p.title || '제목 없음').replace(/[[\]]/g, '')}](${postShareUrl(p.id)})`];
        if (share) { const ex = excerpt(p.body, 140); if (ex) lines.push('> ' + ex); }
        insert('\n' + lines.join('\n') + '\n\n');
        closeQuote();
        if (!share) toast('공개 글이 아니라서 제목과 링크만 넣었어요.', 3200);
      };
      const draw = () => {
        const q = search.value.trim().toLowerCase();
        const rows = myPosts.filter((p) => !p.demo && p.id !== editId && (!q || `${p.title} ${p.locked ? '' : p.body}`.toLowerCase().includes(q))).slice(0, 60);
        list.replaceChildren(...(rows.length ? rows.map((p) => h('button', { type: 'button', class: 'q-item', onClick() { pick(p); } },
          h('b', {}, p.title || '제목 없음'),
          h('small', {}, [p.createdAt ? formatDate(p.createdAt, false) : '', visOf(p.visibility).name, p.locked ? '[#] 비밀번호' : ''].filter(Boolean).join(' · ')),
          h('span', { class: 'q-ex' }, p.locked ? '' : excerpt(p.body, 70))))
          : [h('p', { class: 'hint' }, q ? '찾는 글이 없어요.' : '인용할 이전 글이 아직 없어요.')]));
      };
      search.addEventListener('input', draw);
      draw();
    }

    // ── 말머리(여러 개) · 대사 · 말풍선 ──
    //  대사: 줄 전체를 따옴표로 감싸요  "안녕"  /  연인: "안녕"   → 메신저 스킨에서 앞에 말머리가 붙어요
    //  말풍선: 줄 맨 앞에 @이름  →  @연인 안녕!
    //  말머리마다 색 · 말풍선 쪽(왼쪽/오른쪽) · 채움을 정할 수 있고, 프리셋으로 한 번에 바꿔요.
    let spPop = null;
    let dropLines = () => {};
    const onSpKey = (e) => { if (e.key === 'Escape') closeSpeakers(); };
    function closeSpeakers() { dropLines(); spPop?.remove(); spPop = null; document.removeEventListener('keydown', onSpKey); }
    const cleanName = (v) => String(v).replace(/[\s:："“”@]/g, '').slice(0, 12);
    function openSpeakers(mode) {
      closeSpeakers();
      const list = h('div', { class: 'spk-rows' });
      const lineBox = h('div', { class: 'spk-lines' });
      // 본문의 줄마다 지금 누가 말하는지 보여 주고, 바로 바꿔요 (본문을 다시 쓸 필요 없어요)
      function drawLines() {
        const names = state.speakers.map((x) => x.name);
        const scroll = lineBox.scrollTop;
        const rows = bodyIn.value.split('\n').map((raw, n) => {
          const p = readLine(raw);
          if (!p) return null;
          const talk = p.kind === 'say' || p.kind === 'bubble';
          const def = defaultSayName(state.speakers), kind = talk ? p.kind : mode;
          const avail = state.speakers.filter((x) => !x[hiddenKey(kind)]).map((x) => x.name);
          const who = talk ? p.name || def : '';
          const i = names.indexOf(who);
          const color = i >= 0 ? state.speakers[i].color || SPEAKER_COLORS[i % 6] : '';
          const sel = h('select', { 'aria-label': `${p.text.slice(0, 20)} 화자`, onChange() {
            let list = avail, k = Number(sel.value);
            if (k === -3) { // 주요 인물이 아닌 사람
              const extra = (prompt('등장인물 이름 (12자까지)', '행인') || '').replace(/[\s:："“”@\[\]]/g, '').slice(0, 12);
              if (!extra) { drawLines(); return; }
              list = avail.includes(extra) ? avail : [...avail, extra];
              k = list.indexOf(extra);
            }
            const lines = bodyIn.value.split('\n');
            lines[n] = writeLine(lines[n], k, list, kind, def);
            bodyIn.value = lines.join('\n');
            refreshBody();
          } },
            h('option', { value: '-1' }, '지문'),
            ...avail.map((nm, k) => h('option', { value: String(k) }, nm)),
            talk && !avail.includes(who) ? h('option', { value: '-2' }, `${who || '이름 없음'} (그 외)`) : null,
            h('option', { value: '-3' }, '그 외 인물…'));
          sel.value = String(talk ? (avail.includes(who) ? avail.indexOf(who) : -2) : -1);
          sel.disabled = !names.length || p.kind === 'mixed';
          return h('div', { class: 'spk-line' + (talk ? ' talk' : ''), style: color ? `border-left-color:${color}` : '' },
            sel, h('span', { class: 'spk-line-k' }, p.kind === 'bubble' ? '💬' : p.kind === 'say' ? '“ ”' : ''),
            h('span', { class: 'spk-line-t', title: p.kind === 'mixed' ? '지문과 따옴표가 섞인 줄이에요. 대사를 따로 줄바꿈하면 고를 수 있어요.' : p.text }, p.text));
        }).filter(Boolean);
        lineBox.replaceChildren(...(rows.length ? rows : [h('small', { class: 'hint' }, '본문에 글을 붙여 넣으면 여기에 줄이 나와요.')]));
        lineBox.scrollTop = scroll;
      }
      bodyIn.addEventListener('input', drawLines);
      dropLines = () => bodyIn.removeEventListener('input', drawLines);
      const presetBox = h('div', { class: 'spk-presets' });
      const place = (name, idx) => { // 누른 순간 글에서 드래그해 둔 자리(커서)에 바로 넣어요 — 팝업은 안 닫혀서 이어서 넣을 수 있어요
        const selS = bodyIn.selectionStart ?? bodyIn.value.length, selE = bodyIn.selectionEnd ?? selS;
        bodyIn.focus({ preventScroll: true }); bodyIn.setSelectionRange(selS, selE);
        const v = bodyIn.value, mid = v.slice(selS, selE);
        // 글이 있는 줄에 커서를 두거나 드래그했으면, 그 줄들에 화자만 붙여요
        const from = v.lastIndexOf('\n', selS - 1) + 1;
        const last = selE > selS && v[selE - 1] === '\n' ? selE - 1 : selE;
        const nl = v.indexOf('\n', last), to = nl < 0 ? v.length : nl;
        const picked = v.slice(selS ? from : 0, to).split('\n');
        const ok = (ln) => { const p = readLine(ln); return p && p.kind !== 'mixed'; };
        if (picked.some(ok)) {
          const names = state.speakers.filter((x) => !x[hiddenKey(mode)]).map((x) => x.name);
          const tag = mode === 'bubble' ? [timeIn.value.replace(/[\[\]]/g, '').trim(), readOn ? '읽음' : ''].filter(Boolean).join(' ') : '';
          const out = picked.map((ln) => (ok(ln) ? writeLine(ln, names.indexOf(name), names, mode, defaultSayName(state.speakers)) + (tag && !/\]\s*$/.test(ln) ? ` [${tag}]` : '') : ln)).join('\n');
          bodyIn.setRangeText(out, selS ? from : 0, to, 'select');
          refreshBody(); autoDraft();
          return;
        }
        if (picked.some((ln) => readLine(ln))) { toast('지문과 대사가 섞인 줄이에요. 대사를 따로 줄바꿈해 주세요.'); return; }
        if (mode === 'say') insert(`${name === defaultSayName(state.speakers) ? '' : name + ': '}"${mid || '대사'}"`);
        else {
          const tag = [timeIn.value.replace(/[\[\]]/g, '').trim(), readOn ? '읽음' : ''].filter(Boolean).join(' '); // 줄 끝 [시간 읽음]
          insert(`${selS === 0 || v[selS - 1] === '\n' ? '' : '\n'}@${name} ${mid.replace(/\n+/g, ' ') || '내용'}${tag ? ` [${tag}]` : ''}\n`);
        }
        autoDraft();
      };
      // 프로필 사진: 고른 뒤 자르는 창에서 위치·크기를 맞추면 96px 정사각으로 글에 같이 저장돼요(외부 주소를 안 써서 이미지 저장도 막히지 않아요)
      let avTarget = null;
      const avFile = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': '프로필 사진 고르기',
        async onChange() {
          const f = avFile.files?.[0], sp = avTarget; avFile.value = '';
          if (!f || !sp) return;
          const url = await cropImage(f);
          if (!url) return;
          sp.img = url; if (mode === 'bubble') state.chat.avatar = true; autoDraft(); draw(); refreshBody();
        } });
      const refreshBody = () => bodyIn.dispatchEvent(new Event('input')); // 미리보기·임시저장 갱신
      let readOn = false;
      const applyPreset = (p) => {
        state.speakers = applySpkPreset(state.speakers, p, bodyIn.value);
        if (p.chat) state.chat = normChat(p.chat);
        refreshBody(); autoDraft(); draw(); toast(`'${p.name}' 적용`);
      };
      const rename = (sp) => {
        const n = cleanName(prompt('새 이름 (12자까지)', sp.name) || '');
        if (!n || n === sp.name) return;
        if (state.speakers.some((x) => x.name === n)) { toast('이미 있는 이름이에요.'); return; }
        bodyIn.value = bodyIn.value.split('\n').map((ln) => renameLine(ln, sp.name, n)).join('\n');
        sp.name = n; refreshBody(); autoDraft(); draw();
      };
      const remove = (sp) => { // 지금 열린 목록(대사 또는 말풍선)에서만 지워요
        if (mode === 'say' && sp.name === defaultSayName(state.speakers)) bodyIn.value = bodyIn.value.split('\n').map((ln) => nameSayLine(ln, sp.name)).join('\n');
        state.speakers = hideSpeaker(state.speakers, sp.name, mode, bodyIn.value);
        refreshBody(); autoDraft(); draw();
      };
      const rowFor = (sp, i) => {
        const eff = sp.side || (i === 0 ? 'r' : 'l');
        const pick = colorPicker({ value: sp.color || SPEAKER_COLORS[i % 6], compact: true, title: `${sp.name} 색`, onChange(c) { sp.color = c; autoDraft(); draw(); } });
        pick.el.classList.toggle('dim', !sp.color);
        const sideBtn = (v, label) => h('button', { type: 'button', class: eff === v ? 'on' : '', 'aria-pressed': String(eff === v), onClick() { sp.side = v; autoDraft(); draw(); } }, label);
        const av = h('span', { class: 'spk-avw' },
          h('button', { type: 'button', class: 'spk-av' + (sp.img ? ' has' : ''), title: sp.img ? '사진 바꾸기' : '프로필 사진', 'aria-label': `${sp.name} 프로필 사진`, onClick() { avTarget = sp; avFile.click(); } },
            sp.img ? h('img', { src: sp.img, alt: '' }) : '＋'),
          sp.img ? h('button', { type: 'button', class: 'spk-avx', 'aria-label': `${sp.name} 사진 지우기`, title: '사진 지우기', onClick() { sp.img = ''; autoDraft(); draw(); refreshBody(); } }, '×') : null);
        return h('div', { class: 'spk-row' },
          av, pick.el,
          h('button', { type: 'button', class: 'spk-pick', title: `${sp.name} 로 넣기`, onClick() { place(sp.name, i); } }, sp.name, mode === 'say' && sp.name === defaultSayName(state.speakers) ? h('i', { class: 'spk-def' }, '기본') : null),
          h('button', { type: 'button', class: 'spk-x', 'aria-label': `${sp.name} 이름 바꾸기`, title: '이름 바꾸기', onClick() { rename(sp); } }, '✎'),
          ...(mode === 'say' ? [h('select', { class: 'spk-mode', 'aria-label': `${sp.name} 대사 표시 모양`, onChange(e) { sp.say = e.target.value; autoDraft(); refreshBody(); drawPrev(); } },
            ...[['', '전체 설정 따름'], ['plain', '기본'], ['script', '이름 | 대사'], ['profile', '사진 | 대사']].map(([v, n]) => h('option', { value: v, selected: (sp.say || '') === v }, n)))] : []),
          ...(mode === 'bubble' ? [ // 말풍선 전용: 어느 쪽에 · 진한 색으로 채움
            h('div', { class: 'seg spk-seg', role: 'group', 'aria-label': `${sp.name} 말풍선 쪽` }, sideBtn('l', '왼쪽'), sideBtn('r', '오른쪽')),
            h('button', { type: 'button', class: 'spk-solid' + (sp.solid ? ' on' : ''), 'aria-pressed': String(!!sp.solid), title: '말풍선을 진한 색으로 채워요', onClick() { sp.solid = !sp.solid; autoDraft(); draw(); } }, '채움')] : []),
          h('button', { type: 'button', class: 'spk-auto', title: mode === 'bubble' ? '색 · 쪽 · 채움을 자동으로 되돌려요' : '색을 자동으로 되돌려요', onClick() { sp.color = ''; if (mode === 'bubble') { sp.side = ''; sp.solid = false; } autoDraft(); draw(); } }, '자동'),
          h('button', { type: 'button', class: 'spk-x', 'aria-label': `${sp.name} 지우기`, title: mode === 'say' ? '대사 목록에서만 지우기' : '말풍선 목록에서만 지우기', onClick() { remove(sp); } }, '✕'));
      };
      const draw = () => {
        const shown = state.speakers.map((sp, i) => [sp, i]).filter(([sp]) => !sp[hiddenKey(mode)]);
        list.replaceChildren(...(shown.length ? shown.map(([sp, i]) => rowFor(sp, i)) : [h('small', { class: 'hint' }, '아직 말머리가 없어요. 아래에서 추가해 주세요.')]));
        const mine = readSpkPresets();
        presetSec.hidden = !mine.length;
        drawOpts();
        drawLines();
        presetBox.replaceChildren(
          ...mine.map((p, k) => h('span', { class: 'spk-mine' },
            h('button', { type: 'button', class: 'chip-btn', title: '내 프리셋', onClick() { applyPreset(p); } }, p.name),
            h('button', { type: 'button', class: 'spk-x', 'aria-label': `${p.name} 지우기`, onClick() { writeSpkPresets(mine.filter((_, j) => j !== k)); draw(); } }, '✕'))));
      };
      const add = (raw) => {
        const n = cleanName(raw ?? input.value);
        if (!n) return;
        const old = state.speakers.find((x) => x.name === n);
        if (old?.[hiddenKey(mode)]) { delete old[hiddenKey(mode)]; input.value = ''; autoDraft(); draw(); return; }
        if (old) { toast('이미 있는 말머리예요.'); return; }
        if (state.speakers.length >= 6) { toast('말머리는 6개까지예요.'); return; }
        state.speakers.push({ name: n, color: '', side: '', solid: false, img: '' }); input.value = ''; autoDraft(); draw();
      };
      const input = h('input', { type: 'text', maxlength: 12, placeholder: '새 말머리 이름 (예: 나, 연인)', 'aria-label': '새 말머리 이름',
        onKeydown(e) { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
      const quick = h('div', { class: 'spk-presets' }, ...['나', '상대'].map((n) => h('button', { type: 'button', class: 'chip-btn', onClick() { add(n); } }, `+ ${n}`)));
      const saveName = h('input', { type: 'text', maxlength: 8, placeholder: '프리셋 이름', 'aria-label': '내 프리셋 이름' });
      const saveMine = () => {
        if (!state.speakers.length) { toast('먼저 말머리를 만들어 주세요.'); return; }
        const mine = readSpkPresets(), name = saveName.value.trim().slice(0, 8) || `내 ${mine.length + 1}`;
        const next = [...mine.filter((p) => p.name !== name), makeSpkPreset(name, state.speakers, state.chat)]; // 같은 이름이면 덮어써요
        if (next.length > 6) { toast('내 프리셋은 6개까지예요. 하나를 지우고 저장해 주세요.'); return; }
        writeSpkPresets(next); saveName.value = ''; draw(); toast(`'${name}' 저장 (이름 · 사진 포함)`);
      };
      const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, mode === 'say' ? '“ ” 대사' : '💬 말풍선'),
        h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: closeSpeakers }, '✕'));
      const presetSec = h('div', { class: 'spk-sec' }, h('small', {}, '내 프리셋'), presetBox);
      // 설정은 쓰는 쪽에만: 말풍선 = 프로필 사진 · 시간/읽음 / 대사 = 표시 모양 · 따옴표 제거
      const optBox = h('div', { class: 'spk-sec spk-opts' });
      const prev = h('div', { class: 'spk-sec' });
      const sw = (label, key) => {
        const b = h('button', { type: 'button', class: 'switch' + (state.chat[key] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!state.chat[key]), 'aria-label': label,
          onClick() { state.chat[key] = !state.chat[key]; b.classList.toggle('on', state.chat[key]); b.setAttribute('aria-checked', String(state.chat[key])); refreshBody(); drawPrev(); } });
        return h('div', { class: 'spk-opt' }, h('span', {}, label), b);
      };
      const timeIn = h('input', { type: 'text', maxlength: 12, placeholder: '예: 오후 3:20', 'aria-label': '말풍선 옆에 붙일 시간', onInput() { drawPrev(); } });
      const readBtn = h('button', { type: 'button', class: 'chip-btn', 'aria-pressed': 'false', title: '읽음 표시도 붙이기', onClick() { readOn = !readOn; readBtn.classList.toggle('on', readOn); readBtn.setAttribute('aria-pressed', String(readOn)); drawPrev(); } }, '읽음');
      function drawOpts() {
        const sayBtn = (v, name) => h('button', { type: 'button', class: state.chat.say === v ? 'on' : '', role: 'radio', 'aria-checked': String(state.chat.say === v),
          onClick() { state.chat.say = v; drawOpts(); refreshBody(); } }, name);
        optBox.replaceChildren(
          h('small', {}, mode === 'say' ? '대사 설정' : '말풍선 설정'),
          ...(mode === 'say'
            ? [sw('대사 꾸미기 사용', 'sayOn'), h('div', { class: 'seg spk-seg spk-seg-wide', role: 'radiogroup', 'aria-label': '대사 표시 모양' }, sayBtn('plain', '기본'), sayBtn('script', '이름 | 대사'), sayBtn('profile', '사진 | 대사')),
              sw('따옴표 자동 제거', 'unquote')]
            : [sw('프로필 사진 표시', 'avatar'),
              h('div', { class: 'spk-opt' }, h('span', {}, '옆에 붙일 시간'), timeIn, readBtn)]));
        drawPrev();
      }
      function drawPrev() { // 지금 설정으로 이렇게 들어간다는 걸 바로 보여 줘요
        const sps = state.speakers.filter((x) => !x[hiddenKey(mode)]).slice(0, 3);
        if (!sps.length) { prev.replaceChildren(); return; }
        const tag = [timeIn.value.replace(/[\[\]]/g, '').trim(), readOn ? '읽음' : ''].filter(Boolean).join(' ');
        const sample = mode === 'say'
          ? sps.map((sp) => `${sp.name === defaultSayName(state.speakers) ? '' : sp.name + ': '}"안녕, 오늘 뭐 했어?"`).join('\n\n')
          : [`@${sps[0].name} 안녕!`, `@${sps[0].name} 오늘 뭐 했어?${tag ? ` [${tag}]` : ''}`, ...sps.slice(1).map((sp) => `@${sp.name} 응, 안녕`)].join('\n');
        prev.replaceChildren(h('small', {}, '이렇게 들어가요'), h('div', { class: 'md spk-prev', html: mdLite(sample, { speakers: state.speakers, chat: state.chat }) }));
      }
      const card = h('div', { class: 'modal-card spk-card', role: 'dialog', 'aria-label': '말머리 고르기' }, head,
        presetSec,
        h('div', { class: 'spk-sec' }, h('small', {}, mode === 'say' ? '줄에 커서를 두거나 여러 줄을 드래그하고 이름을 누르면 그 줄에 붙어요 (맨 위가 기본)' : '줄에 커서를 두거나 여러 줄을 드래그하고 이름을 누르면 말풍선이 돼요'), list),
        h('div', { class: 'spk-add' }, input, h('button', { type: 'button', class: 'btn ghost', onClick() { add(); } }, '추가')), quick,
        h('div', { class: 'spk-sec' }, h('small', {}, '지금 본문 — 줄마다 누가 말하는지 골라요'), lineBox),
        optBox, prev,
        h('div', { class: 'spk-sec' }, h('small', {}, '인물 프리셋 저장 (이름 · 사진 · 색 · 표시 방식)'), h('div', { class: 'spk-add' }, saveName, h('button', { type: 'button', class: 'btn ghost', onClick: saveMine }, '내 프리셋으로 저장'))),
        h('div', { class: 'spk-add' },
          h('button', { type: 'button', class: 'btn ghost', onClick() { saveTalkDefaults(state.speakers, state.chat); toast('새 글 · 발췌의 기본값으로 저장'); } }, '지금 설정을 내 기본값으로'),
          h('button', { type: 'button', class: 'chip-btn', onClick() { clearTalkDefaults(); toast('내 기본값을 지웠어요'); } }, '기본값 지우기')),
        avFile);
      makeDraggable(card, head); // 머리줄을 잡고 옮길 수 있어요
      card.addEventListener('mousedown', (e) => { if (!e.target.closest('input, select, .spk-lines')) e.preventDefault(); }); // 눌러도 글의 드래그가 풀리지 않게
      spPop = h('div', { class: 'modal sheet floating spk-float' }, card);
      document.body.append(spPop);
      document.addEventListener('keydown', onSpKey);
      draw();
    }

    const tool = (label, title, fn, cls = '') => h('button', { class: ('tool ' + cls).trim(), type: 'button', title, 'aria-label': title, onClick(e) { fn(e.currentTarget); } }, label);
    const toolbar = h('div', { class: 'toolbar' },
      tool('B', '굵게', () => wrapSel('**')), tool('i', '기울임', () => wrapSel('*')),
      tool('H', '제목', () => insert('\n# ')), tool('“”', '인용', () => insert('\n> ')),
      tool('•', '목록', () => insert('\n- ')), tool('↗', '링크', () => insert('[텍스트](https://)')),
      h('span', { class: 'tool-sep' }),
      tool('A', '글자색', (b) => openPal(b, 'c'), 'tool-color tool-c'), tool('가', '배경색(형광펜)', (b) => openPal(b, 'bg'), 'tool-color tool-bg'),
      tool('Tx', '서식 지우기', clearFmt),
      h('span', { class: 'tool-sep' }),
      tool('사진', '사진', () => fileImg.click()),
      tool('ASCII', '사진 → ASCII', () => (asciiPanel.hidden = !asciiPanel.hidden)),
      tool('표', '표 넣기', () => insert('\n| 제목 | 제목 |\n|:--|:-:|\n| 내용 | 내용 |\n| 내용 | 내용 |\n')),
      tool('</>', 'HTML 블록 넣기(따로 접어 두는 칸)', () => insertBlock('html', '<div style="padding:12px;border-radius:12px;background:#e9fff4">HTML 을 여기에 적어요</div>')),
      tool('{ }', '코드 블록 넣기(따로 접어 두는 칸)', () => insertBlock('code', '')),
      tool('↩', '이전 글 인용', () => openQuote()),
      tool('❝', '대사 넣기 — 말머리 고르기(메신저 스킨에서 앞에 말머리가 붙어요)', () => openSpeakers('say')),
      tool('💬', '말풍선 넣기 — 말하는 사람 고르기', () => openSpeakers('bubble')),
      h('span', { class: 'tool-sep' }),
      tool('임시저장', '임시저장', () => saveDraft(true)),
      fileImg);
    const toolbarWrap = h('div', { class: 'toolbar-wrap' }, toolbar);

    // 모드 전환
    const mdBtn = h('button', { type: 'button', role: 'radio', onClick() { setMode('md'); } }, '글쓰기');
    const codeBtn = h('button', { type: 'button', role: 'radio', onClick() { setMode('code'); } }, '코드(HTML)');
    const modeSeg = h('div', { class: 'seg mode-seg', role: 'radiogroup', 'aria-label': '쓰기 모드' }, mdBtn, codeBtn);
    const codeHint = h('small', { class: 'hint code-hint' }, '코드 모드: HTML 을 그대로 적어요. 스크립트는 실행되지 않고, 글 안에서 격리된 창으로 보여요. 저장할 땐 지금 보이는 모드의 내용이 올라가요.');
    function paintMode() {
      toolbarWrap.hidden = bodyIn.hidden = cbList.hidden = mode === 'code';
      codeIn.hidden = codeHint.hidden = mode !== 'code';
      mdBtn.classList.toggle('on', mode === 'md'); codeBtn.classList.toggle('on', mode === 'code');
      mdBtn.setAttribute('aria-checked', String(mode === 'md')); codeBtn.setAttribute('aria-checked', String(mode === 'code'));
      if (mode === 'code') { asciiPanel.hidden = true; closePal(); closeQuote(); closeSpeakers(); }
    }
    function setMode(m) {
      if (m === mode) return;
      if (m === 'code' && bodyIn.value.trim() && !codeIn.value.trim()) toast('글쓰기 모드의 글은 그대로 보관돼요. 코드 모드에선 HTML 한 덩어리를 써요.', 3600);
      if (m === 'md' && codeIn.value.trim()) toast('코드는 그대로 보관돼요. 저장할 땐 지금 보이는 모드의 내용이 올라가요.', 3600);
      mode = m; paintMode(); autoDraft();
      (m === 'code' ? codeIn : bodyIn).focus({ preventScroll: true });
    }
    paintMode();

    // 임시저장된 글 불러오기 안내
    const draftBar = h('div', { class: 'draft-bar', hidden: true, role: 'status' });
    {
      const d = readDraft();
      const differs = d && (d.t !== titleIn.value || d.b !== serialize() || (d.c && d.c !== codeIn.value));
      if (d && (d.t?.trim() || d.b?.trim() || d.c?.trim()) && differs && canDraft()) {
        const when = new Date(d.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        draftBar.hidden = false;
        draftBar.replaceChildren(h('span', {}, `임시저장된 글이 있어요 · ${when}`),
          h('button', { class: 'chip-btn', type: 'button', onClick() {
            titleIn.value = d.t || ''; loadMd(d.b || ''); codeIn.value = d.c || ''; if (Array.isArray(d.sp)) state.speakers = normSpeakers(d.sp); if (d.ch) state.chat = normChat(d.ch); mode = d.m === 'code' ? 'code' : 'md'; paintMode(); draftBar.hidden = true;
          } }, '불러오기'),
          h('button', { class: 'chip-btn', type: 'button', onClick() { storage.set(DKEY, ''); draftBar.hidden = true; } }, '지우기'));
      }
    }

    const nextFrom1 = h('button', { class: 'btn big', type: 'button', onClick() { go(2); } }, '다음 →');
    const step1 = h('div', { class: 'step' },
      h('section', { class: 'panel-card' }, titleIn, modeSeg, draftBar, toolbarWrap, codeHint, upStat, asciiPanel, bodyIn, cbList, codeIn, draftNote),
      h('div', { class: 'wiz-nav' },
        h('a', { class: 'btn ghost', href: original ? `/p/${editId}` : '/', 'data-link': '' }, '취소'),
        h('span', { class: 'grow' }), nextFrom1));

    // ───── 2단계: 미리보기(전체 페이지) + 모양 팝업 ─────
    const prevWrap = h('div', { class: 'post-wrap prev-wrap' });
    bindVeil(prevWrap);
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
      const article = h('article', { class: `post skin-${skin.id}`, style: `${accentStyle(state.accent)};${whoVar(state.anonymous ? '익명' : session.profile?.displayName || '나')}` },
        ...decoFor(skin.id, null, { accent: state.accent }),
        h('header', { class: 'post-head' },
          h('h1', {}, titleIn.value.trim() || '(제목 없음)'),
          h('div', { class: 'meta' }, h('span', {}, state.anonymous ? '익명' : (session.profile?.displayName || '나')), state.anonymous ? h('span', { class: 'badge' }, '익명') : null, h('time', {}, formatDate(new Date())))),
        h('div', { class: 'post-body md', html: mdLite(getBody(), { veil: state.hideImages, speakers: state.speakers, chat: state.chat }) }));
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
    const toggleRow = (title, get, set, desc = '') => {
      const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': title });
      const paint = () => { sw.classList.toggle('on', get()); sw.setAttribute('aria-checked', String(get())); };
      sw.addEventListener('click', () => { set(!get()); paint(); });
      paint();
      return { el: h('div', { class: 'sw-row' }, h('div', {}, h('b', {}, title), desc ? h('small', { class: 'hint sw-desc' }, desc) : null), sw), paint };
    };

    const pad = pinPad({ mode: 'set', min: MIN_PW, max: MAX_PW });
    const pwBox = h('div', { class: 'pw-box' }, pad.el,
      h('small', { class: 'hint' }, `숫자 ${MIN_PW}~${MAX_PW}자리 · 잊으면 본문을 복구할 수 없어요`));
    const drawPw = () => {
      pwBox.hidden = !state.lock;
      pad.setNote(original?.locked && state.password && !pad.value ? '그대로 두면 지금 비밀번호가 유지돼요' : '');
    };
    const lockRow = toggleRow(`${LOCK_TAG} 비밀번호 걸기`, () => state.lock, (v) => { state.lock = v; if (v) storage.set(DKEY, ''); drawPw(); drawCard(); if (v) setTimeout(() => pad.focus(), 0); });
    const anonRow = toggleRow('[?] 익명으로 쓰기', () => state.anonymous, (v) => { state.anonymous = v; drawCard(); });
    const cmtRow = toggleRow('댓글 받기', () => state.comments, (v) => { state.comments = v; });
    const reactRow = toggleRow('반응 받기', () => state.reactions, (v) => { state.reactions = v; });
    const hideTextRow = toggleRow('[~] 글 미리보기 가리기', () => state.hideText, (v) => { state.hideText = v; drawCard(); }, '메인·내 글 목록에서 본문을 보여 주지 않고, 링크를 공유했을 때 뜨는 설명도 가려요.');
    const hideImgRow = toggleRow('[~] 사진 미리보기 가리기', () => state.hideImages, (v) => { state.hideImages = v; drawCard(); }, '목록에선 사진을 불러오지 않고, 글 안에선 흐리게 가렸다가 눌러야 보여요.');

    const cp = colorPicker({ value: state.accent || '#1fd17f', onChange(c) { state.accent = c; paintAcc(); drawCard(); } });
    // 포인트 색: 정하면 스킨 색 전체가 그 색을 따라가고, ‘없음’이면 스킨 고유 색이에요
    const accNone = h('button', { type: 'button', class: 'chip-btn', onClick() { state.accent = ''; paintAcc(); drawCard(); } }, '포인트 색 없음');
    const accHint = h('small', { class: 'hint' });
    function paintAcc() {
      const none = !state.accent;
      accNone.classList.toggle('on', none); accNone.setAttribute('aria-pressed', String(none));
      accHint.textContent = none ? '스킨 고유 색을 그대로 써요. 아래에서 색을 고르면 스킨 전체가 그 색으로 바뀌어요.' : '고른 색에 맞춰 스킨의 색이 모두 바뀌어요.';
      cp.el.classList.toggle('dim', none);
    }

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
      card.setAttribute('style', `${accentStyle(state.accent)};${whoVar(state.anonymous ? '익명' : session.profile?.displayName || '나')}`);
      cardIco.textContent = ICON[state.skin].join('\n');
      cardTitle.textContent = titleIn.value.trim();
      cardBody.className = 'md body' + (getBody().length > 700 ? ' clip' : '');
      cardBody.innerHTML = state.lock ? `<p class="hint">${LOCK_TAG} 비밀번호가 걸린 글이에요</p>` : state.hideText ? '<p class="hint">[~] 미리보기를 가린 글이에요</p>' : mdLite(getBody(), { embed: false, hideImages: state.hideImages, speakers: state.speakers, chat: state.chat });
    }

    const saveBtn = h('button', { class: 'btn big', type: 'button', onClick: save }, original ? '저장' : '올리기');
    const step3 = h('div', { class: 'step' },
      h('section', { class: 'panel-card' },
        h('h2', {}, '공개 범위'), visSeg, visNote,
        h('div', { class: 'toggles' }, anonRow.el, lockRow.el, pwBox, cmtRow.el, reactRow.el, hideTextRow.el, hideImgRow.el)),
      h('section', { class: 'panel-card' },
        h('h2', {}, '포인트 색'), h('div', { class: 'acc-row' }, accNone), accHint, cp.el,
        h('div', { class: 'card-prev' }, card)),
      h('div', { class: 'wiz-nav' },
        h('button', { class: 'btn ghost', type: 'button', onClick() { go(2); } }, '← 모양으로'),
        h('span', { class: 'grow' }), saveBtn));

    // ───── 저장 ─────
    async function save() {
      if (!titleIn.value.trim()) { go(1); titleIn.focus(); return toast('제목을 적어 주세요.'); }
      if (pending.size) return toast('사진을 올리는 중이에요. 끝나면 다시 눌러 주세요.');
      if (getBody().length > 60000) { go(1); return toast('글이 너무 길어요(6만 자까지). 코드 블록을 줄여 주세요.', 4000); }
      let password = '';
      if (state.lock) {
        if (pad.value) {
          if (pad.value.length < MIN_PW) return toast(`비밀번호는 숫자 ${MIN_PW}자리 이상이어야 해요.`);
          password = pad.value;
        } else if (state.password) password = state.password; // 수정 중: 안 바꾸면 기존 비밀번호 유지
        else return toast('키패드로 비밀번호를 눌러 주세요.');
      }
      const data = {
        title: titleIn.value, body: getBody(), skin: state.skin, visibility: state.visibility, accent: state.accent,
        noComments: !state.comments, noReactions: !state.reactions, anonymous: state.anonymous, hideText: state.hideText, hideImages: state.hideImages, speakers: state.speakers.slice(0, 6), chatOpts: packChat(state.chat), password,
        ogTitle: original?.ogTitle || '', ogDesc: original?.ogDesc || '', ogImage: original?.ogImage || '',
      };
      saveBtn.disabled = true;
      try {
        let id = editId;
        if (original) { await updatePost(editId, original, data); toast('저장했어요'); }
        else { id = await createPost(data); toast('올렸어요'); }
        if (password) rememberPw(id, password);
        published = true; storage.set(DKEY, '');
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
      if (n === 3) { drawVis(); drawPw(); paintAcc(); lockRow.paint(); anonRow.paint(); cmtRow.paint(); reactRow.paint(); hideTextRow.paint(); hideImgRow.paint(); drawCard(); }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    root.replaceChildren(
      h('h1', { class: 'page-h' }, original ? '로그 수정' : '새 로그'),
      pills, stage);
    drawPills();
    stage.replaceChildren(step1);
    setTimeout(() => (original ? bodyIn : titleIn).focus({ preventScroll: true }), 0);

    cleanup = () => {
      saveDraft(false);
      closePal();
      closeQuote();
      closeSpeakers();
      pad.destroy();
      closeSkinPicker();
      document.body.classList.remove('dark-skin');
      bg.setTheme('light');
    };
  }
}
