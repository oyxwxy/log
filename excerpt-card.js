// 발췌 이미지 — 글에서 고른 문장을 글 모양(스킨)별 카드 이미지(PNG)로 저장해요.
// 외부 라이브러리 없이 캔버스로 직접 그려서, 자간·행간·장평·배경 투명도·블러를 바로 조절할 수 있어요.
// (캔버스라서 글 화면의 CSS와는 따로 그려요. 스킨 모양을 바꾸면 renderCard 의 skin 별 부분도 같이 손봐 주세요.)
import { h, toast, storage, formatDate, loadBitmap } from './util.js';
import { SKINS, skinOf } from './skins.js';
import { ICON } from './ascii-art.js';

const BASE_W = 540; // 카드 기준 너비(css px). 저장할 때 배율(1~3배)만큼 곱해져요
const MAX_CHARS = 1200;
const STORE_KEY = 'loog.xc';
const F_UI = `Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;
const F_DISPLAY = `GmarketSans, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif`;
const F_MONO = `DungGeunMo, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', monospace`;

const DEFAULTS = {
  size: 20, ls: 0, lh: 170, sx: 100, align: 'left', ratio: 'auto',
  backdrop: 'none', backColor: '#d9efe4', opacity: 100, blur: 0, scope: 'card', tblur: 0,
  showTitle: true, showMeta: true, res: 2,
};
const RANGE = {
  size: [12, 40, 1], ls: [-5, 30, 1], lh: [110, 260, 5], sx: [60, 140, 1],
  opacity: [0, 100, 1], blur: [0, 40, 1], tblur: [0, 8, 0.5],
};
const RATIOS = { auto: 0, '1:1': 1, '4:5': 1.25, '9:16': 16 / 9 };

// ───────────── 작은 도구들 ─────────────
const hexRgb = (c) => {
  c = String(c).replace('#', '');
  if (c.length === 3) c = [...c].map((x) => x + x).join('');
  const n = parseInt(c, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** a 색 pct% + b 색 (css color-mix 와 같은 뜻) */
const mix = (a, pct, b) => {
  const A = hexRgb(a), B = hexRgb(b), t = pct / 100;
  return `rgb(${A.map((v, i) => Math.round(v * t + B[i] * (1 - t))).join(',')})`;
};
const rgba = (c, a) => `rgba(${hexRgb(c).join(',')},${a})`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const newCanvas = (w, hgt) => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; return c; };

/** 글자 폭 측정(글자별 캐시) */
function measurer(mc, font) {
  const cache = new Map();
  return (ch) => {
    let w = cache.get(ch);
    if (w == null) { mc.font = font; w = mc.measureText(ch).width; cache.set(ch, w); }
    return w;
  };
}

/** 줄바꿈 — 낱말(띄어쓰기) 단위로 넘기고, 한 줄보다 긴 낱말만 글자 단위로 끊어요 */
function wrapLines(text, maxW, adv) {
  const W = (s) => { let a = 0; for (const ch of s) a += adv(ch); return a; };
  const out = [];
  const paras = String(text).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').split('\n');
  for (const p of paras) {
    if (!p.trim()) { out.push({ t: '', blank: true }); continue; }
    let line = '', lw = 0;
    const breakWord = (tok) => {
      for (const ch of tok) {
        const cw = adv(ch);
        if (lw + cw > maxW && line) { out.push({ t: line.trimEnd() }); line = ''; lw = 0; }
        line += ch; lw += cw;
      }
    };
    for (const tok of p.split(/(\s+)/)) {
      if (!tok) continue;
      const tw = W(tok), isSpace = /^\s+$/.test(tok);
      if (lw + tw <= maxW) { line += tok; lw += tw; continue; }
      if (isSpace) { if (line) out.push({ t: line.trimEnd() }); line = ''; lw = 0; continue; }
      if (line) { out.push({ t: line.trimEnd() }); line = ''; lw = 0; }
      if (tw <= maxW) { line = tok; lw = tw; } else breakWord(tok);
    }
    if (line) out.push({ t: line.trimEnd() });
  }
  while (out.length && out[out.length - 1].blank) out.pop();
  return out;
}

/** 둥근 모서리 사각형 한 칸(경로만 추가) */
function rr(g, x, y, w, hh, r) {
  r = Math.min(r, w / 2, hh / 2);
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + hh - r); g.arcTo(x + w, y + hh, x + w - r, y + hh, r);
  g.lineTo(x + r, y + hh); g.arcTo(x, y + hh, x, y + hh - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
}
/** 카드 모양 경로. cut > 0 이면 오른쪽 위 모서리를 접어요(종이학) */
function cardPath(g, x, y, w, hh, r, cut = 0) {
  g.beginPath();
  g.moveTo(x + r, y);
  if (cut) { g.lineTo(x + w - cut, y); g.lineTo(x + w, y + cut); } else { g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r); }
  g.lineTo(x + w, y + hh - r); g.arcTo(x + w, y + hh, x + w - r, y + hh, r);
  g.lineTo(x + r, y + hh); g.arcTo(x, y + hh, x, y + hh - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r); g.closePath();
}

