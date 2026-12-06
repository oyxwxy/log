// 글쓰기 / 수정 — 디자인(스킨) 선택, ASCII 이미지 변환, 이미지 업로드
import { h, mdLite, toast, imageToAscii, debounce, clip, appPath } from './util.js';
import { getPost, createPost, updatePost, uploadImage, session, isMember, isAdmin, getSite } from './store.js';
import { SKINS, VISIBILITY, skinOf } from './skins.js';

export default async function editor(ctx) {
  const { bg, navigate } = ctx;
  bg.setTheme('light');
  bg.setShape('knot');

  if (!isMember()) {
    toast('로그인이 필요해요.');
    navigate('/login?next=' + encodeURIComponent(appPath()));
    return { el: h('div') };
  }

  const editId = ctx.params[0];
  let original = null;
  if (editId) {
    try {
      original = await getPost(editId);
    } catch (e) {
      /* 권한 없음 */
    }
    if (!original || original.demo || (original.authorUid !== session.user.uid && !isAdmin())) {
      toast('수정할 수 없는 글이에요.');
      navigate('/');
      return { el: h('div') };
    }
  }
  const site = await getSite();

  const state = {
    title: original?.title || '',
    body: original?.body || '',
    skin: original?.skin || 'sticky',
    visibility: original?.visibility || 'public',
    ogTitle: original?.ogTitle || '',
    ogDesc: original?.ogDesc || '',
    ogImage: original?.ogImage || '',
  };

  // ── 폼 요소 ──
  const titleIn = h('input', { class: 'title-in', maxlength: 120, placeholder: '제목', value: state.title, required: true });
  const bodyIn = h('textarea', { class: 'body-in', rows: 16, placeholder: '로그를 적어 주세요…\n\n# 제목  **굵게**  *기울임*  [링크](https://…)  > 인용  - 목록\n```ascii 로 감싸면 ASCII 그림이 고정폭으로 보여요.' });
  bodyIn.value = state.body;

  // 스킨 카드
  const skinGrid = h('div', { class: 'skin-grid', role: 'radiogroup', 'aria-label': '디자인' });
  const drawSkins = () =>
    skinGrid.replaceChildren(
      ...SKINS.map((k) =>
        h('button', {
          type: 'button', class: `skin-card skin-pick-${k.id}` + (state.skin === k.id ? ' on' : ''),
          role: 'radio', 'aria-checked': state.skin === k.id ? 'true' : 'false',
          onClick() { state.skin = k.id; bg.setShape(k.shape); drawSkins(); drawPreview(); },
        }, h('span', { class: 'glyph' }, k.glyph), h('b', {}, k.name), h('small', {}, k.desc))
      )
    );
  drawSkins();

  const visSel = h('select', { name: 'visibility', onChange(e) { state.visibility = e.target.value; } },
    ...VISIBILITY.map((v) => h('option', { value: v.id, selected: v.id === state.visibility }, `${v.name} — ${v.desc}`)));

  // 툴바
  const fileImg = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const fileAscii = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const insert = (text) => {
    const a = bodyIn.selectionStart ?? bodyIn.value.length;
    const b = bodyIn.selectionEnd ?? a;
    bodyIn.value = bodyIn.value.slice(0, a) + text + bodyIn.value.slice(b);
    bodyIn.focus();
    bodyIn.selectionStart = bodyIn.selectionEnd = a + text.length;
    drawPreview();
  };
  const wrapSel = (l, r = l) => {
    const a = bodyIn.selectionStart;
    const b = bodyIn.selectionEnd;
    const mid = bodyIn.value.slice(a, b) || '텍스트';
    insert(l + mid + r);
  };

  fileImg.addEventListener('change', async () => {
    const f = fileImg.files[0];
    fileImg.value = '';
    if (!f) return;
    try {
      toast('이미지 업로드 중…');
      const url = await uploadImage(f);
      insert(`\n![${f.name.replace(/\.[^.]+$/, '')}](${url})\n`);
      toast('이미지를 넣었어요');
    } catch (e) {
      console.error(e);
      toast('업로드 실패: ' + (e.message || ''), 4000);
    }
  });

  // ASCII 변환 패널
  let asciiFile = null;
  const asciiOut = h('pre', { class: 'ascii-art ascii-preview' }, '이미지를 선택하면 여기에 미리보기가 나와요.');
  const colsIn = h('input', { type: 'range', min: 30, max: 140, value: 80 });
  const colsLabel = h('span', {}, '80열');
  const invertIn = h('input', { type: 'checkbox' });
  const renderAscii = debounce(async () => {
    if (!asciiFile) return;
    colsLabel.textContent = `${colsIn.value}열`;
    asciiOut.textContent = await imageToAscii(asciiFile, +colsIn.value, { invert: invertIn.checked });
  }, 120);
  colsIn.addEventListener('input', renderAscii);
  invertIn.addEventListener('change', renderAscii);
  fileAscii.addEventListener('change', () => {
    asciiFile = fileAscii.files[0] || null;
    fileAscii.value = '';
    renderAscii();
  });
  const asciiPanel = h('div', { class: 'ascii-panel', hidden: true },
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', type: 'button', onClick() { fileAscii.click(); } }, '이미지 고르기'),
      h('label', {}, '너비 ', colsIn, ' ', colsLabel),
      h('label', { class: 'chk' }, invertIn, ' 밝기 반전(어두운 스킨용)'),
      h('button', {
        class: 'btn', type: 'button',
        onClick() {
          const t = asciiOut.textContent;
          if (!asciiFile || !t) return toast('먼저 이미지를 골라 주세요.');
          insert('\n```ascii\n' + t + '\n```\n');
          asciiPanel.hidden = true;
        },
      }, '본문에 삽입')),
    asciiOut);

  const tool = (label, title, fn) => h('button', { class: 'tool', type: 'button', title, 'aria-label': title, onClick: fn }, label);
  const toolbar = h('div', { class: 'toolbar' },
    tool('B', '굵게', () => wrapSel('**')),
    tool('i', '기울임', () => wrapSel('*')),
    tool('H', '제목', () => insert('\n# ')),
    tool('❝', '인용', () => insert('\n> ')),
    tool('•', '목록', () => insert('\n- ')),
    tool('🔗', '링크', () => insert('[텍스트](https://)')),
    tool('🖼', '이미지 업로드', () => fileImg.click()),
    tool('▒', '이미지 → ASCII', () => (asciiPanel.hidden = !asciiPanel.hidden)),
    fileImg, fileAscii);

  // 미리보기
  const prevTitle = h('h2', {});
  const prevBody = h('div', { class: 'post-body md' });
  const prevBox = h('article', { class: 'post skin-sticky open preview-box' }, prevTitle, prevBody);
  function drawPreview() {
    prevBox.className = `post skin-${state.skin} open preview-box`;
    prevTitle.textContent = titleIn.value || '제목';
    prevBody.innerHTML = mdLite(bodyIn.value);
  }
  const dp = debounce(drawPreview, 120);
  titleIn.addEventListener('input', dp);
  bodyIn.addEventListener('input', dp);

  // 저장
  const saveBtn = h('button', { class: 'btn big', type: 'submit' }, original ? '저장하기' : '로그 올리기');
  const form = h('form', {
    class: 'editor-form',
    async onSubmit(e) {
      e.preventDefault();
      const data = {
        title: titleIn.value,
        body: bodyIn.value,
        skin: state.skin,
        visibility: state.visibility,
      };
      if (!data.title.trim()) return toast('제목을 적어 주세요.');
      saveBtn.disabled = true;
      try {
        if (original) {
          await updatePost(editId, original, data);
          toast('저장했어요');
          navigate(`/p/${editId}`);
        } else {
          const id = await createPost(data);
          toast('올렸어요! 링크를 복사해 공유해 보세요');
          navigate(`/p/${id}`);
        }
      } catch (err) {
        console.error(err);
        toast('저장하지 못했어요: ' + (err.code === 'permission-denied' ? '권한/규칙을 확인해 주세요' : err.message), 4200);
        saveBtn.disabled = false;
      }
    },
  },
    h('label', { class: 'fld' }, h('span', {}, '제목'), titleIn),
    h('div', { class: 'fld' }, h('span', {}, '디자인'), skinGrid),
    h('label', { class: 'fld' }, h('span', {}, '공개 범위'), visSel),
    h('div', { class: 'fld' }, h('span', {}, '본문'), toolbar, asciiPanel, bodyIn),
    h('div', { class: 'row end' }, h('a', { class: 'btn ghost', href: original ? `/p/${editId}` : '/', 'data-link': '' }, '취소'), saveBtn));

  const root = h('section', { class: 'editor' },
    h('h1', { class: 'page-h' }, original ? '로그 수정' : '새 로그'),
    h('div', { class: 'editor-grid' },
      form,
      h('aside', { class: 'editor-preview' }, h('h3', {}, '미리보기'), prevBox)));

  drawPreview();
  return { el: root };
}
