// 사진 편집기 — 모든 사진 업로드(글 속 사진 · 프로필 · OG)가 이 창을 거쳐요.
//  · 자르기(자유 / 원본 / 1:1 / 4:3 / 3:4 / 16:9 / 9:16) · 회전 · 좌우/상하 반전
//  · 밝기 · 대비 · 채도 · 따뜻함, 필터 프리셋
//  · 내보낼 때 캔버스에 다시 그려서 EXIF(위치·기기·촬영시각) · XMP · ICC 가 남지 않아요. (scanMeta 로 한 번 더 검사)
import { h, toast, loadBitmap, sanitizeGif, scanMeta, stripMeta } from './util.js';

const RATIOS = [
  ['free', '자유', null], ['orig', '원본', 'orig'], ['1:1', '1:1', 1], ['4:3', '4:3', 4 / 3],
  ['3:4', '3:4', 3 / 4], ['16:9', '16:9', 16 / 9], ['9:16', '9:16', 9 / 16],
];
const SWAP = { '4:3': '3:4', '3:4': '4:3', '16:9': '9:16', '9:16': '16:9' };
const FILTERS = [
  ['none', '원본', {}, 'none'],
  ['mono', '흑백', { contrast: 10 }, 'mono'],
  ['sepia', '세피아', { warmth: 10 }, 'sepia'],
  ['warm', '따뜻', { warmth: 45, saturation: 8 }, 'none'],
  ['cool', '차갑게', { warmth: -45, saturation: 5 }, 'none'],
  ['fade', '페이드', { contrast: -22, brightness: 12, saturation: -22 }, 'none'],
  ['vivid', '선명', { contrast: 22, saturation: 40 }, 'none'],
];
const ZERO = () => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0 });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 밝기·대비·채도·따뜻함·필터를 픽셀에 적용 (ctx.filter 는 사파리에서 안 돼서 직접 계산해요) */
function applyAdjust(img, adj, fx) {
  if (!adj.brightness && !adj.contrast && !adj.saturation && !adj.warmth && fx === 'none') return img;
  const d = img.data;
  const bAdd = adj.brightness * 1.0;
  const c = 1 + adj.contrast / 100;
  const sat = 1 + adj.saturation / 100;
  const wr = adj.warmth * 0.35, wb = -adj.warmth * 0.35, wg = adj.warmth * 0.06;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (adj.saturation) { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
    if (adj.contrast) { r = (r - 128) * c + 128; g = (g - 128) * c + 128; b = (b - 128) * c + 128; }
    r += bAdd + wr; g += bAdd + wg; b += bAdd + wb;
    if (fx === 'mono') { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = g = b = l; }
    else if (fx === 'sepia') {
      const nr = 0.393 * r + 0.769 * g + 0.189 * b, ng = 0.349 * r + 0.686 * g + 0.168 * b, nb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = r * 0.15 + nr * 0.85; g = g * 0.15 + ng * 0.85; b = b * 0.15 + nb * 0.85;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; // Uint8ClampedArray 가 0~255 로 잘라 줘요
  }
  return img;
}

/**
 * editImage(file, { avatar, max, title }) → Promise<Blob | null>   (null = 취소)
 * GIF 는 움직임을 지키려고 편집 없이 메타데이터 블록만 걸러서 돌려줘요.
 */
export async function editImage(file, { avatar = false, max = 1280, title = '' } = {}) {
  if (file.type === 'image/gif') {
    toast('GIF는 움직임이 그대로 유지돼서 자르기 없이 올라가요. (위치·기기 정보는 지워져요)', 3600);
    return sanitizeGif(file);
  }
  let bmp;
  try { bmp = await loadBitmap(file); } catch (e) { throw new Error('이 사진은 열 수 없어요. (JPG · PNG · WebP · GIF 를 써 주세요)'); }
  const bw = bmp.width, bh = bmp.height;
  if (!bw || !bh) throw new Error('이미지 크기를 읽지 못했어요.');
  const keepPng = file.type === 'image/png' || file.type === 'image/svg+xml';
  const outMax = avatar ? 320 : max;

  return new Promise((resolve) => {
    // ── 상태 ──
    const st = { rot: 0, fx: false, fy: false, adj: ZERO(), filter: 'none', fxMode: 'none', ratioKey: avatar ? '1:1' : 'free', crop: { x: 0, y: 0, w: 1, h: 1 }, tab: 'crop' };
    const dims = () => (st.rot % 2 ? { tw: bh, th: bw } : { tw: bw, th: bh });
    const ratioVal = () => {
      if (st.ratioKey === 'free') return null;
      if (st.ratioKey === 'orig') { const { tw, th } = dims(); return tw / th; }
      return RATIOS.find((r) => r[0] === st.ratioKey)[2];
    };

    /** 변형(회전·반전)된 이미지의 [sx,sy,sw,sh] 영역을 canvas 에 그려요 */
    function drawRegion(cv, sx, sy, sw, sh, outW, outH) {
      const { tw, th } = dims();
      const g = cv.getContext('2d', { willReadFrequently: true });
      cv.width = outW; cv.height = outH;
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.setTransform(outW / sw, 0, 0, outH / sh, -sx * (outW / sw), -sy * (outH / sh));
      g.translate(tw / 2, th / 2);
      g.scale(st.fx ? -1 : 1, st.fy ? -1 : 1);
      g.rotate((st.rot * Math.PI) / 2);
      g.drawImage(bmp, -bw / 2, -bh / 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      return g;
    }

    // ── DOM ──
    const view = h('canvas', { class: 'imged-view' });
    const cropBox = h('div', { class: 'imged-crop' + (avatar ? ' round' : '') },
      ...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((k) => h('i', { class: `hd hd-${k}`, 'data-h': k })));
    // 바깥을 어둡게 가리는 층은 따로 둬서(잘라도 되는) 핸들이 이미지 가장자리에서 잘리지 않게 해요
    const dimBox = h('div', { class: 'imged-dimbox' });
    const wrap = h('div', { class: 'imged-wrap' }, view, h('div', { class: 'imged-dim' }, dimBox), cropBox);
    const stage = h('div', { class: 'imged-stage' }, wrap);
    const info = h('small', { class: 'imged-info' });
    const panel = h('div', { class: 'imged-panel' });
    const tabs = h('div', { class: 'seg imged-tabs', role: 'tablist' });
    const okBtn = h('button', { class: 'btn', type: 'button', onClick: finish }, '완료');
    const card = h('div', { class: 'imged-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': '사진 편집' },
      h('div', { class: 'imged-head' },
        h('button', { class: 'btn ghost', type: 'button', onClick: () => close(null) }, '취소'),
        h('b', { class: 'imged-t' }, title || (avatar ? '프로필 사진 편집' : '사진 편집')),
        okBtn),
      stage, info, tabs, panel);
    const root = h('div', { class: 'imged' }, card);

    // ── 미리보기 ──
    let base = null, previewK = 1;
    const baseCv = document.createElement('canvas');
    function renderBase() {
      const { tw, th } = dims();
      previewK = Math.min(1, 900 / Math.max(tw, th));
      drawRegion(baseCv, 0, 0, tw, th, Math.max(1, Math.round(tw * previewK)), Math.max(1, Math.round(th * previewK)));
      base = true;
      paintView();
      layout();
    }
    let raf = 0;
    function paintView() {
      if (!base) return;
      if (view.width !== baseCv.width || view.height !== baseCv.height) { view.width = baseCv.width; view.height = baseCv.height; }
      const g = view.getContext('2d', { willReadFrequently: true });
      g.drawImage(baseCv, 0, 0);
      const a = st.adj;
      if (a.brightness || a.contrast || a.saturation || a.warmth || st.fxMode !== 'none') {
        g.putImageData(applyAdjust(g.getImageData(0, 0, view.width, view.height), a, st.fxMode), 0, 0);
      }
    }
    const schedulePaint = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paintView); };

    function layout() {
      const sw = stage.clientWidth - 24, sh = stage.clientHeight - 24;
      if (sw <= 0 || sh <= 0 || !base) return;
      const k = Math.min(sw / baseCv.width, sh / baseCv.height);
      wrap.style.width = `${Math.floor(baseCv.width * k)}px`;
      wrap.style.height = `${Math.floor(baseCv.height * k)}px`;
      paintCrop();
    }
    const ro = new ResizeObserver(layout);

    // ── 자르기 영역 ──
    function fitRatio() {
      const r = ratioVal();
      if (!r) return;
      const { tw, th } = dims();
      const c = st.crop;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      let w = 1, hh = (tw / th) / r;           // 가로를 꽉 채우면 세로는 (tw/th)/r
      if (hh > 1) { hh = 1; w = (r * th) / tw; }
      // 지금 자른 영역의 크기를 어느 정도 이어받아요
      const keep = Math.max(0.3, Math.min(1, Math.max(c.w, c.h)));
      w *= keep; hh *= keep;
      st.crop = { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - hh / 2, 0, 1 - hh), w, h: hh };
    }
    function paintCrop() {
      const c = st.crop;
      const pos = { left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` };
      Object.assign(cropBox.style, pos); Object.assign(dimBox.style, pos);
      dimBox.classList.toggle('round', !!avatar);
      cropBox.classList.toggle('locked', !!ratioVal());
      const { tw, th } = dims();
      const ow = Math.round(c.w * tw), oh = Math.round(c.h * th);
      const k = Math.min(1, outMax / Math.max(ow, oh));
      info.textContent = `${Math.max(1, Math.round(ow * k))} × ${Math.max(1, Math.round(oh * k))}px`;
    }
    const MIN = 0.06;
    cropBox.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      const handle = e.target.dataset?.h || 'move';
      const rect = wrap.getBoundingClientRect();
      const { tw, th } = dims();
      const s0 = { ...st.crop }, px = e.clientX, py = e.clientY;
      const r = ratioVal();
      cropBox.setPointerCapture?.(e.pointerId);
      const move = (ev) => {
        const dx = (ev.clientX - px) / rect.width, dy = (ev.clientY - py) / rect.height;
        let { x, y, w, h: hh } = s0;
        if (handle === 'move') {
          x = clamp(s0.x + dx, 0, 1 - w); y = clamp(s0.y + dy, 0, 1 - hh);
        } else if (r) {
          // 비율 고정: 반대쪽 모서리(앵커)를 잡고 가로 기준으로 키워요
          const east = handle.includes('e'), south = handle.includes('s');
          const edgeOnly = handle === 'n' || handle === 's' || handle === 'e' || handle === 'w';
          const ax = handle === 'n' || handle === 's' ? s0.x + s0.w / 2 : east ? s0.x : s0.x + s0.w;
          const ay = handle === 'e' || handle === 'w' ? s0.y + s0.h / 2 : south ? s0.y : s0.y + s0.h;
          const k = (tw) / (r * th); // h = w * k
          let nw;
          if (handle === 'n' || handle === 's') nw = Math.abs((south ? s0.y + s0.h + dy : s0.y + dy) - ay) / k;
          else nw = Math.abs((east ? s0.x + s0.w + dx : s0.x + dx) - ax);
          let nh = nw * k;
          const maxW = handle === 'n' || handle === 's' ? Math.min(ax, 1 - ax) * 2 : east ? 1 - ax : ax;
          const maxH = handle === 'e' || handle === 'w' ? Math.min(ay, 1 - ay) * 2 : south ? 1 - ay : ay;
          if (nh > maxH) { nh = maxH; nw = nh / k; }
          if (nw > maxW) { nw = maxW; nh = nw * k; }
          if (nw < MIN) { nw = MIN; nh = nw * k; }
          w = nw; hh = nh;
          x = handle === 'n' || handle === 's' ? ax - w / 2 : east ? ax : ax - w;
          y = handle === 'e' || handle === 'w' ? ay - hh / 2 : south ? ay : ay - hh;
          if (!edgeOnly) { /* 모서리: 위에서 계산한 앵커 그대로 */ }
        } else {
          let l = s0.x, t = s0.y, rr = s0.x + s0.w, b = s0.y + s0.h;
          if (handle.includes('w')) l = clamp(s0.x + dx, 0, rr - MIN);
          if (handle.includes('e')) rr = clamp(s0.x + s0.w + dx, l + MIN, 1);
          if (handle.includes('n')) t = clamp(s0.y + dy, 0, b - MIN);
          if (handle.includes('s')) b = clamp(s0.y + s0.h + dy, t + MIN, 1);
          x = l; y = t; w = rr - l; hh = b - t;
        }
        st.crop = { x: clamp(x, 0, 1), y: clamp(y, 0, 1), w: clamp(w, MIN, 1), h: clamp(hh, MIN, 1) };
        paintCrop();
      };
      const up = () => { cropBox.removeEventListener('pointermove', move); cropBox.removeEventListener('pointerup', up); cropBox.removeEventListener('pointercancel', up); };
      cropBox.addEventListener('pointermove', move);
      cropBox.addEventListener('pointerup', up);
      cropBox.addEventListener('pointercancel', up);
    });

    // ── 회전 · 반전 ──
    function rotate(dir) {
      const c = st.crop;
      st.crop = dir > 0 ? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w };
      st.rot = (st.rot + (dir > 0 ? 1 : 3)) % 4;
      if (SWAP[st.ratioKey]) st.ratioKey = SWAP[st.ratioKey];
      renderBase(); drawPanel();
    }
    function flip(axis) {
      const c = st.crop;
      if (axis === 'x') { st.fx = !st.fx; st.crop = { ...c, x: 1 - c.x - c.w }; } else { st.fy = !st.fy; st.crop = { ...c, y: 1 - c.y - c.h }; }
      renderBase();
    }
    function setRatio(key) {
      if (avatar) return;
      st.ratioKey = key;
      if (key === 'free') { drawPanel(); return; }
      fitRatio(); paintCrop(); drawPanel();
    }

    // ── 패널(탭) ──
    const TABS = [['crop', '자르기'], ['adjust', '조정'], ['filter', '필터']];
    function drawTabs() {
      tabs.replaceChildren(...TABS.map(([id, name]) => h('button', { type: 'button', role: 'tab', class: st.tab === id ? 'on' : '', 'aria-selected': String(st.tab === id), onClick() { st.tab = id; drawTabs(); drawPanel(); } }, name)));
    }
    const slider = (key, label) => {
      const val = h('output', { class: 'imged-val' }, String(st.adj[key]));
      const inp = h('input', { type: 'range', min: -100, max: 100, step: 1, value: st.adj[key], 'aria-label': label });
      inp.addEventListener('input', () => { st.adj[key] = +inp.value; val.textContent = inp.value; st.filter = 'custom'; schedulePaint(); });
      inp.addEventListener('dblclick', () => { st.adj[key] = 0; inp.value = 0; val.textContent = '0'; schedulePaint(); });
      return h('label', { class: 'imged-row' }, h('span', {}, label), inp, val);
    };
    function drawPanel() {
      if (st.tab === 'crop') {
        panel.replaceChildren(
          avatar ? null
            : h('div', { class: 'imged-chips' }, ...RATIOS.map(([k, name]) => h('button', { type: 'button', class: 'chip-btn' + (st.ratioKey === k ? ' on' : ''), onClick() { setRatio(k); } }, name))),
          h('div', { class: 'imged-chips' },
            h('button', { type: 'button', class: 'chip-btn', onClick() { rotate(-1); } }, '⟲ 왼쪽 회전'),
            h('button', { type: 'button', class: 'chip-btn', onClick() { rotate(1); } }, '⟳ 오른쪽 회전'),
            h('button', { type: 'button', class: 'chip-btn', onClick() { flip('x'); } }, '↔ 좌우 반전'),
            h('button', { type: 'button', class: 'chip-btn', onClick() { flip('y'); } }, '↕ 상하 반전')));
      } else if (st.tab === 'adjust') {
        panel.replaceChildren(
          slider('brightness', '밝기'), slider('contrast', '대비'), slider('saturation', '채도'), slider('warmth', '따뜻함'),
          h('div', { class: 'imged-chips' }, h('button', { type: 'button', class: 'chip-btn', onClick() { st.adj = ZERO(); st.fxMode = 'none'; st.filter = 'none'; schedulePaint(); drawPanel(); } }, '조정 초기화')));
      } else {
        panel.replaceChildren(h('div', { class: 'imged-chips' }, ...FILTERS.map(([id, name, adj, fx]) =>
          h('button', { type: 'button', class: 'chip-btn' + (st.filter === id ? ' on' : ''), onClick() { st.filter = id; st.adj = { ...ZERO(), ...adj }; st.fxMode = fx; schedulePaint(); drawPanel(); } }, name))));
      }
    }

    // ── 끝내기 ──
    let done = false;
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(null); } };
    function close(result) {
      if (done) return;
      done = true;
      ro.disconnect(); cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      root.remove();
      if (!document.querySelector('.modal, .imged')) document.body.classList.remove('modal-open');
      bmp.close?.();
      resolve(result);
    }
    async function finish() {
      okBtn.disabled = true; okBtn.textContent = '처리 중…';
      try {
        const { tw, th } = dims();
        const c = st.crop;
        const sx = Math.round(c.x * tw), sy = Math.round(c.y * th);
        const sw = Math.max(1, Math.min(tw - sx, Math.round(c.w * tw))), sh = Math.max(1, Math.min(th - sy, Math.round(c.h * th)));
        const k = Math.min(1, outMax / Math.max(sw, sh));
        const ow = Math.max(1, Math.round(sw * k)), oh = Math.max(1, Math.round(sh * k));
        const cv = document.createElement('canvas');
        const g = drawRegion(cv, sx, sy, sw, sh, ow, oh);
        const a = st.adj;
        if (a.brightness || a.contrast || a.saturation || a.warmth || st.fxMode !== 'none') g.putImageData(applyAdjust(g.getImageData(0, 0, ow, oh), a, st.fxMode), 0, 0);
        let blob = await new Promise((r) => cv.toBlob(r, keepPng ? 'image/png' : 'image/webp', 0.8));
        if (!blob) throw new Error('이미지를 만들지 못했어요.');
        if (!keepPng && blob.type !== 'image/webp') blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.8)); // 사파리 등
        blob = await stripMeta(blob); // 인코더가 넣은 ICC 등도 잘라 내요
        const left = await scanMeta(blob);
        if (left.length) throw new Error(`메타데이터(${left.join(', ')})를 지우지 못해 올리지 않았어요.`);
        close(blob);
      } catch (e) {
        console.error(e);
        toast(e.message || '사진을 처리하지 못했어요.', 4200);
        okBtn.disabled = false; okBtn.textContent = '완료';
      }
    }

    // ── 시작 ──
    document.body.append(root);
    document.body.classList.add('modal-open');
    document.addEventListener('keydown', onKey);
    ro.observe(stage);
    drawTabs(); drawPanel();
    renderBase();
    if (avatar) { fitRatio(); paintCrop(); }
    setTimeout(() => okBtn.focus({ preventScroll: true }), 0);
  });
}