/** 블러 — ctx.filter 가 되면 그걸 쓰고, 안 되는 브라우저(사파리 등)는 줄였다 키우는 방식으로 흉내내요 */
function blurred(src, px) {
  const out = newCanvas(src.width, src.height);
  const g = out.getContext('2d');
  if (px <= 0.2) { g.drawImage(src, 0, 0); return out; }
  if (typeof g.filter === 'string') {
    g.filter = `blur(${px}px)`;
    g.drawImage(src, 0, 0);
    g.filter = 'none';
    return out;
  }
  let cur = src, f = Math.max(1, px / 1.6);
  while (f > 1) {
    const step = Math.min(2, f);
    const sm = newCanvas(Math.max(1, Math.round(cur.width / step)), Math.max(1, Math.round(cur.height / step)));
    const sg = sm.getContext('2d');
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(cur, 0, 0, sm.width, sm.height);
    cur = sm; f /= step;
  }
  g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, out.width, out.height);
  return out;
}

/** 사진을 칸에 꽉 차게(cover) 그려요 */
function coverDraw(g, img, W, H) {
  const iw = img.width, ih = img.height, k = Math.max(W / iw, H / ih);
  g.drawImage(img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k);
}

async function ensureFonts(sample) {
  const s = String(sample || '가나다').slice(0, 200) || '가';
  try {
    await Promise.all([`400 20px Pretendard`, `700 20px GmarketSans`, `400 14px DungGeunMo`].map((f) => document.fonts.load(f, s)));
    await document.fonts.ready;
  } catch (e) { /* 글꼴을 못 불러도 대체 글꼴로 그려요 */ }
}

/** 글자 한 줄 그리기 — 자간(ls px)과 장평(sx 배)을 글자마다 적용해요 */
function drawItem(g, it) {
  g.font = it.font;
  g.fillStyle = it.color;
  g.textBaseline = 'middle';
  g.save();
  g.translate(it.x, it.y + it.h / 2 + 0.5);
  if (it.sx === 1 && it.ls === 0) g.fillText(it.t, 0, 0);
  else {
    g.scale(it.sx, 1);
    let cx = 0;
    for (const ch of it.t) { g.fillText(ch, cx, 0); cx += it.m(ch) + it.ls / it.sx; }
  }
  g.restore();
}

// ───────────── 카드 그리기 ─────────────
/**
 * o: 설정(+ text, skin, accent), meta: {title, author, date}, photo: 뒷배경 사진(캔버스) 또는 null, S: 배율
 * 반환: 다 그려진 <canvas>
 */
