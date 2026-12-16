// 프로필 사진 자르기 — 사진을 끌어서 위치를, 슬라이더·휠로 크기를 맞추고 동그라미 안에 들어올 부분만 정사각으로 저장해요.
import { h } from './util.js';

/** cropImage(file) → 96px 정사각 jpeg data URL, 취소하면 null */
export function cropImage(file, out = 96) {
  return new Promise((resolve) => {
    createImageBitmap(file).then((bmp) => {
      const V = 260, R = 2; // 화면 크기 · 선명하게 그리려는 배율
      const base = Math.max(V / bmp.width, V / bmp.height);
      let zoom = 1, ox = 0, oy = 0, drag = null;
      const cv = h('canvas', { class: 'crop-cv', width: V * R, height: V * R });
      cv.style.width = cv.style.height = `${V}px`;
      const g = cv.getContext('2d');
      const clampPos = () => {
        const mx = Math.max(0, (bmp.width * base * zoom - V) / 2), my = Math.max(0, (bmp.height * base * zoom - V) / 2);
        ox = Math.min(mx, Math.max(-mx, ox)); oy = Math.min(my, Math.max(-my, oy));
      };
      const draw = () => {
        clampPos();
        g.setTransform(R, 0, 0, R, 0, 0);
        g.clearRect(0, 0, V, V);
        const k = base * zoom, w = bmp.width * k, hh = bmp.height * k;
        g.drawImage(bmp, V / 2 + ox - w / 2, V / 2 + oy - hh / 2, w, hh);
        g.fillStyle = 'rgba(0,0,0,0.5)'; // 동그라미 밖은 어둡게 — 남는 부분만 보이게
        g.beginPath(); g.rect(0, 0, V, V); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2, true); g.fill('evenodd');
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(V / 2, V / 2, V / 2 - 6, 0, Math.PI * 2); g.stroke();
      };
      const zoomIn = h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: 1, class: 'crop-zoom', 'aria-label': '크기',
        onInput() { zoom = Number(zoomIn.value); draw(); } });
      cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox, oy }; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', (e) => { if (!drag) return; ox = drag.ox + e.clientX - drag.x; oy = drag.oy + e.clientY - drag.y; draw(); });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(4, Math.max(1, zoom * (e.deltaY < 0 ? 1.08 : 0.93))); zoomIn.value = zoom; draw(); }, { passive: false });
      const done = (v) => { document.removeEventListener('keydown', onKey, true); modal.remove(); bmp.close?.(); resolve(v); };
      const save = () => {
        const o = document.createElement('canvas'); o.width = o.height = out;
        const k = (base * zoom * out) / V, w = bmp.width * k, hh = bmp.height * k;
        o.getContext('2d').drawImage(bmp, out / 2 + (ox * out) / V - w / 2, out / 2 + (oy * out) / V - hh / 2, w, hh);
        done(o.toDataURL('image/jpeg', 0.85));
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      const modal = h('div', { class: 'crop-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '프로필 사진 자르기' },
        h('div', { class: 'crop-card' },
          h('b', { class: 'crop-t' }, '프로필 사진 자르기'),
          cv,
          h('label', { class: 'crop-z' }, h('span', {}, '크기'), zoomIn),
          h('div', { class: 'crop-act' }, h('button', { type: 'button', class: 'btn ghost', onClick: () => done(null) }, '취소'), h('button', { type: 'button', class: 'btn', onClick: save }, '확인'))));
      document.body.append(modal);
      document.addEventListener('keydown', onKey, true);
      draw();
    }).catch(() => resolve(null));
  });
}
