// 글쓰기 / 수정 — 제목 · 본문(+도구) · 모양 · 공개 범위 · 포인트 색, 오른쪽은 실시간 미리보기
import { h, mdLite, toast, imageToAscii, debounce, appPath, storage } from './util.js';
import { getPost, createPost, updatePost, uploadImage, session, isMember, isAdmin } from './store.js';
import { SKINS, VISIBILITY } from './skins.js';
import { colorPicker } from './colorpicker.js';
import { ICON } from './ascii-art.js';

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

  const state = {
    skin: original?.skin || storage.get('loog.skin') || 'sticky',
    visibility: original?.visibility || 'public',
    accent: original?.accent || session.profile?.accent || storage.get('loog.accent') || '#1fd17f',
  };
  if (!SKINS.some((s) => s.id === state.skin)) state.skin = 'sticky';

  // ── 입력 ──
  const titleIn = h('input', { class: 'title-in', maxlength: 120, placeholder: '제목', value: original?.title || '', required: true });
  const bodyIn = h('textarea', { class: 'body-in', rows: 14, placeholder: '로그를 적어 주세요…\n\n# 제목   **굵게**   > 인용   - 목록\n```ascii 로 감싸면 ASCII 그림이 그대로 보여요.' });
  bodyIn.value = original?.body || '';

  const insert = (text) => {
    const a = bodyIn.selectionStart ?? bodyIn.value.length;
    const b = bodyIn.selectionEnd ?? a;
    bodyIn.value = bodyIn.value.slice(0, a) + text + bodyIn.value.slice(b);
    bodyIn.focus();
    bodyIn.selectionStart = bodyIn.selectionEnd = a + text.length;
    drawPreview();
  };
  const wrapSel = (l, r = l) => {
    const mid = bodyIn.value.slice(bodyIn.selectionStart, bodyIn.selectionEnd) || '텍스트';
    insert(l + mid + r);
  };

  // ── 도구 모음 ──
  const fileImg = h('input', { type: 'file', accept: 'image/*', hidden: true });
  fileImg.addEventListener('change', async () => {
    const f = fileImg.files[0]; fileImg.value = '';
    if (!f) return;
    try {
      toast('이미지 올리는 중… (위치·기기 정보는 지워져요)', 3000);
      const url = await uploadImage(f);
      insert(`\n![${f.name.replace(/\.[^.]+$/, '')}](${url})\n`);
      toast('이미지를 넣었어요');
    } catch (e) { console.error(e); toast('업로드 실패: ' + (e.message || ''), 4000); }
  });

  // ASCII 변환 — 너비는 슬라이더 대신 − / + 버튼
  let asciiFile = null, cols = 80, invert = false;
  const asciiOut = h('pre', { class: 'ascii-art ascii-preview' }, '이미지를 고르면 여기에 미리보기가 나와요.');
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
    tool('사진', '사진 올리기', () => fileImg.click()),
    tool('ASCII', '사진 → ASCII', () => (asciiPanel.hidden = !asciiPanel.hidden)),
    fileImg);

  // ── 옵션: 모양 · 공개 범위 · 포인트 색 ──
  const skinGrid = h('div', { class: 'skin-grid', role: 'radiogroup', 'aria-label': '글 모양' });
  const drawSkins = () => skinGrid.replaceChildren(...SKINS.map((k) =>
    h('button', { type: 'button', class: 'skin-card' + (state.skin === k.id ? ' on' : ''), role: 'radio', 'aria-checked': String(state.skin === k.id),
      onClick() { state.skin = k.id; drawSkins(); drawPreview(); } },
      h('pre', { class: 'skin-ico', 'aria-hidden': 'true' }, ICON[k.id].join('\n')),
      h('b', {}, `${k.glyph} ${k.name}`), h('small', {}, k.desc))));
  const visSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '공개 범위' });
  const drawVis = () => visSeg.replaceChildren(...VISIBILITY.map((v) =>
    h('button', { type: 'button', class: state.visibility === v.id ? 'on' : '', title: v.desc, role: 'radio', 'aria-checked': String(state.visibility === v.id),
      onClick() { state.visibility = v.id; drawVis(); } }, v.name)));
  const visDesc = () => VISIBILITY.find((v) => v.id === state.visibility)?.desc || '';
  const cp = colorPicker({ value: state.accent, onChange(c) { state.accent = c; storage.set('loog.accent', c); drawPreview(); } });

  // ── 미리보기 ──
  const prevName = h('b', {}, session.profile?.displayName || '나');
  const prevTitle = h('h3', {});
  const prevBody = h('div', { class: 'md body' });
  const prevIco = h('pre', { class: 'card-ico', 'aria-hidden': 'true' });
  const prevBox = h('article', { class: 'card preview-card' }, prevIco, h('div', { class: 'card-main' }, h('div', { class: 'who' }, prevName, h('span', { class: 'when' }, '미리보기')), prevTitle, prevBody));
  function drawPreview() {
    prevBox.className = `card preview-card skin-${state.skin}`;
    prevBox.style.setProperty('--acc', state.accent);
    prevIco.textContent = ICON[state.skin].join('\n');
    prevTitle.textContent = titleIn.value;
    prevBody.innerHTML = mdLite(bodyIn.value) || '<p class="hint">여기에 글이 보여요.</p>';
    drawVisNote();
  }
  const visNote = h('small', { class: 'hint' });
  const drawVisNote = () => { visNote.textContent = visDesc(); };
  const dp = debounce(drawPreview, 120);
  titleIn.addEventListener('input', dp);
  bodyIn.addEventListener('input', dp);

  // ── 저장 ──
  const saveBtn = h('button', { class: 'btn big', type: 'submit' }, original ? '저장' : '올리기');
  const form = h('form', {
    class: 'ed-main',
    async onSubmit(e) {
      e.preventDefault();
      const data = {
        title: titleIn.value, body: bodyIn.value, skin: state.skin, visibility: state.visibility, accent: state.accent,
        ogTitle: original?.ogTitle || '', ogDesc: original?.ogDesc || '', ogImage: original?.ogImage || '',
      };
      if (!data.title.trim()) return toast('제목을 적어 주세요.');
      saveBtn.disabled = true;
      try {
        if (original) { await updatePost(editId, original, data); toast('저장했어요'); navigate(`/p/${editId}`); }
        else { const id = await createPost(data); toast('올렸어요'); navigate(`/p/${id}`); }
      } catch (err) {
        console.error(err);
        toast('저장하지 못했어요: ' + (err.code === 'permission-denied' ? '권한/규칙을 확인해 주세요' : err.message), 4200);
        saveBtn.disabled = false;
      }
    },
  },
    h('section', { class: 'panel-card' }, h('h2', {}, '글'), titleIn, toolbar, asciiPanel, bodyIn),
    h('section', { class: 'panel-card' },
      h('h2', {}, '모양'), skinGrid,
      h('div', { class: 'opt-row' }, h('div', {}, h('h2', {}, '공개 범위'), visSeg, visNote), h('div', {}, h('h2', {}, '포인트 색'), cp.el))),
    h('div', { class: 'action-bar' },
      h('a', { class: 'btn ghost', href: original ? `/p/${editId}` : '/', 'data-link': '' }, '취소'), saveBtn));

  const root = h('section', { class: 'editor' },
    h('h1', { class: 'page-h' }, original ? '로그 수정' : '새 로그'),
    h('div', { class: 'editor-grid' }, form, h('aside', { class: 'ed-side' }, h('h2', { class: 'side-h' }, '미리보기'), prevBox)));
  drawSkins(); drawVis(); drawPreview();
  return { el: root };
}