export async function renderCard(o, meta, photo, S) {
  await ensureFonts(o.text + meta.title);
  const skin = o.skin, dark = skin === 'terminal', acc = o.accent || '#1fd17f';
  const hasBd = o.backdrop !== 'none';
  const M = hasBd ? 40 : 24;               // 카드 둘레 여백(뒷배경이 보이는 폭 / 그림자·장식 자리)
  const CW = BASE_W - M * 2, P = 28, innerW = CW - P * 2;
  const ink = dark ? '#d9f5e8' : '#111513', ink2 = dark ? '#7aa896' : '#5b6360';
  const mc = newCanvas(2, 2).getContext('2d');
  const x0 = M + P;
  const items = [];

  const mk = (t, x, y, hh, font, color, m, sx = 1, ls = 0, group = 'misc') => {
    let w = 0, n = 0;
    for (const ch of t) { w += m(ch) * sx; n++; }
    w += ls * Math.max(0, n - 1);
    return { t, x, y, h: hh, font, color, m, sx, ls, w, group };
  };

  // 본문 줄바꿈
  const bodyFont = `400 ${o.size}px ${dark ? F_MONO : F_UI}`;
  const mBody = measurer(mc, bodyFont);
  const sx = o.sx / 100, ls = (o.ls / 100) * o.size, lhPx = (o.size * o.lh) / 100;
  const lines = wrapLines(o.text.trim(), innerW, (ch) => mBody(ch) * sx + ls);

  // 오른쪽 위 ASCII 아이콘 (글 화면과 같은 것)
  const icon = ICON[skin] || ICON.sticky;
  const iconFont = `400 8px ${F_MONO}`;
  mc.font = iconFont;
  const iconW = Math.max(0, ...icon.map((l) => mc.measureText(l).width)), iconH = icon.length * 8.5;

  // 제목
  const titleFont = `700 19px ${F_DISPLAY}`;
  const mTitle = measurer(mc, titleFont);
  const titleLines = o.showTitle && meta.title
    ? wrapLines(meta.title, innerW - iconW - 16, (ch) => mTitle(ch)).map((l) => l.t).slice(0, 3) : [];
  const titleH = titleLines.length * 26;

  // ── 세로 배치 (카드 위쪽 = 0) ──
  let y = P + (dark ? 30 : 0);
  const headY = y;
  y += Math.max(titleH, iconH) + 14;
  const titleW = Math.max(0, ...titleLines.map((t) => mk(t, 0, 0, 0, titleFont, '', mTitle).w));
  titleLines.forEach((t, i) => items.push(mk(t, x0, headY + i * 26, 26, titleFont, skin === 'dial' ? '#ffffff' : ink, mTitle, 1, 0, 'title')));

  if (dark) {
    const f = `400 14px ${F_MONO}`;
    items.push(mk('$ cat excerpt.txt', x0, y, 22, f, acc, measurer(mc, f), 1, 0, 'misc'));
    y += 28;
  }
  for (const l of lines) {
    if (l.blank) { y += lhPx * 0.55; continue; }
    const it = mk(l.t, x0, y, lhPx, bodyFont, ink, mBody, sx, ls, 'body');
    if (o.align === 'center') it.x = x0 + (innerW - it.w) / 2;
    items.push(it);
    y += lhPx;
  }
  let footY = 0;
  if (o.showMeta) {
    y += 16; footY = y;
    const f = `400 13px ${F_MONO}`;
    items.push(mk(`${meta.author}  ·  ${meta.date}`, x0, y, 18, f, ink2, measurer(mc, f), 1, 0, 'meta'));
    y += 18;
  }
  const cardH = Math.ceil(y + P);

  // 캔버스 크기 (비율을 정하면 그 높이까지 카드를 가운데에 놓아요)
  const H = Math.ceil(Math.max(cardH + M * 2, BASE_W * (RATIOS[o.ratio] || 0)));
  S = Math.min(S, 16000 / H);
  const cardY = Math.round((H - cardH) / 2);
  const cv = newCanvas(Math.round(BASE_W * S), Math.round(H * S));
  const c = cv.getContext('2d');

  // 글자 줄 단위 영역(‘글자 줄만’ 범위일 때 이 영역만 카드가 돼요)
  const bands = items.filter((it) => it.t.trim()).map((it) => ({ x: it.x - 8, y: it.y + 1, w: it.w + 16, h: it.h - 2 }));
  const region = (g) => {
    if (o.scope === 'text') { g.beginPath(); bands.forEach((b) => rr(g, b.x, b.y, b.w, b.h, 6)); }
    else cardPath(g, M, 0, CW, cardH, 18, skin === 'paper' ? 28 : 0);
  };
  const cardMode = o.scope === 'card';

  // 1) 뒷배경 (블러가 가장자리에서 흐려지지 않게 바깥으로 넉넉히 그린 뒤 가운데만 써요)
  let bd = null, pad = 0;
  if (hasBd) {
    pad = Math.ceil(o.blur * S * 3);
    bd = newCanvas(cv.width + pad * 2, cv.height + pad * 2);
    const b = bd.getContext('2d');
    if (o.backdrop === 'photo' && photo) coverDraw(b, photo, bd.width, bd.height);
    else { b.fillStyle = o.backColor; b.fillRect(0, 0, bd.width, bd.height); }
    c.drawImage(bd, -pad, -pad);
  }
  c.setTransform(S, 0, 0, S, 0, cardY * S);

  // 2) 카드 뒤 블러(뒷배경이 있을 때만 보여요)
  if (bd && o.blur > 0) {
    const bl = blurred(bd, o.blur * S);
    c.save(); region(c); c.clip();
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bl, -pad, -pad);
    c.restore();
  }

  // 3) 카드 바탕 (투명도는 바탕·무늬에만 적용, 글자와 장식은 그대로)
  const base = skin === 'sticky' ? mix(acc, 8, '#ffffff') : dark ? '#0f1713' : '#ffffff';
  c.save();
  c.globalAlpha = o.opacity / 100;
  if (cardMode && o.opacity >= 80) { c.shadowColor = 'rgba(17,21,19,0.22)'; c.shadowBlur = 26; c.shadowOffsetY = 10; }
  c.fillStyle = base; region(c); c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  if (skin === 'map') {
    c.save(); region(c); c.clip();
    c.strokeStyle = 'rgba(17,21,19,0.07)'; c.lineWidth = 1; c.beginPath();
    for (let gx = M; gx <= M + CW; gx += 26) { c.moveTo(gx + 0.5, 0); c.lineTo(gx + 0.5, cardH); }
    for (let gy = 0; gy <= cardH; gy += 26) { c.moveTo(M, gy + 0.5); c.lineTo(M + CW, gy + 0.5); }
    c.stroke(); c.restore();
  }
  c.restore();
  if (cardMode) {
    c.save(); c.globalAlpha = Math.max(o.opacity / 100, 0.35);
    c.strokeStyle = dark ? 'rgba(255,255,255,0.1)' : 'rgba(17,21,19,0.1)'; c.lineWidth = 1; region(c); c.stroke();
    c.restore();
  }

  // 4) 모양별 장식 (글자 뒤)
  if (cardMode) {
    if (skin === 'sticky') { // 마스킹 테이프
      c.save(); c.translate(M + CW / 2, 0); c.rotate(-0.03);
      c.fillStyle = rgba(acc, 0.38); rr(c, -37, -10, 74, 20, 2); c.fill(); c.restore();
    } else if (skin === 'paper') { // 접힌 모서리
      const k = 28, rx = M + CW;
      c.save(); c.shadowColor = 'rgba(0,0,0,0.22)'; c.shadowBlur = 7; c.shadowOffsetX = -2; c.shadowOffsetY = 2;
      c.fillStyle = mix(acc, 28, '#e8ece9'); c.beginPath(); c.moveTo(rx - k, 0); c.lineTo(rx, k); c.lineTo(rx - k, k); c.closePath(); c.fill(); c.restore();
    } else if (skin === 'dial') { // 다이얼 구멍 같은 점선 테두리 + 오려붙인 제목
      c.save(); c.strokeStyle = '#c9d3ce'; c.lineWidth = 4; c.lineCap = 'round'; c.setLineDash([0.1, 8]);
      rr(c, M + 7, 7, CW - 14, cardH - 14, 14); c.stroke(); c.restore();
      if (titleLines.length) {
        c.save(); c.translate(x0 - 10, headY - 5); c.rotate(-0.012);
        c.fillStyle = '#111513'; c.fillRect(0, 0, titleW + 22, titleH + 10); c.restore();
      }
    } else if (skin === 'slot') { // 기계 프레임 + 레버
      c.save(); c.lineWidth = 3; c.strokeStyle = acc; cardPath(c, M, 0, CW, cardH, 18); c.stroke();
      c.lineWidth = 1; c.strokeStyle = rgba(acc, 0.4); rr(c, M + 7, 7, CW - 14, cardH - 14, 12); c.stroke();
      const lx = M + CW, ly = 86;
      c.lineWidth = 5; c.lineCap = 'round'; c.strokeStyle = '#c9d3ce';
      c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 12, ly); c.lineTo(lx + 12, ly - 42); c.stroke();
      c.fillStyle = '#ff4f9a'; c.beginPath(); c.arc(lx + 12, ly - 46, 7.5, 0, Math.PI * 2); c.fill(); c.restore();
    } else if (dark) { // 터미널 제목줄
      c.save(); c.fillStyle = 'rgba(255,255,255,0.04)'; c.beginPath(); c.moveTo(M, 30); c.lineTo(M, 18); c.arcTo(M, 0, M + 18, 0, 18);
      c.lineTo(M + CW - 18, 0); c.arcTo(M + CW, 0, M + CW, 18, 18); c.lineTo(M + CW, 30); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(M, 30, CW, 1);
      ['#ff4f9a', '#ffd23f', acc].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(M + 20 + i * 16, 15, 4.5, 0, Math.PI * 2); c.fill(); });
      c.restore();
    }
  }

  // 5) 글자 — 제목·출처는 또렷하게, 본문은 ‘글자 블러’만큼 흐리게
  items.filter((i) => i.group !== 'body').forEach((i) => drawItem(c, i));
  const bodyItems = items.filter((i) => i.group === 'body');
  if (o.tblur > 0) {
    const tc = newCanvas(cv.width, cv.height), g = tc.getContext('2d');
    g.setTransform(S, 0, 0, S, 0, cardY * S);
    bodyItems.forEach((i) => drawItem(g, i));
    const tb = blurred(tc, o.tblur * S);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(tb, 0, 0); c.restore();
  } else bodyItems.forEach((i) => drawItem(c, i));

  // 6) 오른쪽 위 ASCII 아이콘 + 아래쪽 장식
  c.save();
  c.font = iconFont; c.fillStyle = acc; c.textBaseline = 'top';
  const ix = M + CW - P - iconW - (skin === 'paper' ? 14 : 0), iy = P + (dark ? 30 : 0);
  icon.forEach((l, i) => c.fillText(l, ix, iy + i * 8.5));
  c.restore();

  if (o.showMeta) {
    const fy = footY + 9;
    c.save(); c.fillStyle = acc; c.strokeStyle = acc;
    if (skin === 'map') { // 경로 점선 + 핀
      c.globalAlpha = 0.7; c.setLineDash([4, 4]); c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x0 + 14, footY - 9); c.lineTo(x0 + innerW, footY - 9); c.stroke(); c.setLineDash([]);
      c.globalAlpha = 1; c.beginPath(); c.arc(x0 + 5, footY - 9, 5, 0, Math.PI * 2); c.fill();
      const cx = x0 + innerW - 8, cy = fy; c.lineWidth = 1.5; // ⌖
      c.beginPath(); c.arc(cx, cy, 5, 0, Math.PI * 2); c.moveTo(cx - 9, cy); c.lineTo(cx + 9, cy); c.moveTo(cx, cy - 9); c.lineTo(cx, cy + 9); c.stroke();
    } else if (skin === 'slot') {
      c.font = `400 13px ${F_MONO}`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('♥ ♥ ♥', x0 + innerW, fy);
    } else if (dark) {
      c.fillRect(x0 + innerW - 9, fy - 7, 9, 14);
    }
    c.restore();
  }
  return cv;
}

