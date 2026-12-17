// 발췌 에디터의 휴대폰 동작 — 터치 제스처(탭·길게 누르기·두 손가락 확대) · 키보드 대응 · 저장 시트
import { h, toast } from './util.js';

export const MOBILE_Q = '(max-width: 859px), (max-height: 520px) and (pointer: coarse)';
export const isTouch = () => !!window.matchMedia?.('(pointer: coarse)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 키보드가 올라오면 창을 ‘보이는 영역’에 맞춰요. 반환값을 부르면 해제 */
export function fitViewport(modal, after) {
  const vv = window.visualViewport, root = document.documentElement;
  let base = window.innerHeight, width = window.innerWidth;
  const run = () => {
    if (window.innerWidth !== width) { width = window.innerWidth; base = 0; }
    base = Math.max(base, window.innerHeight);
    const hh = vv?.height ?? window.innerHeight, top = vv?.offsetTop ?? 0;
    const a = document.activeElement;
    const typing = !!a && modal.contains(a) && a.matches('textarea, input:not([type=range]):not([type=file])') && a.inputMode !== 'none';
    const kb = isTouch() && typing && base - hh > 120;
    modal.style.setProperty('--vvh', `${hh}px`);
    modal.style.setProperty('--vvt', `${top}px`);
    root.style.setProperty('--kb', `${Math.max(0, window.innerHeight - hh - top)}px`);
    modal.classList.toggle('kb', kb);
    modal.classList.toggle('kb-card', kb && a.classList.contains('xc-edit'));
    after?.();
    if (kb && !a.classList.contains('xc-edit')) a.scrollIntoView({ block: 'nearest' });
  };
  const later = () => setTimeout(run, 60);
  vv?.addEventListener('resize', run); vv?.addEventListener('scroll', run);
  window.addEventListener('resize', run);
  modal.addEventListener('focusin', later); modal.addEventListener('focusout', later);
  run();
  return () => {
    vv?.removeEventListener('resize', run); vv?.removeEventListener('scroll', run);
    window.removeEventListener('resize', run);
    root.style.removeProperty('--kb');
  };
}

/** 두 손가락 확대 + 손가락 글자 선택. api 는 excerpt-card.js 가 넘겨줘요 */
export function touchStage(stage, host, api) {
  const view = { z: 1, x: 0, y: 0 };
  const fitBtn = h('button', { type: 'button', class: 'xc-fit', hidden: true, onClick: () => { Object.assign(view, { z: 1, x: 0, y: 0 }); apply(); } }, '맞춤');
  function apply() {
    const cv = host.querySelector('canvas');
    if (cv) {
      const mx = Math.max(0, (cv.clientWidth * view.z - stage.clientWidth) / 2), my = Math.max(0, (cv.clientHeight * view.z - stage.clientHeight) / 2);
      view.x = clamp(view.x, -mx, mx); view.y = clamp(view.y, -my, my);
    }
    host.style.transform = view.z === 1 ? '' : `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    host.style.setProperty('--z', view.z);
    fitBtn.hidden = view.z === 1;
  }
  const pts = new Map();
  let g = null, timer = 0, lastTap = { t: 0, x: 0, y: 0 };
  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const center = () => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('.xc-fit')) return;
    e.preventDefault(); e.stopPropagation();
    stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(timer);
    if (pts.size === 2) { g = { mode: 'pinch', ...two(), z: view.z, tx: view.x, ty: view.y }; return; }
    if (pts.size > 2) return;
    const handle = e.target.closest('.xc-hd');
    if (handle) { g = { mode: 'select', anchor: api.otherEnd(handle.dataset.end), lift: 22 * view.z }; return; }
    g = { mode: 'wait', x: e.clientX, y: e.clientY, tx: view.x, ty: view.y, onCard: !!e.target.closest('canvas') };
    if (g.onCard) timer = setTimeout(() => { // 길게 누르면 낱말 선택 → 그대로 끌면 늘어나요
      const w = api.word(g.x, g.y);
      if (!w) return;
      g = { mode: 'select', anchor: w[0], lift: 0, held: true };
      api.select(w[0], w[1]); navigator.vibrate?.(12);
    }, 400);
  }, true);

  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.mode === 'pinch') {
      if (pts.size < 2) return;
      const n = two(), c = center(), z = clamp((g.z * n.d) / g.d, 1, 4), k = z / g.z;
      view.z = z; view.x = n.x - c.x - k * (g.x - c.x - g.tx); view.y = n.y - c.y - k * (g.y - c.y - g.ty);
      apply(); return;
    }
    if (g.mode === 'wait') {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 9) return;
      clearTimeout(timer);
      if (view.z > 1) g.mode = 'pan';
      else if (g.onCard && api.photoDrag(g.x, g.y)) g.mode = 'photo';
      else if (g.onCard) { g.mode = 'select'; g.anchor = api.pos(g.x, g.y); g.lift = 0; }
      else g.mode = 'none';
    }
    if (g.mode === 'pan') { view.x = g.tx + e.clientX - g.x; view.y = g.ty + e.clientY - g.y; apply(); }
    else if (g.mode === 'photo') api.movePhoto(e.clientX, e.clientY);
    else if (g.mode === 'select') api.select(g.anchor, api.pos(e.clientX, e.clientY - g.lift));
  });

  const end = (e) => {
    if (!pts.delete(e.pointerId) || !g) return;
    clearTimeout(timer);
    if (g.mode === 'pinch') { if (!pts.size) g = null; else g.mode = 'none'; return; }
    if (e.type === 'pointerup') {
      if (g.mode === 'wait' && g.onCard) {
        const now = Date.now(), dbl = now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24;
        lastTap = { t: now, x: e.clientX, y: e.clientY };
        const w = dbl && api.word(e.clientX, e.clientY);
        if (w) api.finish(w[0], w[1], false); // 두 번 탭 = 낱말 선택(키보드 없이)
        else { const p = api.pos(e.clientX, e.clientY); api.finish(p, p, true); } // 탭 = 커서 + 키보드
      } else if (g.mode === 'select') api.finish(null, null, false);
    }
    api.endDrag(); g = null;
  };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.append(fitBtn);
  return { view, apply };
}

/** 휴대폰 저장 시트 — 이미지를 먼저 만들어 두어서 공유가 바로 열리고, 길게 눌러 저장할 수도 있어요 */
export function saveSheet(parent, { make, name, sizes, size, setSize }) {
  let blob = null, run = 0;
  const img = h('img', { alt: '완성된 발췌 이미지' }), note = h('p', { class: 'hint' });
  const file = () => new File([blob], name(), { type: 'image/png' });
  const share = h('button', { type: 'button', class: 'btn', async onClick() {
    try { await navigator.share({ files: [file()] }); } catch (e) { if (e?.name !== 'AbortError') toast('공유 실패 — 이미지를 길게 눌러 저장'); }
  } }, '공유 · 사진에 저장');
  const down = h('a', { class: 'btn ghost' }, '파일로 받기');
  const copy = h('button', { type: 'button', class: 'btn ghost', async onClick() {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('이미지 복사 완료'); }
    catch (e) { toast('이 브라우저는 이미지 복사 미지원'); }
  } }, '복사');
  const seg = h('div', { class: 'seg xc-seg', role: 'radiogroup', 'aria-label': '저장 가로 크기' });
  const drawSeg = () => seg.replaceChildren(...sizes.map((v) => h('button', { type: 'button', role: 'radio', class: size() === v ? 'on' : '', 'aria-checked': String(size() === v),
    onClick() { setSize(v); drawSeg(); build(); } }, String(v))));
  const close = () => { run++; URL.revokeObjectURL(img.src); el.remove(); };
  const el = h('div', { class: 'xc-save', onClick(e) { if (e.target === el) close(); } },
    h('div', { class: 'xc-save-card' },
      h('div', { class: 'modal-head' }, h('b', { class: 'modal-t' }, '저장'), h('button', { type: 'button', class: 'x', 'aria-label': '닫기', onClick: close }, '✕')),
      img, note, seg, h('div', { class: 'xc-save-btns' }, share, down, copy)));
  async function build() {
    const my = ++run;
    blob = null; share.disabled = copy.disabled = true; down.removeAttribute('href'); note.textContent = '이미지 만드는 중…';
    try {
      const b = await make();
      if (my !== run) return;
      blob = b;
      URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(b);
      down.href = img.src; down.download = name();
      share.disabled = copy.disabled = false;
      share.hidden = !navigator.canShare?.({ files: [file()] });
      note.textContent = '이미지를 길게 눌러도 저장돼요';
    } catch (e) { console.error(e); if (my === run) note.textContent = '이미지 생성 실패 — 더 작은 크기를 골라 주세요'; }
  }
  parent.append(el); drawSeg(); build();
  return { close };
}
