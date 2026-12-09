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
const F_TYPE = `'Courier New', Courier, DungGeunMo, Pretendard, 'Malgun Gothic', monospace`;

/** 윈도우 95 식 입체 테두리(바깥 a=[밝은색, 어두운색], 안쪽 b) */
function bevel(g, x, y, w, hh, a, b) {
  g.fillStyle = a[0]; g.fillRect(x, y, w - 1, 1); g.fillRect(x, y, 1, hh - 1);
  g.fillStyle = a[1]; g.fillRect(x, y + hh - 1, w, 1); g.fillRect(x + w - 1, y, 1, hh);
  if (b) {
    g.fillStyle = b[0]; g.fillRect(x + 1, y + 1, w - 3, 1); g.fillRect(x + 1, y + 1, 1, hh - 3);
    g.fillStyle = b[1]; g.fillRect(x + 1, y + hh - 2, w - 2, 1); g.fillRect(x + w - 2, y + 1, 1, hh - 2);
  }
}

/**
 * o: 설정(+ text, skin, accent), meta: {title, author, date}, photo: 뒷배경 사진(캔버스) 또는 null, S: 배율
 * 반환: 다 그려진 <canvas>
 * 좌표는 모두 css px(너비 540 기준) — 카드 위쪽이 y=0 이에요.
 */