// ───────────── 설정 저장/불러오기 ─────────────
const PERSIST = ['size', 'ls', 'lh', 'sx', 'align', 'ratio', 'backdrop', 'backColor', 'opacity', 'blur', 'scope', 'tblur', 'showTitle', 'showMeta', 'res'];
function loadSaved() {
  let raw = {};
  try { raw = JSON.parse(storage.get(STORE_KEY) || '{}') || {}; } catch (e) { raw = {}; }
  const o = { ...DEFAULTS };
  for (const k of PERSIST) {
    if (!(k in raw)) continue;
    if (RANGE[k]) { const v = Number(raw[k]); if (Number.isFinite(v)) o[k] = clamp(v, RANGE[k][0], RANGE[k][1]); }
    else if (typeof raw[k] === typeof DEFAULTS[k]) o[k] = raw[k];
  }
  if (!(o.ratio in RATIOS)) o.ratio = 'auto';
  if (o.backdrop === 'photo') o.backdrop = 'color'; // 사진은 저장하지 않아요
  if (![1, 2, 3].includes(o.res)) o.res = 2;
  if (!/^#[0-9a-f]{6}$/i.test(o.backColor)) o.backColor = DEFAULTS.backColor;
  return o;
}
const saveSettings = (o) => storage.set(STORE_KEY, JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, o[k]]))));

