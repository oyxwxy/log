// 글쓰기 / 수정 — 형태(skin), 포인트 색, 마크다운, 이미지 업로드(메타데이터 제거), 이미지 → ASCII
import { h, mdLite, toast, imageToAscii, debounce, appPath } from './util.js';
import { getPost, createPost, updatePost, uploadImage, session, isMember, isAdmin } from './store.js';
import { SKINS, VISIBILITY, ACCENTS, GREEN, PINK, accentFor } from './skins.js';
import { ICON } from './ascii-art.js';

export default async function editor(ctx) {
  const { bg, navigate } = ctx;

  if (!isMember()) {
    navigate('/login?next=' + encodeURIComponent(appPath()));
    return { el: h('div') };
  }
  const editId = ctx.params[0];
  let original = null;
  if (editId) {
    try { original = await getPost(editId); } catch (e) { /* 권한 없음 */ }
    if (!original || original.demo || (original.authorUid !== session.user.uid && !isAdmin())) {
      toast('수정 불가');
      navigate('/');
      return { el: h('div') };
    }
  }

  const state = {
    skin: original?.skin || 'sticky',
    visibility: original?.visibility || 'public',
    accent: original?.accent || '',
  };

  const titleIn = h('input', { class: 'title-in', maxlength: 120, placeholder: '제목', value: original?.title || '', required: true });
  const bodyIn = h('textarea', { class: 'body-in', rows: 16, placeholder: '본문' });
  bodyIn.value = original?.body || '';

  // 형태
  const skinGrid = h('div', { class: 'skin-grid', role: 'radiogroup', 'aria-label': 'skin' });
  const drawSkins = () =>
    skinGrid.replaceChildren(...SKINS.map((k) =>
      h('button', {
        type: 'button', class: 'skin-card' + (state.skin === k.id ? ' on' : ''), role: 'radio', 'aria-checked': state.skin === k.id ? 'true' : 'false',
        onClick() { state.skin = k.id; bg.focus(k.world, {}); drawSkins(); drawPreview(); },
      }, h('pre', { 'aria-hidden': 'true' }, ICON[k.id].join('\n')), h('b', { class: 'mono' }, k.name), h('small', {}, k.ko))));

  drawSkins();

  // 포인트 색
  const customIn = h('input', { type: 'color', class: 'color-in', 'aria-label': 'custom color' });
  const accentRow = h('div', { class: 'swatches' });
  const drawAccent = () => {
    const cur = state.accent || '';
    accentRow.replaceChildren(
      h('button', { type: 'button', class: 'swatch auto' + (!cur ? ' on' : ''), onClick() { state.accent = ''; drawAccent(); drawPreview(); }, title: 'auto' }, h('span', { style: { background: `linear-gradient(90deg, ${GREEN} 50%, ${PINK} 50%)` } }), h('small', { class: 'mono' }, 'AUTO')),
      ...ACCENTS.map((a) => h('button', { type: 'button', class: 'swatch' + (cur.toLowerCase() === a.hex ? ' on' : ''), title: a.id, onClick() { state.accent = a.hex; drawAccent(); drawPreview(); } }, h('span', { style: { background: a.hex } }))),
      customIn);
  };
  customIn.addEventListener('input', () => { state.accent = customIn.value; drawAccent(); drawPreview(); });
  drawAccent();

  const visSel = h('select', { name: 'visibility', onChange(e) { state.visibility = e.target.value; } },
    ...VISIBILITY.map((v) => h('option', { value: v.id, selected: v.id === state.visibility }, v.name)));

  // 툴바 / 이미지
  const fileImg = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const fileAscii = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const insert = (text) => {
    const a = bodyIn.selectionStart ?? bodyIn.value.length, b = bodyIn.selectionEnd ?? a;
    bodyIn.value = bodyIn.value.slice(0, a) + text + bodyIn.value.slice(b);
    bodyIn.focus();
    bodyIn.selectionStart = bodyIn.selectionEnd = a + text.length;
    drawPreview();
  };
  const wrapSel = (l, r = l) => insert(l + (bodyIn.value.slice(bodyIn.selectionStart, bodyIn.selectionEnd) || 'text') + r);

  fileImg.addEventListener('change', async () => {
    const f = fileImg.files[0];
    fileImg.value = '';
    if (!f) return;
    try {
      toast('업로드 중');
      const url = await uploadImage(f);
      insert(`\n![](${url})\n`);
      toast('메타데이터 제거 후 업로드됨');
    } catch (e) { console.error(e); toast('실패: ' + (e.message || '')); }
  });

  let asciiFile = null;
  const asciiOut = h('pre', { class: 'ascii-art ascii-preview' }, '');
  const colsIn = h('input', { type: 'range', min: 30, max: 140, value: 80 });
  const colsLabel = h('span', { class: 'mono' }, '80');
  const invertIn = h('input', { type: 'checkbox' });
  const renderAscii = debounce(async () => {
    if (!asciiFile) return;
    colsLabel.textContent = colsIn.value;
    asciiOut.textContent = await imageToAscii(asciiFile, +colsIn.value, { invert: invertIn.checked });
  }, 120);
  colsIn.addEventListener('input', renderAscii);
  invertIn.addEventListener('change', renderAscii);
  fileAscii.addEventListener('change', () => { asciiFile = fileAscii.files[0] || null; fileAscii.value = ''; renderAscii(); });
  const asciiPanel = h('div', { class: 'ascii-panel', hidden: true },
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onClick() { fileAscii.click(); } }, '이미지'),
      h('label', { class: 'inline mono' }, 'COLS ', colsIn, ' ', colsLabel),
      h('label', { class: 'inline mono' }, invertIn, ' INVERT'),
      h('button', {
        class: 'btn', type: 'button',
        onClick() {
          if (!asciiFile || !asciiOut.textContent) return toast('이미지 선택');
          insert('\n```ascii\n' + asciiOut.textContent + '\n```\n');
          asciiPanel.hidden = true;
        },
      }, '삽입')),
    asciiOut);

  const tool = (label, title, fn) => h('button', { class: 'tool mono', type: 'button', title, 'aria-label': title, onClick: fn }, label);
  const toolbar = h('div', { class: 'toolbar' },
    tool('B', 'bold', () => wrapSel('**')), tool('I', 'italic', () => wrapSel('*')), tool('H', 'heading', () => insert('\n# ')),
    tool('>', 'quote', () => insert('\n> ')), tool('-', 'list', () => insert('\n- ')), tool('[]', 'link', () => insert('[text](https://)')),
    tool('IMG', 'image', () => fileImg.click()), tool('ASCII', 'image to ascii', () => (asciiPanel.hidden = !asciiPanel.hidden)),
    fileImg, fileAscii);

  // 미리보기
  const prevTitle = h('h1', {});
  const prevBody = h('div', { class: 'md' });
  const prevIco = h('pre', { class: 'ico', 'aria-hidden': 'true' });
  const prevBox = h('article', { class: 'post' }, prevIco, h('header', {}, prevTitle), prevBody);
  function drawPreview() {
    prevBox.className = `post skin-${state.skin}`;
    prevBox.style.setProperty('--accent', accentFor({ id: original?.id || 'new', accent: state.accent }));
    prevIco.textContent = ICON[state.skin].join('\n');
    prevTitle.textContent = titleIn.value || '제목';
    prevBody.innerHTML = mdLite(bodyIn.value);
  }
  const dp = debounce(drawPreview, 120);
  titleIn.addEventListener('input', dp);
  bodyIn.addEventListener('input', dp);

  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, original ? '저장' : '등록');
  const form = h('form', {
    class: 'editor-form',
    async onSubmit(e) {
      e.preventDefault();
      const data = { title: titleIn.value, body: bodyIn.value, skin: state.skin, visibility: state.visibility, accent: state.accent };
      if (!data.title.trim()) return toast('제목 필수');
      saveBtn.disabled = true;
      try {
        if (original) { await updatePost(editId, original, data); toast('저장됨'); navigate(`/p/${editId}`); }
        else { const id = await createPost(data); toast('등록됨'); navigate(`/p/${id}`); }
      } catch (err) {
        console.error(err);
        toast('실패: ' + (err.code === 'permission-denied' ? '권한 없음' : err.message));
        saveBtn.disabled = false;
      }
    },
  },
    h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'TITLE'), titleIn),
    h('div', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'SKIN'), skinGrid),
    h('div', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'ACCENT'), accentRow),
    h('label', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'VISIBILITY'), visSel),
    h('div', { class: 'fld' }, h('span', { class: 'lbl mono' }, 'BODY'), toolbar, asciiPanel, bodyIn),
    h('div', { class: 'row end' }, h('a', { class: 'btn', href: original ? `/p/${editId}` : '/', 'data-link': '' }, '취소'), saveBtn));

  bg.focus(SKINS.find((k) => k.id === state.skin).world, { side: true });
  const root = h('section', { class: 'editor' },
    h('h1', { class: 'page-h' }, original ? 'EDIT' : 'NEW'),
    h('div', { class: 'editor-grid' }, form, h('aside', { class: 'editor-preview' }, h('span', { class: 'lbl mono' }, 'PREVIEW'), prevBox)));
  drawPreview();
  return { el: root };
}