export async function renderCard(o, meta, photo, S) {
  await ensureFonts(o.text + meta.title);
  const skin = o.skin, dark = skin === 'terminal', acc = o.accent || '#1fd17f';
  const hasBd = o.backdrop !== 'none';
  const M = hasBd ? 40 : 24;               // 카드 둘레 여백(뒷배경이 보이는 폭 / 그림자·장식 자리)
  const CW = BASE_W - M * 2;
  const mc = newCanvas(2, 2).getContext('2d');
  const items = [], rules = [];

  const mk = (t, x, y, hh, font, color, m, sx = 1, ls = 0, group = 'misc') => {
    let w = 0, n = 0;
    for (const ch of t) { w += m(ch) * sx; n++; }
    w += ls * Math.max(0, n - 1);
    return { t, x, y, h: hh, font, color, m, sx, ls, w, group };
  };

  // ── 모양별 기본값 ──
  const K = { r: 18, padL: 28, padR: 28, outTop: 0, outBottom: 0, base: '#ffffff', ink: '#111513', ink2: '#5b6360',
    bodyFam: F_UI, titleFam: F_DISPLAY, titleSize: 19, titleLH: 26, titleW: 700, icon: 'head', iconColor: acc };
  switch (skin) {
    case 'sticky': K.base = mix(acc, 8, '#ffffff'); break;
    case 'terminal': Object.assign(K, { base: '#0f1713', ink: '#d9f5e8', ink2: '#7aa896', bodyFam: F_MONO }); break;
    case 'win95': Object.assign(K, { base: '#c3c3c3', r: 0, padL: 24, padR: 24, bodyFam: F_MONO, titleFam: F_MONO, titleSize: 18 }); break;
    case 'pantone': Object.assign(K, { r: 3, padL: 30, padR: 30, titleFam: F_UI, titleSize: 26, titleLH: 31, titleW: 800, icon: 'block', iconColor: '#ffffff' }); break;
    case 'idcard': Object.assign(K, { base: '#e6e4de', r: 16, outTop: 46, titleSize: 20, titleLH: 27 }); break;
    case 'folder': Object.assign(K, { base: '#f3f1ec', r: 5, outTop: 16, outBottom: 14, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 16, titleLH: 24 }); break;
    case 'ticket': Object.assign(K, { base: '#ecebe3', r: 3, padL: 54, padR: 26, bodyFam: F_MONO, titleFam: F_MONO, titleSize: 20, titleLH: 28, titleW: 400 }); break;
    case 'messenger': Object.assign(K, { base: '#fffef0', r: 6, padL: 24, padR: 24, titleFam: F_UI, titleSize: 14, icon: 'none' }); break;
  }
  const { ink, ink2 } = K;
  const x0 = M + K.padL, innerW = CW - K.padL - K.padR;

  // ── 본문 줄바꿈 ──
  const bodyFont = `400 ${o.size}px ${K.bodyFam}`;
  const mBody = measurer(mc, bodyFont);
  const sx = o.sx / 100, ls = (o.ls / 100) * o.size, lhPx = (o.size * o.lh) / 100;
  const adv = (ch) => mBody(ch) * sx + ls;
  let lines;
  if (skin === 'messenger') { // 문단마다 “이름 : 말” 한 줄씩, 짝수 번째는 파란 글씨
    lines = [];
    o.text.trim().split(/\n+/).filter((s) => s.trim()).forEach((para, i) => {
      wrapLines(`${i % 2 ? '♡' : ''}${meta.author} : ${para.trim()}`, innerW, adv).forEach((l) => lines.push({ ...l, color: i % 2 ? '#2f6fe0' : ink }));
    });
  } else lines = wrapLines(o.text.trim(), innerW, adv);

  // ── 아이콘 · 제목 ──
  const icon = ICON[skin] || ICON.sticky;
  const iconFont = `400 8px ${F_MONO}`;
  mc.font = iconFont;
  const iconW = Math.max(0, ...icon.map((l) => mc.measureText(l).width)), iconH = icon.length * 8.5;
  const titleFont = `${K.titleW} ${K.titleSize}px ${K.titleFam}`;
  const mTitle = measurer(mc, titleFont);
  const showT = !!(o.showTitle && meta.title);
  const TLH = K.titleLH;
  const titleText = skin === 'ticket' ? meta.title.toUpperCase() : skin === 'folder' ? `To: ${meta.title}` : meta.title;
  const tls = skin === 'ticket' ? 2.8 : 0;
  const wrapTitle = (width, max = 3) => (showT ? wrapLines(titleText, width, (ch) => mTitle(ch) + tls).map((l) => l.t).slice(0, max) : []);
  const pushTitle = (ts, x, y, color, center = 0) => ts.forEach((t, i) => {
    const it = mk(t, x, y + i * TLH, TLH, titleFont, color, mTitle, 1, tls, 'title');
    if (center) it.x = x + (center - it.w) / 2;
    items.push(it);
  });
  const metaFont = `400 13px ${skin === 'folder' ? F_TYPE : F_MONO}`;
  const mMeta = measurer(mc, metaFont);
  const metaText = `${meta.author}  ·  ${meta.date}`;
  const D = {}; // 그릴 때 쓰는 모양별 자리값
  let y = 0, iconPos = null, footY = 0, cardH = 0;
  const bodyStart = (yy) => { y = yy; };

  // ── 세로 배치 (위 → 아래) : 머리 ──
  switch (skin) {
    case 'win95': {
      y = 50; iconPos = { x: M + CW - K.padR - iconW, y };
      const ts = wrapTitle(innerW - iconW - 16); pushTitle(ts, x0, y, ink);
      y += Math.max(ts.length * TLH, iconH) + 12; break;
    }
    case 'pantone': {
      D.block = { x: M + 28, y: 28, w: CW - 56, h: 112 };
      iconPos = { x: D.block.x + D.block.w - 14 - iconW, y: D.block.y + 14 };
      y = D.block.y + D.block.h + 22;
      const ts = wrapTitle(innerW); pushTitle(ts, x0, y, '#111513'); y += ts.length * TLH + 4;
      if (o.showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 18; }
      y += 14; break;
    }
    case 'idcard': {
      y = 34;
      const hf = `800 26px ${F_UI}`, mh = measurer(mc, hf);
      items.push(mk('MEMBER', x0, y, 26, hf, acc, mh, 1, 0, 'title'), mk('CARD', x0, y + 25, 26, hf, acc, mh, 1, 0, 'title'));
      iconPos = { x: M + CW - K.padR - iconW, y: y + 2 };
      y += 62;
      const labF = `400 10px ${F_MONO}`, mLab = measurer(mc, labF), valF = `700 15px ${F_UI}`, mVal = measurer(mc, valF);
      const row = (label, value, big) => {
        items.push(mk(label, x0, y, 14, labF, acc, mLab, 1, 1.2, 'misc')); y += 15;
        const ts = big ? wrapTitle(innerW, 2) : [value];
        ts.forEach((t) => { items.push(big ? mk(t, x0, y, TLH, titleFont, ink, mTitle, 1, 0, 'title') : mk(t, x0, y, 22, valF, ink, mVal, 1, 0, 'meta')); y += big ? TLH : 22; });
        rules.push({ x: x0, y: y + 1, w: innerW, c: 'rgba(17,21,19,0.35)' }); y += 12;
      };
      if (showT) row('NAME', '', true);
      if (o.showMeta) { row('BY', meta.author); row('SINCE', meta.date); }
      y += 4; break;
    }
    case 'folder': {
      y = 30;
      const nw = innerW - iconW - 18, ts = wrapTitle(nw - 24, 3);
      D.note = ts.length ? { x: x0 - 8, y: y - 8, w: nw, h: ts.length * TLH + 22 } : null;
      pushTitle(ts, x0 + 4, y + 2, '#111513');
      iconPos = { x: M + CW - K.padR - iconW, y: y };
      y += Math.max(D.note ? D.note.h - 8 : 0, iconH) + 18; break;
    }
    case 'ticket': {
      const tf = `400 11px ${F_MONO}`, mt = measurer(mc, tf);
      items.push(mk('LOOG RECORDS · ARCHIVE', x0, 14, 16, tf, ink, mt, 1, 2.4, 'misc'));
      iconPos = { x: M + CW - K.padR - iconW, y: 12 };
      y = 12 + iconH + 8; D.r1 = y; y += 12;
      const ts = wrapTitle(innerW, 3); pushTitle(ts, x0, y, ink, innerW); y += ts.length * TLH;
      if (o.showMeta) {
        const t = `ARTIST  ${meta.author.toUpperCase()}     DATE  ${meta.date}`;
        const it = mk(t, x0, y + 4, 18, metaFont, ink2, mMeta, 1, 0.6, 'meta'); it.x = x0 + (innerW - it.w) / 2; items.push(it); y += 24;
      }
      y += 10; D.r2 = y; y += 16; break;
    }
    case 'messenger': {
      y = 28 + 22; break;
    }
    default: { // 메모지 · 종이학 · 다이얼 · 지도 · 슬롯머신 · 터미널
      y = 28 + (dark ? 30 : 0);
      const headY = y;
      iconPos = { x: M + CW - K.padR - iconW - (skin === 'paper' ? 14 : 0), y };
      const ts = wrapTitle(innerW - iconW - 16);
      const titleH = ts.length * TLH;
      D.titleW = Math.max(0, ...ts.map((t) => mk(t, 0, 0, 0, titleFont, '', mTitle).w)); D.titleH = titleH; D.headY = headY; D.hasTitle = ts.length > 0;
      pushTitle(ts, x0, headY, skin === 'dial' ? '#ffffff' : ink);
      y += Math.max(titleH, iconH) + 14;
      if (dark) {
        const f = `400 14px ${F_MONO}`;
        items.push(mk('$ cat excerpt.txt', x0, y, 22, f, acc, measurer(mc, f), 1, 0, 'misc'));
        y += 28;
      }
    }
  }

  // ── 본문 ──
  for (const l of lines) {
    if (l.blank) { y += lhPx * 0.55; continue; }
    const it = mk(l.t, x0, y, lhPx, bodyFont, l.color || ink, mBody, sx, ls, 'body');
    if (o.align === 'center') it.x = x0 + (innerW - it.w) / 2;
    items.push(it);
    y += lhPx;
  }

  // ── 아래쪽(출처 · 장식 자리) ──
  switch (skin) {
    case 'win95': {
      y += 14; D.panel = { x: M + 8, y: 32, w: CW - 16, h: y - 32 }; y += 8;
      if (o.showMeta) { D.status = { x: M + 8, y, w: CW - 16, h: 22 }; items.push(mk(metaText, M + 14, y + 2, 18, metaFont, '#111513', mMeta, 1, 0, 'meta')); y += 22 + 8; }
      cardH = Math.ceil(y); break;
    }
    case 'pantone': cardH = Math.ceil(y + 14 + 14); break;
    case 'idcard': {
      y += 14; D.fr = y;
      const f = `400 9px ${F_MONO}`, mf = measurer(mc, f);
      wrapLines('THE HOLDER OF THIS CARD IS AN OFFICIAL MEMBER OF LOOG ARCHIVE', innerW - 64, (ch) => mf(ch) + 0.5).forEach((l, i) =>
        items.push(mk(l.t, x0, y + 8 + i * 13, 13, f, acc, mf, 1, 0.5, 'misc')));
      D.stamp = { x: x0 + innerW - 17, y: y + 26 }; y += 56; cardH = Math.ceil(y + 6); break;
    }
    case 'folder': {
      y += 26; footY = y;
      if (o.showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); }
      y += 40; cardH = Math.ceil(y); break;
    }
    case 'ticket': {
      y += 14; D.bar = { y, h: 24 }; y += 24 + 6;
      items.push(mk('NO. 1106  ·  LOOG ARCHIVE', x0, y, 14, `400 9px ${F_MONO}`, ink, measurer(mc, `400 9px ${F_MONO}`), 1, 2, 'misc'));
      y += 14; cardH = Math.ceil(y + 16); break;
    }
    case 'messenger': {
      y += 16; D.tool = { y, h: 28 }; y += 28;
      const tf = `400 12px ${F_UI}`;
      items.push(mk('배경화면      대화저장      닫기', x0, y - 28 + 5, 18, tf, '#4a4630', measurer(mc, tf), 1, 0, 'misc'));
      if (o.showMeta) {
        y += 10; D.input = { x: M + 10, y, w: CW - 20, h: 30 };
        items.push(mk(metaText, M + 18, y + 6, 18, `400 13px ${F_UI}`, ink2, measurer(mc, `400 13px ${F_UI}`), 1, 0, 'meta'));
        y += 30 + 10;
      } else y += 6;
      cardH = Math.ceil(y); break;
    }
    default: {
      if (o.showMeta) {
        y += 16; footY = y;
        items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta'));
        y += 18;
      }
      cardH = Math.ceil(y + 28);
    }
  }

  // 캔버스 크기 (비율을 정하면 그 높이까지 카드를 가운데에 놓아요)
  const block = cardH + K.outTop + K.outBottom;
  const H = Math.ceil(Math.max(block + M * 2, BASE_W * (RATIOS[o.ratio] || 0)));
  S = Math.min(S, 16000 / H);
  const cardY = Math.round((H - block) / 2) + K.outTop;
  const cv = newCanvas(Math.round(BASE_W * S), Math.round(H * S));
  const c = cv.getContext('2d');

  // 글자 줄 단위 영역(‘글자 줄만’ 범위일 때 이 영역만 카드가 돼요)
  const bands = items.filter((it) => it.t.trim()).map((it) => ({ x: it.x - 8, y: it.y + 1, w: it.w + 16, h: it.h - 2 }));
  const region = (g) => {
    if (o.scope === 'text') { g.beginPath(); bands.forEach((b) => rr(g, b.x, b.y, b.w, b.h, 6)); }
    else cardPath(g, M, 0, CW, cardH, K.r, skin === 'paper' ? 28 : 0);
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

  // 서류철: 카드 뒤에 겹쳐 쌓인 종이 가장자리
  if (cardMode && skin === 'folder') {
    [[3, 6, '#e9e6dd'], [6, 12, '#dedbd1']].forEach(([dx, dy, col]) => {
      c.fillStyle = col; c.strokeStyle = '#d2cfc4'; c.lineWidth = 1; cardPath(c, M + dx, dy, CW - dx * 2, cardH, 5); c.fill(); c.stroke();
    });
  }

  // 2) 카드 뒤 블러(뒷배경이 있을 때만 보여요)
  if (bd && o.blur > 0) {
    const bl = blurred(bd, o.blur * S);
    c.save(); region(c); c.clip();
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bl, -pad, -pad);
    c.restore();
  }

  // 3) 카드 바탕 (투명도는 바탕·무늬에만 적용, 글자와 장식은 그대로)
  c.save();
  c.globalAlpha = o.opacity / 100;
  if (cardMode && o.opacity >= 80) { c.shadowColor = 'rgba(17,21,19,0.22)'; c.shadowBlur = 26; c.shadowOffsetY = 10; }
  c.fillStyle = K.base; region(c); c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  if (skin === 'map') {
    c.save(); region(c); c.clip();
    c.strokeStyle = 'rgba(17,21,19,0.07)'; c.lineWidth = 1; c.beginPath();
    for (let gx = M; gx <= M + CW; gx += 26) { c.moveTo(gx + 0.5, 0); c.lineTo(gx + 0.5, cardH); }
    for (let gy = 0; gy <= cardH; gy += 26) { c.moveTo(M, gy + 0.5); c.lineTo(M + CW, gy + 0.5); }
    c.stroke(); c.restore();
  }
  if (cardMode && skin === 'win95') { c.fillStyle = '#ffffff'; c.fillRect(D.panel.x, D.panel.y, D.panel.w, D.panel.h); }
  if (cardMode && skin === 'messenger') { c.fillStyle = '#f9f0b5'; c.fillRect(M, D.tool.y, CW, D.tool.h); }
  c.restore();
  if (cardMode) {
    const bc = { terminal: 'rgba(255,255,255,0.1)', ticket: '#1b1d1c', messenger: '#b8b27a', folder: '#d8d4c8', idcard: '#b9bbb6' }[skin] || 'rgba(17,21,19,0.1)';
    if (skin !== 'win95' && skin !== 'pantone') {
      c.save(); c.globalAlpha = Math.max(o.opacity / 100, 0.35);
      c.strokeStyle = bc; c.lineWidth = skin === 'ticket' ? 1.5 : skin === 'messenger' ? 2 : 1; region(c); c.stroke();
      c.restore();
    }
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
      if (D.hasTitle) {
        c.save(); c.translate(x0 - 10, D.headY - 5); c.rotate(-0.012);
        c.fillStyle = '#111513'; c.fillRect(0, 0, D.titleW + 22, D.titleH + 10); c.restore();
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
    } else if (skin === 'win95') { // 회색 창 + 파란 제목줄 + 움푹 들어간 작업 영역
      bevel(c, M, 0, CW, cardH, ['#ffffff', '#0a0a0a'], ['#dfdfdf', '#808080']);
      const g = c.createLinearGradient(M + 4, 0, M + CW - 4, 0); g.addColorStop(0, '#00007a'); g.addColorStop(1, '#2f5bd8');
      c.fillStyle = g; c.fillRect(M + 4, 4, CW - 8, 24);
      c.font = `700 13px ${F_MONO}`; c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.fillText('▣ loog.exe', M + 10, 16.5);
      const bx = M + CW - 4 - 20, by = 7;
      c.fillStyle = '#c3c3c3'; c.fillRect(bx, by, 18, 16); bevel(c, bx, by, 18, 16, ['#ffffff', '#0a0a0a'], ['#dfdfdf', '#808080']);
      c.strokeStyle = '#000'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(bx + 5, by + 4); c.lineTo(bx + 13, by + 12); c.moveTo(bx + 13, by + 4); c.lineTo(bx + 5, by + 12); c.stroke();
      bevel(c, D.panel.x, D.panel.y, D.panel.w, D.panel.h, ['#808080', '#ffffff'], ['#0a0a0a', '#dfdfdf']);
      if (D.status) bevel(c, D.status.x, D.status.y, D.status.w, D.status.h, ['#808080', '#ffffff']);
    } else if (skin === 'pantone') { // 포인트 색 테두리 + 색 견본 + 색 코드
      c.fillStyle = acc; c.beginPath(); rr(c, M, 0, CW, cardH, 3); c.rect(M + 14, 14, CW - 28, cardH - 28); c.fill('evenodd');
      c.fillRect(D.block.x, D.block.y, D.block.w, D.block.h);
      c.font = `400 12px ${F_MONO}`; c.fillStyle = '#ffffff'; c.textBaseline = 'middle';
      c.fillText(`LOOG® · ${acc.replace('#', '').toUpperCase()}`, D.block.x + 12, D.block.y + D.block.h - 16);
    } else if (skin === 'idcard') { // 목걸이 줄 + 클립 + 이름표 구멍 + 아래 칸 줄
      const cx = M + CW / 2;
      let g = c.createLinearGradient(cx - 14, 0, cx + 14, 0); g.addColorStop(0, '#c9cac6'); g.addColorStop(0.5, '#f0f0ed'); g.addColorStop(1, '#c9cac6');
      c.fillStyle = g; c.fillRect(cx - 14, -K.outTop, 28, K.outTop - 4);
      g = c.createLinearGradient(0, -10, 0, 8); g.addColorStop(0, '#f6f6f4'); g.addColorStop(1, '#b3b5b1');
      c.save(); c.shadowColor = 'rgba(0,0,0,0.25)'; c.shadowBlur = 4; c.shadowOffsetY = 2; c.fillStyle = g; c.beginPath(); rr(c, cx - 19, -10, 38, 18, 4); c.fill(); c.restore();
      c.strokeStyle = '#8d908c'; c.lineWidth = 1; c.beginPath(); rr(c, cx - 19, -10, 38, 18, 4); c.stroke();
      c.fillStyle = 'rgba(17,21,19,0.55)'; c.beginPath(); rr(c, cx - 17, 16, 34, 7, 3.5); c.fill();
      rules.forEach((r) => { c.fillStyle = r.c; c.fillRect(r.x, r.y, r.w, 1); });
      c.fillStyle = rgba(acc, 0.45); c.fillRect(x0, D.fr, innerW, 1);
    } else if (skin === 'folder') { // 바인더 클립 + 포스트잇 + 커피 자국
      c.save(); c.translate(M + 26, -12);
      c.strokeStyle = '#b9bbc0'; c.lineWidth = 3; c.beginPath(); c.arc(17, 2, 9, Math.PI, 0); c.stroke();
      c.fillStyle = '#17181a'; c.beginPath(); c.moveTo(0, 0); c.lineTo(34, 0); c.lineTo(29, 26); c.lineTo(5, 26); c.closePath(); c.fill(); c.restore();
      c.save(); c.translate(M + 64, cardH - 62);
      c.strokeStyle = 'rgba(177,115,60,0.22)'; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 33, 0.3, 5.8); c.stroke();
      c.strokeStyle = 'rgba(150,95,45,0.16)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 38, 0, 6.28); c.stroke(); c.restore();
      if (D.note) {
        c.save(); c.translate(D.note.x, D.note.y); c.rotate(-0.014);
        c.shadowColor = 'rgba(0,0,0,0.28)'; c.shadowBlur = 12; c.shadowOffsetY = 5;
        c.fillStyle = mix(acc, 34, '#f7f2ec'); c.fillRect(0, 0, D.note.w, D.note.h); c.restore();
      }
    } else if (skin === 'ticket') { // 바인더 구멍 + 가는 선 + 바코드
      for (let hy = 22; hy < cardH - 10; hy += 38) {
        c.fillStyle = '#c3c0b4'; c.beginPath(); c.arc(M + 22, hy, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#20201f'; c.beginPath(); c.arc(M + 22, hy, 5.2, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = '#1b1d1c'; c.fillRect(x0, D.r1, innerW, 1.5); c.fillRect(x0, D.r2, innerW, 1.5);
      let seed = [...(meta.title + o.text)].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
      for (let bx = x0; bx < x0 + innerW - 4;) {
        const bw = 1 + Math.floor(rand() * 3), gap = 1 + Math.floor(rand() * 3);
        c.fillRect(bx, D.bar.y, bw, D.bar.h); bx += bw + gap;
      }
    } else if (skin === 'messenger') { // 파란 제목줄 + 버튼 + 연노랑 도구줄
      const g = c.createLinearGradient(0, 0, 0, 28); g.addColorStop(0, '#4a82e8'); g.addColorStop(1, '#1e4cb0');
      c.fillStyle = g; c.beginPath(); c.moveTo(M, 28); c.lineTo(M, 6); c.arcTo(M, 0, M + 6, 0, 6); c.lineTo(M + CW - 6, 0); c.arcTo(M + CW, 0, M + CW, 6, 6); c.lineTo(M + CW, 28); c.closePath(); c.fill();
      c.fillStyle = '#38d66b'; c.beginPath(); c.arc(M + 15, 9.5, 3.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(M + 8, 20); c.quadraticCurveTo(M + 15, 8, M + 22, 20); c.fill();
      c.font = `700 13px ${F_UI}`; c.fillStyle = '#ffffff'; c.textBaseline = 'middle';
      c.save(); c.beginPath(); c.rect(M + 30, 0, CW - 120, 28); c.clip(); c.fillText(showT ? meta.title : 'LOOG 메신저', M + 30, 14.5); c.restore();
      [0, 1, 2].forEach((i) => {
        const bx = M + CW - 64 + i * 20, by = 6;
        c.fillStyle = '#f4f1d6'; c.strokeStyle = '#7a7440'; c.lineWidth = 1; c.fillRect(bx, by, 18, 16); c.strokeRect(bx + 0.5, by + 0.5, 17, 15);
        c.strokeStyle = '#333'; c.lineWidth = 1.4; c.beginPath();
        if (i === 0) { c.moveTo(bx + 5, by + 11); c.lineTo(bx + 13, by + 11); } else if (i === 1) c.rect(bx + 5, by + 4, 8, 7);
        else { c.moveTo(bx + 5, by + 4); c.lineTo(bx + 13, by + 12); c.moveTo(bx + 13, by + 4); c.lineTo(bx + 5, by + 12); }
        c.stroke();
      });
      c.fillStyle = '#cfc27a'; c.fillRect(M, D.tool.y, CW, 1);
      if (D.input) { c.fillStyle = '#ffffff'; c.fillRect(D.input.x, D.input.y, D.input.w, D.input.h); c.strokeStyle = '#cfc27a'; c.strokeRect(D.input.x + 0.5, D.input.y + 0.5, D.input.w - 1, D.input.h - 1); }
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
  if (iconPos && K.icon !== 'none') {
    c.save();
    c.font = iconFont; c.fillStyle = cardMode ? K.iconColor : acc; c.textBaseline = 'top';
    icon.forEach((l, i) => c.fillText(l, iconPos.x, iconPos.y + i * 8.5));
    c.restore();
  }

  if (o.showMeta && footY) {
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
  if (cardMode && skin === 'idcard') { // 동그란 로고 도장
    c.save(); c.strokeStyle = acc; c.fillStyle = acc; c.lineWidth = 2.2;
    c.beginPath(); c.arc(D.stamp.x, D.stamp.y, 17, 0, Math.PI * 2); c.stroke();
    c.font = `italic 800 20px ${F_DISPLAY}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('l', D.stamp.x, D.stamp.y + 1);
    c.restore();
  }
  if (cardMode && skin === 'folder') { // 빨간 도장
    c.save(); c.translate(M + CW - 88, cardH - 40); c.rotate(-0.14);
    c.strokeStyle = 'rgba(208,52,44,0.88)'; c.fillStyle = 'rgba(208,52,44,0.88)'; c.lineWidth = 2.2;
    c.beginPath(); c.ellipse(0, 0, 62, 20, 0, 0, Math.PI * 2); c.stroke();
    c.font = `700 14px ${F_TYPE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('A R C H I V E D', 0, 1);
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