// ───────────── 팝업(미리보기 + 조절) ─────────────
let openDialog = null;

export function openExcerptDialog({ post, text }) {
  openDialog?.close();
  const o = {
    ...loadSaved(),
    text: String(text || '').replace(/\r/g, '').trim().slice(0, MAX_CHARS),
    skin: skinOf(post.skin).id,
    accent: /^#[0-9a-f]{6}$/i.test(post.accent || '') ? post.accent : '#1fd17f',
  };
  const meta = {
    title: post.title || '',
    author: post.anonymous ? '익명' : post.authorName || 'anonymous',
    date: post.createdAt ? formatDate(post.createdAt, false) : '',
  };
  let photo = null, token = 0, raf = 0, closed = false;

  // 미리보기
  const stage = h('div', { class: 'xc-stage' });
  const hint = h('p', { class: 'xc-hint hint' });
  const paint = async () => {
    const my = ++token;
    let cv;
    try { cv = await renderCard(o, meta, photo, 1.5); } catch (e) { console.error(e); return; }
    if (my !== token || closed) return;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '발췌 이미지 미리보기');
    stage.replaceChildren(cv);
    hint.textContent = o.backdrop === 'none' && o.blur > 0 ? '뒷배경이 없어서 배경 블러는 보이지 않아요. 아래에서 단색이나 사진을 골라 보세요.' : '';
  };
  const change = () => { saveSettings(o); cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };

  // 조절 부품들
  const sec = (title, ...kids) => h('section', { class: 'xc-sec' }, h('h3', {}, title), ...kids);
  const seg = (label, key, opts, after) => {
    const box = h('div', { class: 'seg wrap xc-seg', role: 'radiogroup', 'aria-label': label });
    const draw = () => box.replaceChildren(...opts.map(([v, name]) =>
      h('button', { type: 'button', class: o[key] === v ? 'on' : '', role: 'radio', 'aria-checked': String(o[key] === v),
        onClick() { o[key] = v; draw(); after?.(v); change(); } }, name)));
    draw();
    return box;
  };
  const slider = (label, key, fmt) => {
    const [min, max, step] = RANGE[key];
    const out = h('output', {}, fmt(o[key]));
    const inp = h('input', { type: 'range', min, max, step, value: o[key], 'aria-label': label,
      onInput() { o[key] = Number(inp.value); out.textContent = fmt(o[key]); change(); } });
    const reset = h('button', { type: 'button', class: 'xc-reset', title: '기본값으로', 'aria-label': `${label} 기본값으로`,
      onClick() { o[key] = DEFAULTS[key]; inp.value = o[key]; out.textContent = fmt(o[key]); change(); } }, '↺');
    return h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, label), inp, out, reset);
  };
  const toggle = (label, key) => {
    const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': label });
    const paintSw = () => { sw.classList.toggle('on', !!o[key]); sw.setAttribute('aria-checked', String(!!o[key])); };
    sw.addEventListener('click', () => { o[key] = !o[key]; paintSw(); change(); });
    paintSw();
    return h('div', { class: 'xc-row xc-sw' }, h('span', { class: 'xc-l' }, label), sw);
  };

  // 글
  const ta = h('textarea', { rows: 5, maxlength: MAX_CHARS, 'aria-label': '발췌할 글', placeholder: '글에서 문장을 드래그해서 고르면 여기에 들어와요',
    onInput() { o.text = ta.value; count.textContent = `${ta.value.length}/${MAX_CHARS}`; change(); } });
  ta.value = o.text;
  const count = h('small', { class: 'xc-count' }, `${o.text.length}/${MAX_CHARS}`);

  // 모양(스킨) · 색
  const skinChips = h('div', { class: 'skin-chips', role: 'radiogroup', 'aria-label': '카드 모양' });
  const drawChips = () => skinChips.replaceChildren(...SKINS.map((k) =>
    h('button', { type: 'button', class: 'chip-btn' + (o.skin === k.id ? ' on' : ''), role: 'radio', 'aria-checked': String(o.skin === k.id),
      onClick() { o.skin = k.id; drawChips(); change(); } }, `${k.glyph} ${k.name}`)));
  drawChips();
  const colorIn = h('input', { type: 'color', class: 'xc-color', value: o.accent, 'aria-label': '포인트 색',
    onInput() { o.accent = colorIn.value; change(); } });
  const dot = (col, name) => h('button', { type: 'button', class: 'xc-dot', style: { background: col }, title: name, 'aria-label': name,
    onClick() { o.accent = col; colorIn.value = col; change(); } });
  const colorRow = h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '포인트 색'), dot('#1fd17f', '초록'), dot('#ff4f9a', '핑크'), colorIn);

  // 배경
  const backColorIn = h('input', { type: 'color', class: 'xc-color', value: o.backColor, 'aria-label': '뒷배경 색',
    onInput() { o.backColor = backColorIn.value; change(); } });
  const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': '뒷배경 사진',
    async onChange() {
      const f = fileIn.files?.[0];
      if (!f) return;
      try {
        const bmp = await loadBitmap(f), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
        const cvs = newCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
        cvs.getContext('2d').drawImage(bmp, 0, 0, cvs.width, cvs.height);
        photo = cvs; o.backdrop = 'photo'; drawBackdropSeg(); syncBack(); change();
      } catch (e) { toast('사진을 열지 못했어요.'); }
      fileIn.value = '';
    } });
  const pickBtn = h('button', { type: 'button', class: 'btn ghost xc-pick', onClick: () => fileIn.click() }, '사진 고르기');
  const syncBack = () => { backColorIn.hidden = o.backdrop !== 'color'; pickBtn.hidden = o.backdrop !== 'photo'; };
  const backdropSeg = h('div', { class: 'seg wrap xc-seg', role: 'radiogroup', 'aria-label': '뒷배경' });
  const drawBackdropSeg = () => backdropSeg.replaceChildren(...[['none', '투명'], ['color', '단색'], ['photo', '사진']].map(([v, name]) =>
    h('button', { type: 'button', class: o.backdrop === v ? 'on' : '', role: 'radio', 'aria-checked': String(o.backdrop === v),
      onClick() {
        o.backdrop = v; drawBackdropSeg(); syncBack();
        if (v === 'photo' && !photo) fileIn.click(); else change();
      } }, name)));
  drawBackdropSeg(); syncBack();

  const pct = (v) => `${v}%`, px = (v) => `${v}px`;
  const controls = h('div', { class: 'xc-controls' },
    sec('글', ta, count, toggle('제목 넣기', 'showTitle'), toggle('이름 · 날짜 넣기', 'showMeta')),
    sec('모양', skinChips, colorRow,
      h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '정렬'), seg('정렬', 'align', [['left', '왼쪽'], ['center', '가운데']])),
      h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '비율'), seg('비율', 'ratio', [['auto', '자동'], ['1:1', '1:1'], ['4:5', '4:5'], ['9:16', '9:16']]))),
    sec('글자',
      slider('크기', 'size', px),
      slider('자간', 'ls', (v) => `${v}%`),
      slider('행간', 'lh', pct),
      slider('장평', 'sx', pct),
      slider('글자 블러', 'tblur', px)),
    sec('배경',
      h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '뒷배경'), backdropSeg, backColorIn, pickBtn, fileIn),
      slider('카드 투명도', 'opacity', pct),
      slider('배경 블러', 'blur', px),
      h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '블러 범위'), seg('블러 범위', 'scope', [['card', '카드 전체'], ['text', '글자 줄만']])),
      h('small', { class: 'hint' }, '투명도와 배경 블러는 뒷배경(단색·사진) 위에서 보여요. “글자 줄만”은 글자가 놓인 줄에만 카드 바탕과 블러가 깔려요.')),
    sec('저장',
      h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, '크기'), seg('저장 크기', 'res', [[1, '작게'], [2, '보통'], [3, '크게']]))));

  // 저장 · 복사 · 공유
  const exportBlob = async () => {
    const cv = await renderCard(o, meta, photo, o.res);
    return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
  };
  const fileName = () => `loog-${post.id || 'excerpt'}-${o.skin}.png`;
  const busy = (btn, fn) => async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await fn(); } catch (e) { console.error(e); toast('이미지를 만들지 못했어요.'); }
    btn.disabled = false;
  };
  const saveBtn = h('button', { type: 'button', class: 'btn' }, 'PNG 저장');
  saveBtn.addEventListener('click', busy(saveBtn, async () => {
    const blob = await exportBlob(), url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: fileName() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('이미지를 저장했어요');
  }));
  const copyBtn = h('button', { type: 'button', class: 'btn ghost' }, '이미지 복사');
  copyBtn.addEventListener('click', busy(copyBtn, async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') { toast('이 브라우저는 이미지 복사를 지원하지 않아요. 저장을 써 주세요.'); return; }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportBlob() })]);
    toast('이미지를 복사했어요');
  }));
  const canShare = !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  const shareBtn = canShare ? h('button', { type: 'button', class: 'btn ghost' }, '공유') : null;
  shareBtn?.addEventListener('click', busy(shareBtn, async () => {
    const blob = await exportBlob();
    try { await navigator.share({ files: [new File([blob], fileName(), { type: 'image/png' })] }); } catch (e) { if (e?.name !== 'AbortError') throw e; }
  }));

  // 팝업 틀
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    if (closed) return;
    closed = true; token++;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('modal-open');
    modal.remove();
    if (openDialog?.close === close) openDialog = null;
  }
  const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, h('i', {}, '▣'), '발췌 이미지'),
    h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: close }, '✕'));
  const left = h('div', { class: 'xc-left' }, stage, hint, h('div', { class: 'xc-actions' }, saveBtn, copyBtn, shareBtn));
  const card = h('div', { class: 'modal-card xc-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': '발췌 이미지 만들기' },
    head, h('div', { class: 'xc-body' }, left, controls));
  const modal = h('div', { class: 'modal xc-modal', onClick(e) { if (e.target === modal) close(); } }, card);
  document.body.append(modal);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
  openDialog = { close };
  paint();
  return { close };
}

