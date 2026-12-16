// 발췌 창의 인물 설정 — 말풍선 · 대사 목록. 색과 사진은 함께 쓰고, 지우기는 따로예요.
import { h, toast, readLine, writeLine, SPEAKER_COLORS, normSpeakers, hiddenKey, defaultSayName, renameLine, nameSayLine, hideSpeaker, saveTalkDefaults, clearTalkDefaults, normChat, readSpkPresets, writeSpkPresets, makeSpkPreset, applySpkPreset } from './util.js';
import { colorPicker } from './colorpicker.js';
import { cropImage } from './crop.js';

const MODES = [['plain', '기본'], ['script', '이름 | 대사'], ['profile', '사진 | 대사']];
const clean = (v) => String(v ?? '').replace(/[\s:："“”@[\]]/g, '').slice(0, 12);

export function peoplePanel({ meta, textIn, editLines, changed }) {
  const el = h('div', { class: 'xc-pane' });
  const lines = () => textIn.value.split('\n');
  const defName = () => defaultSayName(meta.speakers) || (meta.speakers.length ? '' : clean(meta.author) || '나');
  const used = () => lines().map(readLine).filter((p) => p && (p.kind === 'say' || p.kind === 'bubble'));
  /** 설정한 인물 + 글에만 나오는 인물 */
  const everyone = () => {
    const list = [...meta.speakers];
    for (const p of used()) {
      const name = p.name || defName();
      if (name && list.length < 6 && !list.some((x) => x.name === name)) list.push({ name, color: '', side: '', solid: false, img: '' });
    }
    return list;
  };
  const keep = () => { meta.speakers = everyone(); }; // 하나를 고치면 글에 나오는 인물을 모두 등록해요(나머지가 회색이 되지 않게)
  const update = (name, patch) => {
    keep();
    meta.speakers = meta.speakers.map((x) => (x.name === name ? { ...x, ...patch } : x));
    if ('color' in patch && meta.chat.colors) delete meta.chat.colors[name];
    changed();
  };

  let avName = '', avKind = '';
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': '프로필 사진 고르기',
    async onChange() {
      const f = file.files?.[0]; file.value = '';
      if (!f) return;
      const img = await cropImage(f);
      if (!img) return;
      if (avKind === 'bubble') meta.chat.avatar = true;
      update(avName, { img }); draw();
    } });

  const add = (kind, raw) => {
    const name = clean(raw);
    if (!name) return;
    keep();
    const old = meta.speakers.find((x) => x.name === name);
    if (old && !old[hiddenKey(kind)]) { toast('이미 있는 이름이에요.'); return; }
    if (old) delete old[hiddenKey(kind)];
    else if (meta.speakers.length >= 6) { toast('인물은 6명까지예요.'); return; }
    else meta.speakers.push(...normSpeakers([{ name }]));
    changed(); draw();
  };
  const rename = (from, raw) => {
    const to = clean(raw);
    if (!to || to === from) { draw(); return; }
    keep();
    if (meta.speakers.some((x) => x.name === to)) { toast('이미 있는 이름이에요.'); draw(); return; }
    meta.speakers = meta.speakers.map((x) => (x.name === from ? { ...x, name: to } : x));
    if (meta.chat.colors?.[from]) { meta.chat.colors[to] = meta.chat.colors[from]; delete meta.chat.colors[from]; }
    editLines((ln) => renameLine(ln, from, to)); draw();
  };
  const remove = (kind, name) => {
    keep();
    if (kind === 'say' && name === defName()) editLines((ln) => nameSayLine(ln, name));
    meta.speakers = hideSpeaker(meta.speakers, name, kind, textIn.value);
    changed(); draw();
  };
  /** 커서가 있는 줄(드래그한 줄들)을 이 사람의 대사 · 말풍선으로 */
  const apply = (kind, name) => {
    keep();
    const v = textIn.value, n = (i) => v.slice(0, i).split('\n').length - 1;
    const a = n(textIn.selectionStart), b = n(Math.max(textIn.selectionStart, textIn.selectionEnd - 1));
    const names = meta.speakers.filter((x) => !x[hiddenKey(kind)]).map((x) => x.name), def = defName();
    let skipped = false;
    editLines((ln, i) => {
      if (i < a || i > b) return ln;
      if (!ln.trim()) return a !== b ? ln : kind === 'bubble' ? `@${name} 내용` : `${name === def ? '' : name + ': '}"대사"`;
      const p = readLine(ln);
      if (!p || p.kind === 'mixed') { skipped = true; return ln; }
      return writeLine(ln, names.indexOf(name), names, kind, def);
    });
    if (skipped) toast('지문과 대사가 섞인 줄은 줄바꿈 후 골라 주세요.');
    draw();
  };

  const sw = (label, key) => {
    const b = h('button', { type: 'button', class: 'switch' + (meta.chat[key] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!meta.chat[key]), 'aria-label': label,
      onClick() { meta.chat[key] = !meta.chat[key]; changed(); draw(); } });
    return h('div', { class: 'xc-field' }, b, h('span', { class: 'xc-l wide' }, label));
  };
  const select = (label, value, opts, fn) => h('select', { class: 'spk-mode', 'aria-label': label, onChange(e) { fn(e.target.value); } },
    ...opts.map(([v, n]) => h('option', { value: v, selected: value === v }, n)));

  const row = (kind, sp, i) => {
    const pick = colorPicker({ value: meta.chat.colors?.[sp.name] || sp.color || SPEAKER_COLORS[i % 6], compact: true, title: `${sp.name} 색`,
      onChange(c) { update(sp.name, { color: c }); pick.el.classList.remove('dim'); } });
    pick.el.classList.toggle('dim', !sp.color && !meta.chat.colors?.[sp.name]);
    const nameIn = h('input', { type: 'text', maxlength: 12, value: sp.name, 'aria-label': `${sp.name} 이름`, onChange() { rename(sp.name, nameIn.value); } });
    const eff = sp.side || (i === 0 ? 'r' : 'l');
    return h('div', { class: 'pp-row' },
      h('div', { class: 'pp-line' },
        h('button', { type: 'button', class: 'spk-av' + (sp.img ? ' has' : ''), title: '프로필 사진', 'aria-label': `${sp.name} 프로필 사진`, onClick() { avName = sp.name; avKind = kind; file.click(); } },
          sp.img ? h('img', { src: sp.img, alt: '' }) : '＋'),
        pick.el, nameIn,
        h('button', { type: 'button', class: 'spk-x', title: `${kind === 'say' ? '대사' : '말풍선'} 목록에서만 지우기`, 'aria-label': `${sp.name} 지우기`, onClick() { remove(kind, sp.name); } }, '✕')),
      h('div', { class: 'pp-line' },
        h('button', { type: 'button', class: 'chip-btn', title: '커서가 있는 줄에 적용', onClick() { apply(kind, sp.name); } }, '이 줄에 넣기'),
        ...(kind === 'say'
          ? [select(`${sp.name} 대사 표시 모양`, sp.say || '', [['', '전체 설정 따름'], ...MODES], (v) => { update(sp.name, { say: v }); })]
          : [select(`${sp.name} 말풍선 쪽`, eff, [['l', '왼쪽'], ['r', '오른쪽']], (v) => update(sp.name, { side: v })),
            h('button', { type: 'button', class: 'spk-solid' + (sp.solid ? ' on' : ''), 'aria-pressed': String(!!sp.solid), onClick() { update(sp.name, { solid: !sp.solid }); draw(); } }, '채움')]),
        sp.img ? h('button', { type: 'button', class: 'chip-btn', onClick() { update(sp.name, { img: '' }); draw(); } }, '사진 지우기') : null));
  };

  const group = (kind, title, ...opts) => {
    const list = everyone().map((sp, i) => [sp, i]).filter(([sp]) => !sp[hiddenKey(kind)]);
    const input = h('input', { type: 'text', maxlength: 12, placeholder: '새 이름', 'aria-label': `${title} 새 이름`,
      onKeydown(e) { if (e.key === 'Enter') { e.preventDefault(); add(kind, input.value); } } });
    return h('div', { class: 'xc-grp' }, h('b', { class: 'xc-gt' }, title), ...opts, ...list.map(([sp, i]) => row(kind, sp, i)),
      h('div', { class: 'spk-add' }, input, h('button', { type: 'button', class: 'btn ghost', onClick() { add(kind, input.value); } }, '추가')));
  };

  const presets = () => {
    const mine = readSpkPresets();
    const nameIn = h('input', { type: 'text', maxlength: 8, placeholder: '프리셋 이름', 'aria-label': '인물 프리셋 이름' });
    const save = () => {
      keep();
      if (!meta.speakers.length) { toast('먼저 인물을 추가해 주세요.'); return; }
      const name = nameIn.value.trim() || `내 ${mine.length + 1}`;
      const next = [...mine.filter((p) => p.name !== name), makeSpkPreset(name, meta.speakers.map((x) => ({ ...x, color: meta.chat.colors?.[x.name] || x.color })), meta.chat)];
      if (next.length > 6) { toast('내 프리셋은 6개까지예요. 하나를 지우고 저장해 주세요.'); return; }
      writeSpkPresets(next); draw(); toast(`'${name}' 저장 (이름 · 사진 포함)`);
    };
    const use = (p) => {
      meta.speakers = applySpkPreset(everyone(), p, textIn.value);
      if (p.chat) Object.assign(meta.chat, normChat(p.chat));
      meta.chat.colors = {};
      changed(); draw(); toast(`'${p.name}' 적용`);
    };
    return h('div', { class: 'xc-grp' }, h('b', { class: 'xc-gt' }, '인물 프리셋'),
      h('div', { class: 'spk-presets' }, ...mine.map((p) => h('span', { class: 'spk-mine' },
        h('button', { type: 'button', class: 'chip-btn', onClick() { use(p); } }, p.name),
        h('button', { type: 'button', class: 'spk-x', 'aria-label': `${p.name} 프리셋 지우기`, onClick() { writeSpkPresets(mine.filter((x) => x.name !== p.name)); draw(); } }, '✕')))),
      h('div', { class: 'spk-add' }, nameIn, h('button', { type: 'button', class: 'btn ghost', onClick: save }, '저장')));
  };

  let key = '';
  const keyNow = () => JSON.stringify(everyone().map((x) => x.name));
  function draw() {
    key = keyNow();
    el.replaceChildren(
      presets(),
      group('bubble', '말풍선', sw('프로필 사진 표시', 'avatar')),
      group('say', '대사', sw('대사 꾸미기 사용', 'sayOn'),
        h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '전체 모양'), select('전체 대사 표시 모양', meta.chat.say, MODES, (v) => { meta.chat.say = v; changed(); })),
        sw('따옴표 자동 제거', 'unquote')),
      h('div', { class: 'spk-add' },
        h('button', { type: 'button', class: 'btn ghost', onClick() { keep(); saveTalkDefaults(meta.speakers, meta.chat); toast('새 글 · 발췌의 기본값으로 저장'); } }, '지금 설정을 내 기본값으로'),
        h('button', { type: 'button', class: 'chip-btn', onClick() { clearTalkDefaults(); toast('내 기본값을 지웠어요'); } }, '기본값 지우기')),
      file);
  }
  draw();
  return { el, draw, sync() { if (keyNow() !== key) draw(); } };
}