// ───────────── 글 화면에 붙이기 (글에서 드래그 → 떠오르는 버튼) ─────────────
export function attachExcerpt({ bodyEl, post }) {
  const btn = h('button', { type: 'button', class: 'xc-float', hidden: true }, '▣ 발췌 이미지');
  document.body.append(btn);
  let text = '', timer = 0;

  const read = () => {
    if (bodyEl.querySelector('.lock-box')) return null; // 비밀번호를 풀기 전에는 발췌할 수 없어요
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!bodyEl.contains(r.commonAncestorContainer)) return null;
    const t = sel.toString().trim();
    return t.length >= 2 ? { t, r } : null;
  };
  const update = () => {
    const v = read();
    if (!v) { btn.hidden = true; return; }
    text = v.t;
    const rect = v.r.getBoundingClientRect(), coarse = window.matchMedia?.('(pointer: coarse)').matches;
    btn.hidden = false;
    const w = btn.offsetWidth || 120;
    let top = coarse ? rect.bottom + 12 : rect.top - 46;
    if (top < 8) top = rect.bottom + 10;
    btn.style.top = `${clamp(top, 8, window.innerHeight - 52)}px`;
    btn.style.left = `${clamp(rect.left + rect.width / 2 - w / 2, 8, window.innerWidth - w - 8)}px`;
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(update, 90); };
  const onScroll = () => { if (!btn.hidden) later(); };
  document.addEventListener('selectionchange', later);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  btn.addEventListener('mousedown', (e) => e.preventDefault()); // 눌러도 선택이 풀리지 않게
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    const t = text;
    btn.hidden = true;
    window.getSelection?.()?.removeAllRanges();
    openExcerptDialog({ post, text: t });
  });

  return {
    /** 아래 ‘발췌 이미지’ 버튼 — 고른 글이 있으면 그걸, 없으면 글 첫머리로 시작해요(팝업에서 고칠 수 있어요) */
    openFromButton() {
      if (bodyEl.querySelector('.lock-box')) { toast('비밀번호를 풀어야 발췌할 수 있어요.'); return; }
      const v = read();
      const t = v ? v.t : (bodyEl.innerText || '').trim().replace(/\n{3,}/g, '\n\n').slice(0, 160);
      if (!t) { toast('발췌할 글이 없어요.'); return; }
      openExcerptDialog({ post, text: t });
    },
    destroy() {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', later);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      btn.remove();
      openDialog?.close();
    },
  };
}
