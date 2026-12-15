// 발췌 이미지 — 글에서 고른 문장을 글 모양(스킨)별 카드 이미지(PNG)로 저장해요.
// 외부 라이브러리 없이 캔버스로 직접 그려서, 자간·행간·장평·배경 투명도·블러를 바로 조절할 수 있어요.
// (캔버스라서 글 화면의 CSS와는 따로 그려요. 스킨 모양을 바꾸면 renderCard 의 skin 별 부분도 같이 손봐 주세요.)
import { h, toast, storage, formatDate, loadBitmap, makeDraggable, SAY_RE, BUBBLE_RE, SPEAKER_COLORS, accentPalette, normSpeakers, makeSpeakers, speakerOf, readableOn, mixHex } from './util.js';
import { colorPicker } from './colorpicker.js';
import { SKINS, skinOf } from './skins.js';
import { ICON } from './ascii-art.js';

const BASE_W = 540; // 카드 기준 너비(css px). 저장할 때 배율(1~3배)만큼 곱해져요
const MAX_CHARS = 1200;
const STORE_KEY = 'loog.xc';
const F_UI = `Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif`;
const F_DISPLAY = `GmarketSans, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif`;
const F_MONO = `DungGeunMo, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', monospace`;
const F_TYPE = `JoseonGulim, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', monospace`; // 조선굴림체(눈누) — 타자기·모노 느낌
const F_HAND = `GeuriunTture, Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', cursive`;  // 그리운X국한박 뚜레(눈누) — 손글씨

const DEFAULTS = {
  size: 20, ls: 0, lh: 170, sx: 100, align: 'left', ratio: 'auto',
  backdrop: 'none', backColor: '#d9efe4', opacity: 100, blur: 0, scope: 'card', tblur: 0,
  font: 'skin', tmode: 'part', textColor: 'auto', dim: 0, // 글자 블러 대상(part=지정 부분 · all=전체) · 글자색 · 뒷배경 어둡기
  gblur: 0, gpad: 8, bgZoom: 100, bgX: 0, bgY: 0, pad: 32, // 글자 모양 배경 블러 · 배경 사진 확대/위치 · 카드 여백
  showTitle: true, showMeta: true, outW: 1080,
};
const RANGE = {
  size: [12, 40, 1], ls: [-5, 30, 1], lh: [110, 260, 5], sx: [60, 140, 1],
  opacity: [0, 100, 1], blur: [0, 40, 1], tblur: [0, 12, 0.5], dim: [0, 80, 5],
  gblur: [0, 40, 1], gpad: [2, 30, 1], bgZoom: [100, 300, 5], bgX: [-100, 100, 1], bgY: [-100, 100, 1], pad: [10, 120, 2],
};
const RATIOS = { auto: 0, '1:1': 1, '4:5': 1.25, '3:4': 4 / 3, '9:16': 16 / 9, '16:9': 9 / 16 };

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

/** 글을 정리해요(\r 제거 · 빈 줄 3개 이상 → 2개 · 앞뒤 공백 제거) */
const normalize = (t) => String(t ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();

/** 글 속 서식 표시를 걷어내고, 글자(코드포인트)마다 블러 여부(mask)와 꾸밈(st)을 함께 돌려줘요.
 *  [[blur]]가릴 글[[/blur]] · [[b]]굵게[[/b]] · [[i]]기울임[[/i]] · [[u]]밑줄[[/u]] · [[s]]취소선[[/s]] · [[c=#ff4f9a]]글자색[[/c]] · [[hl=#ffe14d]]형광펜[[/hl]] */
function parseMarks(raw) {
  const re = /\[\[(\/?)(blur|b|i|u|s|hl|c)(?:=(#[0-9a-fA-F]{6}))?\]\]/g;
  const chars = [], mask = [], st = [], cache = new Map(), cs = [], hs = [];
  let blur = 0, b = 0, i = 0, u = 0, s = 0, last = 0, m;
  const cur = () => {
    if (!(b || i || u || s || cs.length || hs.length)) return null;
    const c = cs[cs.length - 1] || '', hl = hs[hs.length - 1] || '', key = `${+!!b}${+!!i}${+!!u}${+!!s}|${c}|${hl}`;
    if (!cache.has(key)) cache.set(key, { b: !!b, i: !!i, u: !!u, s: !!s, c, hl });
    return cache.get(key);
  };
  const push = (seg) => { for (const ch of seg) { chars.push(ch); mask.push(blur > 0); st.push(cur()); } };
  while ((m = re.exec(raw))) {
    push(raw.slice(last, m.index)); last = m.index + m[0].length;
    const d = m[1] ? -1 : 1, t = m[2];
    if (t === 'blur') blur = Math.max(0, blur + d);
    else if (t === 'b') b = Math.max(0, b + d);
    else if (t === 'i') i = Math.max(0, i + d);
    else if (t === 'u') u = Math.max(0, u + d);
    else if (t === 's') s = Math.max(0, s + d);
    else if (t === 'c') { if (m[1]) cs.pop(); else cs.push(m[3] || ''); }
    else if (t === 'hl') { if (m[1]) hs.pop(); else hs.push(m[3] || '#ffe14d'); }
  }
  push(raw.slice(last));
  return { text: chars.join(''), mask, st };
}

/** 줄바꿈 — 낱말(띄어쓰기) 단위로 넘기고, 한 줄보다 긴 낱말만 글자 단위로 끊어요.
 *  text 는 normalize() 를 거친 글이어야 하고, 각 줄의 s 는 그 줄이 text 의 몇 번째 글자(코드포인트)부터인지예요. */
function wrapLines(text, maxW, adv) {
  const W = (str, from = 0) => { let a = 0, k = from; for (const ch of str) a += adv(ch, k++); return a; };
  const out = [];
  let base = 0;
  for (const p of String(text).split('\n')) {
    const plen = [...p].length;
    if (!p.trim()) { out.push({ t: '', blank: true, s: base }); base += plen + 1; continue; }
    let line = '', lw = 0, ls0 = 0, pos = 0;
    const begin = (at) => { if (!line) ls0 = at; };
    const flush = () => { if (line) out.push({ t: line.trimEnd(), s: base + ls0 }); line = ''; lw = 0; };
    const breakWord = (tok, at) => {
      let k = at;
      for (const ch of tok) {
        const cw = adv(ch, base + k);
        if (lw + cw > maxW && line) flush();
        begin(k); line += ch; lw += cw; k++;
      }
    };
    for (const tok of p.split(/(\s+)/)) {
      if (!tok) continue;
      const at = pos; pos += [...tok].length;
      const tw = W(tok, base + at), isSpace = /^\s+$/.test(tok);
      if (lw + tw <= maxW) { begin(at); line += tok; lw += tw; continue; }
      if (isSpace) { flush(); continue; }
      flush();
      if (tw <= maxW) { begin(at); line = tok; lw = tw; } else breakWord(tok, at);
    }
    flush();
    base += plen + 1;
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
function coverDraw(g, img, W, H, zoom = 100, px = 0, py = 0) {
  const k = Math.max(W / img.width, H / img.height) * (zoom / 100), dw = img.width * k, dh = img.height * k;
  g.drawImage(img, (W - dw) / 2 + ((px / 100) * (dw - W)) / 2, (H - dh) / 2 + ((py / 100) * (dh - H)) / 2, dw, dh);
}

async function ensureFonts(sample) {
  const s = String(sample || '가나다').slice(0, 200) || '가';
  try {
    await Promise.all([`400 20px Pretendard`, `700 20px GmarketSans`, `400 14px DungGeunMo`, `400 20px JoseonGulim`, `400 20px GeuriunTture`].map((f) => document.fonts.load(f, s)));
    await document.fonts.ready;
  } catch (e) { /* 글꼴을 못 불러도 대체 글꼴로 그려요 */ }
}

/** 글자 한 줄 그리기 — 자간(ls px)과 장평(sx 배)을 글자마다 적용해요.
 *  pick(k): k번째 글자 중 true 인 것만 · opt.hl=false: 형광펜 생략 · opt.stroke: 글자 둘레를 두껍게(마스크용) · opt.color: 색 덮어쓰기 */
function drawItem(g, it, pick, opt = {}) {
  g.textBaseline = 'middle';
  g.save();
  g.translate(it.x, it.y + it.h / 2 + 0.5);
  const stroke = opt.stroke || 0;
  const paint = (txt, x) => { if (stroke) { g.lineWidth = stroke; g.strokeText(txt, x, 0); } g.fillText(txt, x, 0); };
  if (!it.styles && !pick && it.sx === 1 && it.ls === 0) {
    g.font = it.font; g.fillStyle = g.strokeStyle = opt.color || it.color;
    paint(it.t, 0);
  } else {
    g.scale(it.sx, 1);
    const sz = it.size || 16, adv = (ch, s) => (s && it.ms ? it.ms(ch, s) : it.m(ch)) + it.ls / it.sx;
    if (it.styles && opt.hl !== false) { // 형광펜은 글자 뒤에 먼저
      let cx = 0, k = 0;
      for (const ch of it.t) {
        const s = it.styles[k], w = adv(ch, s);
        if (s?.hl) { g.fillStyle = s.hl; g.globalAlpha = 0.92; g.fillRect(cx - 0.5, -sz * 0.62, w + 1, sz * 1.24); g.globalAlpha = 1; }
        cx += w; k++;
      }
    }
    let cx = 0, k = 0;
    for (const ch of it.t) {
      const s = it.styles?.[k], w = adv(ch, s);
      if (!pick || pick(k)) {
        g.font = s && (s.b || s.i) ? it.fv(s) : it.font;
        g.fillStyle = g.strokeStyle = opt.color || s?.c || it.color;
        paint(ch, cx);
        if (s && (s.u || s.s) && !stroke) {
          const th = Math.max(1, sz / 15);
          if (s.u) g.fillRect(cx, sz * 0.42, w, th);
          if (s.s) g.fillRect(cx, -sz * 0.04, w, th);
        }
      }
      cx += w; k++;
    }
  }
  g.restore();
}

// ───────────── 카드 그리기 ─────────────
/**
 * 비율(자동 말고)을 고르면 그 비율 틀을 항상 꽉 채워요:
 *  · 글이 짧으면 카드를 틀 높이까지 늘리고 글은 가운데에 둬요
 *  · 글이 길면 본문 글자를 (최대 45%까지) 줄여서 넣고, 그래도 넘치면 카드를 통째로 줄여요
 */
export async function renderCard(o, meta, photo, S) {
  const ratio = RATIOS[o.ratio] || 0;
  if (!ratio || o._pad != null) return renderLayer(o, meta, photo, S);
  const frameH = Math.round(BASE_W * ratio);
  const probe = (fs) => renderLayer({ ...o, _dry: true, _pad: 0, _fs: fs }, meta, photo, S);
  const room = (d) => frameH - 2 * d.M - d.outTop - d.outBottom;
  let fs = 1, d = await probe(1);
  if (d.cardH > room(d)) {
    let lo = 0.45, hi = 1;
    for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; const dm = await probe(mid); if (dm.cardH <= room(dm)) lo = mid; else hi = mid; }
    fs = lo; d = await probe(fs);
  }
  return renderLayer({ ...o, _fs: fs, _pad: Math.max(0, room(d) - d.cardH) }, meta, photo, S);
}


/** 윈도우 95 식 입체 테두리(바깥 a=[밝은색, 어두운색], 안쪽 b) */
/** 바인더 집게(44×44 상자): 은색 철사 손잡이 + 검은 몸통 */
function drawBinderClip(c, x, y, k = 1) {
  c.save(); c.translate(x, y); c.scale(k, k); c.lineCap = 'round';
  c.shadowColor = 'rgba(0,0,0,0.3)'; c.shadowBlur = 3; c.shadowOffsetY = 2;
  c.strokeStyle = '#c4c8cd'; c.lineWidth = 2.6; c.stroke(new Path2D('M11 19C5 9 6 3 14 3H30C38 3 39 9 33 19'));
  c.shadowColor = 'transparent';
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1; c.stroke(new Path2D('M13 17C9 10 10 6 15 6H29'));
  c.fillStyle = '#2a2c2f'; c.fill(new Path2D('M3 18h38v4H3z'));
  c.fillStyle = '#15161a'; c.fill(new Path2D('M4 22h36l-4.6 19.4a2.5 2.5 0 0 1-2.4 1.9H11a2.5 2.5 0 0 1-2.4-1.9z'));
  c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1.4; c.stroke(new Path2D('M9 24h3.5l-2.2 15'));
  c.restore();
}
/** 종이 클립(20×52 상자) */
function drawPaperClip(c, x, y, k = 1) {
  c.save(); c.translate(x, y); c.scale(k, k); c.lineCap = 'round'; c.lineJoin = 'round';
  c.shadowColor = 'rgba(0,0,0,0.22)'; c.shadowBlur = 2; c.shadowOffsetY = 1;
  c.strokeStyle = '#a9aeb3'; c.lineWidth = 1.9; c.stroke(new Path2D('M6 14v28a6 6 0 0 0 12 0V10a8 8 0 0 0-16 0v26'));
  c.shadowColor = 'transparent';
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 0.7; c.stroke(new Path2D('M7.3 15v26'));
  c.restore();
}

/** SD카드 모양 — 왼쪽 위 모서리가 비스듬히 잘려요 */
function sdPath(g, x, y, w, hh, r, k) {
  g.beginPath();
  g.moveTo(x + k, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + hh - r); g.arcTo(x + w, y + hh, x + w - r, y + hh, r);
  g.lineTo(x + r, y + hh); g.arcTo(x, y + hh, x, y + hh - r, r);
  g.lineTo(x, y + k); g.closePath();
}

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
async function renderLayer(o, meta, photo, S) {
  await ensureFonts(o.text + meta.title);
  const skin = o.skin, dark = skin === 'terminal';
  // 포인트 색: 정하면 스킨의 색 전체가 그 색조를 따라가고, 없으면 스킨 고유 색
  const hasAcc = /^#[0-9a-f]{6}$/i.test(o.accent || '');
  const NATIVE_ACC = { idcard: '#1f4d8f', folder: '#f06f93', ticket: '#1b1d1c', lined: '#6e87aa', win95: '#2f5bd8', messenger: '#2f6fe0' };
  const acc = hasAcc ? o.accent : NATIVE_ACC[skin] || '#1fd17f';
  const pal = hasAcc ? accentPalette(o.accent) : null;
  const Kc = (k, native) => (pal ? pal[k] : native);
  const cardMode = o.scope === 'card';     // 카드 모양(장식 포함)을 그릴지
  const plain = o.scope === 'none';        // 카드 없이 뒷배경 + 글자만
  const lay = plain ? 'plain' : skin;      // 세로 배치에 쓰는 이름(카드 없음이면 기본 배치)
  const termy = dark && !plain;
  const hasBd = o.backdrop !== 'none';
  const M = Math.max(10, o.pad ?? (hasBd ? 40 : 24)); // 카드 둘레 여백(뒷배경이 보이는 폭 / 그림자·장식 자리)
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
    case 'idcard': Object.assign(K, { base: '#e6e4de', r: 16, outTop: 46, titleFam: F_HAND, titleSize: 24, titleLH: 30, titleW: 400 }); break;
    case 'folder': Object.assign(K, { base: '#f3f1ec', r: 5, outTop: 22, outBottom: 14, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 16, titleLH: 24 }); break;
    case 'ticket': Object.assign(K, { base: '#ecebe3', r: 3, padL: 54, padR: 26, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 20, titleLH: 28, titleW: 400 }); break;
    case 'messenger': Object.assign(K, { base: Kc('k1', '#fffef0'), r: 6, padL: 24, padR: 24, titleFam: F_UI, titleSize: 14, icon: 'none' }); break;
    case 'strawberry': Object.assign(K, { base: Kc('k1', '#ffe4ea'), r: 16, padL: 58, padR: 26, ink: Kc('k6', '#5a2433'), ink2: Kc('k5', '#a1566b'), titleSize: 20, titleLH: 27, iconColor: Kc('k5', '#c2294e') }); break;
    case 'sdcard': Object.assign(K, { base: Kc('k7', '#3a3937'), r: 10, padL: 30, padR: 30, ink: '#f3efe6', ink2: '#b8b2a4', titleSize: 20, titleLH: 27, iconColor: Kc('k3', '#ffd76a') }); break;
    case 'iphone': Object.assign(K, { base: '#ffffff', r: 36, padL: 28, padR: 28, titleFam: F_UI, titleSize: 28, titleLH: 34, titleW: 800, iconColor: Kc('k4', '#e5a400') }); break;
    case 'phone': Object.assign(K, { base: '#e3dfd2', r: 26, padL: 30, padR: 30, bodyFam: F_MONO, titleFam: F_MONO, titleSize: 16, titleLH: 22, iconColor: Kc('k4', '#e9792c') }); break;
    case 'lined': Object.assign(K, { base: '#fdfdfa', r: 3, padL: 58, padR: 26, outTop: 24, outBottom: 8, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 20, titleLH: 28 }); break;
  }
  if (plain) { // 카드 없음: 글꼴만 스킨 것을 쓰고 여백·장식은 없애요
    Object.assign(K, { r: 18, padL: 28, padR: 28, outTop: 0, outBottom: 0, icon: 'head', iconColor: acc, base: '#ffffff', ink: '#111513', ink2: '#5b6360',
      bodyFam: F_UI, titleFam: F_DISPLAY, titleSize: 19, titleLH: 26, titleW: 700 });
  }
  if (o.font !== 'skin') { const fam = { ui: F_UI, type: F_TYPE, hand: F_HAND }[o.font]; K.bodyFam = fam; K.titleFam = o.font === 'ui' ? F_DISPLAY : fam; if (o.font !== 'ui') K.titleW = 400; }
  // 글자색: 직접 고르거나, 카드 없음이면 뒷배경에 맞춰 흰색/검정으로
  const lum = (hex) => { const [r, g, b] = hexRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  let tcol = o.textColor === 'white' ? '#ffffff' : o.textColor === 'black' ? '#111513' : /^#[0-9a-f]{6}$/i.test(o.textColor) ? o.textColor : null;
  if (!tcol && plain) {
    if (o.backdrop === 'photo' && photo) tcol = '#ffffff';
    else if (o.backdrop === 'color') tcol = lum(o.backColor) < 0.55 ? '#ffffff' : '#111513';
  }
  if (tcol) { K.ink = tcol; K.ink2 = tcol === '#ffffff' ? 'rgba(255,255,255,0.78)' : tcol === '#111513' ? '#4a5350' : rgba(tcol, 0.75); if (plain) K.iconColor = tcol; }
  const { ink, ink2 } = K;
  const x0 = M + K.padL, innerW = CW - K.padL - K.padR;

  // ── 본문 줄바꿈 ──
  const FS = o._fs || 1, SIZE = o.size * FS;   // 비율에 맞추려고 본문 글자를 줄일 때의 배율
  const bodyFont = `400 ${SIZE}px ${K.bodyFam}`;
  const mBody = measurer(mc, bodyFont);
  const sx = o.sx / 100, ls = (o.ls / 100) * SIZE, lhPx = (SIZE * o.lh) / 100;
  const { text: T, mask: MK, st: ST } = parseMarks(normalize(o.text)); // 서식 표시([[blur]] [[b]] [[i]] [[u]] [[s]] [[c=…]] [[hl=…]])는 글자별 정보로 바꿔요
  const styledFonts = new Map();
  const bodyFontOf = (st) => `${st?.i ? 'italic ' : ''}${st?.b ? 700 : 400} ${SIZE}px ${K.bodyFam}`;
  const mStyled = (ch, st) => { // 굵게·기울임 글자는 폭이 달라요
    if (!st || !(st.b || st.i)) return mBody(ch);
    const f = bodyFontOf(st);
    if (!styledFonts.has(f)) styledFonts.set(f, measurer(mc, f));
    return styledFonts.get(f)(ch);
  };
  // 문단마다: 보통 글 / (메신저) 따옴표 대사 + 말머리 / @이름 말풍선 — 말머리 색 · 쪽 · 채움은 글의 말머리 설정을 따라요
  const spk = makeSpeakers(meta.speakers);
  const BPX = 12, BPY = 8, bubW = innerW * 0.82 - BPX * 2;
  const BUB_TINT = ['#eceeed', '#e6efff', '#ffe6f1', '#e3f6ea', '#eee7ff', '#fff0dc'];
  const lines = [];
  let off = 0, bubSeq = 0;
  T.split('\n').forEach((para) => {
    const start = off; off += [...para].length + 1;
    if (!para.trim()) { lines.push({ t: '', blank: true }); return; }
    const bm = para.match(BUBBLE_RE);
    const m = !bm && lay === 'messenger' ? para.match(SAY_RE) : null, open = m ? m[1].trim().slice(-1) : '';
    const say = !!m && !(open === '"' && m[3].includes('"'));
    let pre = '', text = para, cut = 0, color = null, bub = null;
    if (bm) {
      const sp = speakerOf(bm[1], spk);
      const bg = sp.color ? (sp.solid ? sp.color : mixHex(sp.color, 22, '#ffffff')) : sp.s === 0 ? mix(acc, 24, '#ffffff') : BUB_TINT[sp.s];
      text = bm[2]; cut = [...para].length - [...bm[2]].length;
      const tx = sp.color && sp.solid ? readableOn(sp.color) : '#111513';
      bub = { id: ++bubSeq, name: bm[1], side: sp.side, bg, tx, label: sp.color ? mixHex(sp.color, 70, '#000000') : '#5b6360' }; // 이름표는 말풍선 밖(위)에 있어서 어두운 색조
      color = tx;
    } else if (say) {
      const sp = speakerOf(m[2], spk);
      pre = `${sp.who || meta.author} : `; text = m[3]; cut = [...m[1]].length;
      color = sp.color || (sp.s ? SPEAKER_COLORS[sp.s] : ink);
    }
    const plen = [...pre].length, src = (g) => (g >= plen ? start + cut + g - plen : -1);
    wrapLines(pre + text, bub ? bubW : innerW, (ch, g) => mStyled(ch, src(g) >= 0 ? ST[src(g)] : null) * sx + ls).forEach((l) => {
      const f = [], sy = []; let k = 0;
      for (const _ of l.t) { const q = src(l.s + k); f.push(q >= 0 && !!MK[q]); sy.push(q >= 0 ? ST[q] || null : null); k++; }
      lines.push({ ...l, color, bub, flags: f.some(Boolean) ? f : null, styles: sy.some(Boolean) ? sy : null });
    });
  });

  // ── 아이콘 · 제목 ──
  const icon = ICON[skin] || ICON.sticky;
  const iconFont = `400 8px ${F_MONO}`;
  mc.font = iconFont;
  const iconOn = o.showTitle && K.icon !== 'none'; // 제목을 빼면 옆의 ASCII 도 같이 빠져요
  const iconW = iconOn ? Math.max(0, ...icon.map((l) => mc.measureText(l).width)) : 0, iconH = iconOn ? icon.length * 8.5 : 0;
  const titleFont = `${K.titleW} ${K.titleSize}px ${K.titleFam}`;
  const mTitle = measurer(mc, titleFont);
  const showT = !!(o.showTitle && meta.title);
  const TLH = K.titleLH;
  const titleText = lay === 'ticket' ? meta.title.toUpperCase() : lay === 'folder' ? `To: ${meta.title}` : meta.title;
  const tls = lay === 'ticket' ? 2.8 : 0;
  const wrapTitle = (width, max = 3) => (showT ? wrapLines(titleText, width, (ch) => mTitle(ch) + tls).map((l) => l.t).slice(0, max) : []);
  const pushTitle = (ts, x, y, color, center = 0) => ts.forEach((t, i) => {
    const it = mk(t, x, y + i * TLH, TLH, titleFont, color, mTitle, 1, tls, 'title');
    if (center) it.x = x + (center - it.w) / 2;
    items.push(it);
  });
  const metaFont = `400 13px ${lay === 'folder' || lay === 'ticket' || lay === 'lined' ? F_TYPE : ['terminal', 'win95', 'phone'].includes(lay) ? F_MONO : F_UI}`;
  const mMeta = measurer(mc, metaFont);
  const metaText = `${meta.author}  ·  ${meta.date}`;
  const D = {}; // 그릴 때 쓰는 모양별 자리값
  let y = 0, iconPos = null, footY = 0, cardH = 0;
  const bodyStart = (yy) => { y = yy; };

  // ── 세로 배치 (위 → 아래) : 머리 ──
  switch (lay) {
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
      const labF = `400 10px ${F_MONO}`, mLab = measurer(mc, labF), valF = `400 18px ${F_HAND}`, mVal = measurer(mc, valF);
      const row = (label, value, big) => {
        items.push(mk(label, x0, y, 14, labF, acc, mLab, 1, 1.2, 'misc')); y += 15;
        const ts = big ? wrapTitle(innerW, 2) : [value];
        ts.forEach((t) => { items.push(big ? mk(t, x0, y, TLH, titleFont, ink, mTitle, 1, 0, 'title') : mk(t, x0, y, 24, valF, ink, mVal, 1, 0, 'meta')); y += big ? TLH : 24; });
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
      const tf = `400 11px ${F_TYPE}`, mt = measurer(mc, tf);
      const room = innerW - iconW - 16; // 맨 윗줄이 오른쪽 아이콘 밑으로 들어가지 않게 짧은 말로 바꿔요
      const topTxt = ['LOOG RECORDS · ARCHIVE', 'LOOG RECORDS', 'LOOG'].find((t) => mk(t, 0, 0, 0, tf, '', mt, 1, 2.4).w <= room) || 'LOOG';
      items.push(mk(topTxt, x0, 14, 16, tf, ink, mt, 1, 2.4, 'misc'));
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
    case 'strawberry': {
      y = 26; iconPos = { x: M + CW - K.padR - iconW, y };
      const ts = wrapTitle(innerW - iconW - 16); pushTitle(ts, x0, y, Kc('k5', '#c2294e'));
      y += Math.max(ts.length * TLH, iconH) + 4; D.dot = y; y += 12;
      if (o.showMeta) { D.bar = { x: x0 - 6, y, w: innerW + 12, h: 26 }; items.push(mk(`★★★★★   ${meta.author} · ${meta.date}`, x0 + 2, y + 4, 18, `400 13px ${F_TYPE}`, Kc('k6', '#3f6b2c'), measurer(mc, `400 13px ${F_TYPE}`), 1, 0, 'meta')); y += 26; }
      y += 16; break;
    }
    case 'sdcard': {
      y = 72;
      const ts = wrapTitle(innerW); pushTitle(ts, x0, y, ink, innerW); // 제목은 가운데, 아이콘은 카드 아래쪽
      y += ts.length * TLH + 4;
      if (o.showMeta) { const it = mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta'); it.x = x0 + (innerW - it.w) / 2; items.push(it); y += 22; }
      y += 12; break;
    }
    case 'iphone': {
      items.push(mk('‹ 메모', x0, 52, 22, `400 16px ${F_UI}`, Kc('k4', '#e5a400'), measurer(mc, `400 16px ${F_UI}`), 1, 0, 'misc'));
      const dm = mk('완료', 0, 52, 22, `400 16px ${F_UI}`, Kc('k4', '#e5a400'), measurer(mc, `400 16px ${F_UI}`), 1, 0, 'misc'); dm.x = M + CW - K.padR - dm.w; items.push(dm);
      y = 92; iconPos = { x: M + CW - K.padR - iconW, y: y - 2 };
      const ts = wrapTitle(innerW - iconW - 16); pushTitle(ts, x0, y, ink);
      y += Math.max(ts.length * TLH, iconH) + 2;
      if (o.showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 22; }
      y += 8; break;
    }
    case 'phone': {
      D.screen = { x: M + 14, y: 30, w: CW - 28 }; D.bar = { y: 30, h: 32 };
      const ts = wrapTitle(innerW - 40, 1);
      ts.forEach((t) => { const it = mk(t, x0, 36, 22, titleFont, '#ffffff', mTitle, 1, 0, 'title'); it.x = x0 + (innerW - it.w) / 2; items.push(it); });
      y = 62 + 14; iconPos = { x: M + CW - K.padR - iconW, y }; y += iconH + (iconH ? 8 : 0); break;
    }
    default: { // 메모지 · 종이학 · 다이얼 · 지도 · 슬롯머신 · 터미널
      y = 28 + (termy ? 30 : 0);
      const headY = y;
      iconPos = { x: M + CW - K.padR - iconW - (lay === 'paper' ? 14 : 0), y };
      const ts = wrapTitle(innerW - iconW - 16);
      const titleH = ts.length * TLH;
      D.titleW = Math.max(0, ...ts.map((t) => mk(t, 0, 0, 0, titleFont, '', mTitle).w)); D.titleH = titleH; D.headY = headY; D.hasTitle = ts.length > 0;
      pushTitle(ts, x0, headY, lay === 'dial' ? '#ffffff' : ink);
      y += Math.max(titleH, iconH) + 14;
      if (termy) {
        const f = `400 14px ${F_MONO}`;
        items.push(mk('$ cat excerpt.txt', x0, y, 22, f, acc, measurer(mc, f), 1, 0, 'misc'));
        y += 28;
      }
    }
  }

  // ── 본문 ──
  y += (o._pad || 0) / 2; // 정한 비율보다 글이 짧으면 카드를 늘리고 글은 가운데로
  const bodyTop = y;
  D.bubbles = [];
  const bodyItem = (l) => {
    const it = mk(l.t, x0, y, lhPx, bodyFont, l.color || ink, mBody, sx, ls, 'body');
    it.size = SIZE;
    if (l.flags) it.flags = l.flags;
    if (l.styles) {
      it.styles = l.styles; it.ms = mStyled; it.fv = bodyFontOf;
      let w = 0, n = 0, k = 0;
      for (const ch of it.t) { w += mStyled(ch, l.styles[k]) * sx; n++; k++; }
      it.w = w + ls * Math.max(0, n - 1);
    }
    return it;
  };
  for (let gi = 0; gi < lines.length;) {
    const l = lines[gi];
    if (l.blank) { y += lhPx * 0.55; gi++; continue; }
    if (l.bub) { // 같은 말풍선의 줄들을 한 상자로
      let gj = gi; while (gj < lines.length && lines[gj].bub?.id === l.bub.id) gj++;
      const its = lines.slice(gi, gj).map(bodyItem), b = l.bub;
      const bw = Math.max(...its.map((i) => i.w)) + BPX * 2, bx = b.side === 'r' ? x0 + innerW - bw : x0;
      const lf = `700 11px ${F_UI}`, lm = measurer(mc, lf), lab = mk(b.name, 0, y, 15, lf, b.label, lm, 1, 0, 'misc');
      lab.x = b.side === 'r' ? x0 + innerW - lab.w - 4 : x0 + 4; items.push(lab); y += 15;
      const by = y; y += BPY;
      its.forEach((it) => { it.x = bx + BPX; it.y = y; y += lhPx; items.push(it); });
      y += BPY; D.bubbles.push({ x: bx, y: by, w: bw, h: y - by, bg: b.bg, side: b.side });
      y += 6; gi = gj; continue;
    }
    const it = bodyItem(l);
    if (o.align === 'center') it.x = x0 + (innerW - it.w) / 2;
    items.push(it);
    y += lhPx; gi++;
  }
  if (!lines.length) y += lhPx; // 글이 비어도 한 줄 자리는 둬요
  const bodyBottom = y;
  y += (o._pad || 0) / 2;

  // ── 아래쪽(출처 · 장식 자리) ──
  switch (lay) {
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
      items.push(mk('배경화면      대화저장      닫기', x0, y - 28 + 5, 18, tf, Kc('k6', '#4a4630'), measurer(mc, tf), 1, 0, 'misc'));
      if (o.showMeta) {
        y += 10; D.input = { x: M + 10, y, w: CW - 20, h: 30 };
        items.push(mk(metaText, M + 18, y + 6, 18, `400 13px ${F_UI}`, ink2, measurer(mc, `400 13px ${F_UI}`), 1, 0, 'meta'));
        y += 30 + 10;
      } else y += 6;
      cardH = Math.ceil(y); break;
    }
    case 'strawberry': {
      y += 10; D.menu = { x: x0 - 6, y, w: innerW + 12, h: 32 };
      items.push(mk('♥ ♥ ♥   LOOG 레시피', x0 + 6, y + 6, 20, `400 13px ${F_MONO}`, Kc('k5', '#c2294e'), measurer(mc, `400 13px ${F_MONO}`), 1, 0, 'misc'));
      y += 32; cardH = Math.ceil(y + 24); break;
    }
    case 'sdcard': y += 6; iconPos = { x: M + CW - K.padR - iconW, y }; y += iconH; cardH = Math.ceil(y + 26); break;
    case 'iphone': y += 22; D.home = y; y += 6; cardH = Math.ceil(y + 22); break;
    case 'phone': {
      if (o.showMeta) { y += 6; items.push(mk(metaText, x0, y, 18, `400 13px ${F_MONO}`, '#7a5b66', measurer(mc, `400 13px ${F_MONO}`), 1, 0, 'meta')); y += 22; }
      y += 12; D.soft = { y, h: 28 };
      const sf = `700 13px ${F_MONO}`, ms = measurer(mc, sf);
      items.push(mk('SMS', x0 - 4, y + 5, 18, sf, '#ffffff', ms, 1, 0, 'misc'));
      const cn = mk('취소', 0, y + 5, 18, sf, '#ffffff', ms, 1, 0, 'misc'); cn.x = x0 + innerW + 4 - cn.w; items.push(cn);
      y += 28; D.screen.h = y - D.screen.y; cardH = Math.ceil(y + 34); break;
    }
    case 'lined': { // 기본 아래쪽 + 아래 여백
      if (o.showMeta) { y += 16; footY = y; items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 18; }
      cardH = Math.ceil(y + 26); break;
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

  if (o._dry) return { cardH, M, outTop: K.outTop, outBottom: K.outBottom };
  // 캔버스 크기 — 비율을 정하면 그 비율을 항상 지켜요. 글이 길면 카드를 줄여서(fit) 넣고, 짧으면 가운데에 둬요.
  const block = cardH + K.outTop + K.outBottom;
  const needH = Math.ceil(block + M * 2), ratio = RATIOS[o.ratio] || 0;
  const H = ratio ? Math.round(BASE_W * ratio) : needH;
  const fit = ratio && needH > H ? H / needH : 1;
  S = Math.min(S, 16000 / H);
  const tx = (BASE_W * (1 - fit)) / 2;
  const ty = fit === 1 ? Math.round((H - block) / 2) + K.outTop : (H - block * fit) / 2 + K.outTop * fit;
  const tf = [S * fit, 0, 0, S * fit, tx * S, ty * S];
  const cv = newCanvas(Math.round(BASE_W * S), Math.round(H * S));
  const c = cv.getContext('2d');
  cv.xc = { fit, tf, S, body: { x: x0, y: bodyTop, w: innerW, h: Math.max(lhPx, bodyBottom - bodyTop) },
    fam: K.bodyFam, ink: K.ink, lhPx, sx, ls, size: SIZE, fs: FS, align: o.align };

  // 글자 줄 단위 영역(‘글자 줄만’ 범위일 때 이 영역만 카드가 돼요)
  const bands = items.filter((it) => it.t.trim()).map((it) => ({ x: it.x - 8, y: it.y + 1, w: it.w + 16, h: it.h - 2 }));
  const region = (g) => {
    if (o.scope === 'text') { g.beginPath(); bands.forEach((b) => rr(g, b.x, b.y, b.w, b.h, 6)); }
    else if (skin === 'sdcard') sdPath(g, M, 0, CW, cardH, K.r, 30);
    else cardPath(g, M, 0, CW, cardH, K.r, skin === 'paper' ? 28 : 0);
  };

  // 1) 뒷배경 (블러가 가장자리에서 흐려지지 않게 바깥으로 넉넉히 그린 뒤 가운데만 써요)
  let bd = null, pad = 0;
  if (hasBd) {
    pad = Math.ceil(o.blur * S * 3);
    bd = newCanvas(cv.width + pad * 2, cv.height + pad * 2);
    const b = bd.getContext('2d');
    if (o.backdrop === 'photo' && photo) {
      coverDraw(b, photo, bd.width, bd.height); // 블러용 가장자리 여유분은 그냥 꽉 채우고
      b.save(); b.beginPath(); b.rect(pad, pad, cv.width, cv.height); b.clip(); b.translate(pad, pad);
      coverDraw(b, photo, cv.width, cv.height, o.bgZoom, o.bgX, o.bgY); b.restore(); // 실제 보이는 영역은 확대·위치대로
    }
    else { b.fillStyle = o.backColor; b.fillRect(0, 0, bd.width, bd.height); }
    if (o.dim > 0) { b.fillStyle = `rgba(0,0,0,${o.dim / 100})`; b.fillRect(0, 0, bd.width, bd.height); } // 뒷배경 어둡게
    c.drawImage(bd, -pad, -pad);
  }
  c.setTransform(...tf);

  if (cardMode && skin === 'lined') { c.fillStyle = '#efeee8'; c.strokeStyle = '#d2d1c8'; c.lineWidth = 1; cardPath(c, M + 3, 7, CW - 6, cardH, 3); c.fill(); c.stroke(); }
  // 서류철: 카드 뒤에 겹쳐 쌓인 종이 가장자리
  if (cardMode && skin === 'folder') {
    [[3, 6, '#e9e6dd'], [6, 12, '#dedbd1']].forEach(([dx, dy, col]) => {
      c.fillStyle = col; c.strokeStyle = '#d2cfc4'; c.lineWidth = 1; cardPath(c, M + dx, dy, CW - dx * 2, cardH, 5); c.fill(); c.stroke();
    });
  }

  // 2) 카드 뒤 블러(뒷배경이 있을 때만 보여요)
  if (bd && o.blur > 0) {
    const bl = blurred(bd, o.blur * S);
    c.save();
    if (!plain) { region(c); c.clip(); } // 카드 없음이면 뒷배경 전체를 흐리게
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bl, -pad, -pad);
    c.restore();
  }

  // 2-2) 글자 모양 따라 뒷배경 블러 — 글자 둘레만 흐린 유리처럼
  if (bd && o.gblur > 0) {
    const mk2 = newCanvas(cv.width, cv.height), g2 = mk2.getContext('2d');
    g2.setTransform(...tf); g2.lineJoin = 'round';
    items.filter((i) => !(o.editing && i.group === 'body')).forEach((i) => drawItem(g2, i, null, { stroke: o.gpad * 2, color: '#ffffff', hl: false }));
    const soft = blurred(mk2, Math.max(1, o.gpad * 0.5 * S));
    const tmp = newCanvas(cv.width, cv.height), t2 = tmp.getContext('2d');
    t2.drawImage(blurred(bd, o.gblur * S), -pad, -pad);
    t2.globalCompositeOperation = 'destination-in'; t2.drawImage(soft, 0, 0);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(tmp, 0, 0); c.restore();
  }

  // 3) 카드 바탕 (투명도는 바탕·무늬에만 적용, 글자와 장식은 그대로) — 카드 없음이면 건너뛰어요
  if (!plain) {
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
  if (cardMode && skin === 'messenger') { c.fillStyle = Kc('k2', '#f9f0b5'); c.fillRect(M, D.tool.y, CW, D.tool.h); }
  c.restore();
  if (cardMode) {
    const bc = { terminal: 'rgba(255,255,255,0.1)', ticket: Kc('k6', '#1b1d1c'), messenger: Kc('k4', '#b8b27a'), folder: '#d8d4c8', idcard: '#b9bbb6', strawberry: Kc('k4', '#ea7f98'), phone: '#b4b0a1', lined: '#d9d9d2' }[skin] || 'rgba(17,21,19,0.1)';
    if (!['win95', 'pantone', 'sdcard', 'iphone'].includes(skin)) {
      c.save(); c.globalAlpha = Math.max(o.opacity / 100, 0.35);
      c.strokeStyle = bc; c.lineWidth = skin === 'ticket' ? 1.5 : skin === 'messenger' || skin === 'phone' ? 2 : skin === 'strawberry' ? 3 : 1; region(c); c.stroke();
      c.restore();
    }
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
      c.save(); c.strokeStyle = Kc('k3', '#c9d3ce'); c.lineWidth = 4; c.lineCap = 'round'; c.setLineDash([0.1, 8]);
      rr(c, M + 7, 7, CW - 14, cardH - 14, 14); c.stroke(); c.restore();
      if (D.hasTitle) {
        c.save(); c.translate(x0 - 10, D.headY - 5); c.rotate(-0.012);
        c.fillStyle = Kc('k6', '#111513'); c.fillRect(0, 0, D.titleW + 22, D.titleH + 10); c.restore();
      }
    } else if (skin === 'slot') { // 기계 프레임 + 레버
      c.save(); c.lineWidth = 3; c.strokeStyle = acc; cardPath(c, M, 0, CW, cardH, 18); c.stroke();
      c.lineWidth = 1; c.strokeStyle = rgba(acc, 0.4); rr(c, M + 7, 7, CW - 14, cardH - 14, 12); c.stroke();
      const lx = M + CW, ly = 86;
      c.lineWidth = 5; c.lineCap = 'round'; c.strokeStyle = Kc('k3', '#c9d3ce');
      c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + 12, ly); c.lineTo(lx + 12, ly - 42); c.stroke();
      c.fillStyle = acc; c.beginPath(); c.arc(lx + 12, ly - 46, 7.5, 0, Math.PI * 2); c.fill(); c.restore();
    } else if (dark) { // 터미널 제목줄
      c.save(); c.fillStyle = 'rgba(255,255,255,0.04)'; c.beginPath(); c.moveTo(M, 30); c.lineTo(M, 18); c.arcTo(M, 0, M + 18, 0, 18);
      c.lineTo(M + CW - 18, 0); c.arcTo(M + CW, 0, M + CW, 18, 18); c.lineTo(M + CW, 30); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(M, 30, CW, 1);
      [Kc('k3', '#ff4f9a'), Kc('k2', '#ffd23f'), acc].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.arc(M + 20 + i * 16, 15, 4.5, 0, Math.PI * 2); c.fill(); });
      c.restore();
    } else if (skin === 'win95') { // 회색 창 + 파란 제목줄 + 움푹 들어간 작업 영역
      bevel(c, M, 0, CW, cardH, ['#ffffff', '#0a0a0a'], ['#dfdfdf', '#808080']);
      const g = c.createLinearGradient(M + 4, 0, M + CW - 4, 0); g.addColorStop(0, Kc('k6', '#00007a')); g.addColorStop(1, Kc('k4', '#2f5bd8'));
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
      drawBinderClip(c, M + 22, -20);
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
      c.fillStyle = Kc('k6', '#1b1d1c'); c.fillRect(x0, D.r1, innerW, 1.5); c.fillRect(x0, D.r2, innerW, 1.5);
      let seed = [...(meta.title + o.text)].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
      for (let bx = x0; bx < x0 + innerW - 4;) {
        const bw = 1 + Math.floor(rand() * 3), gap = 1 + Math.floor(rand() * 3);
        c.fillRect(bx, D.bar.y, bw, D.bar.h); bx += bw + gap;
      }
    } else if (skin === 'messenger') { // 파란 제목줄 + 버튼 + 연노랑 도구줄
      const g = c.createLinearGradient(0, 0, 0, 28); g.addColorStop(0, Kc('k3', '#4a82e8')); g.addColorStop(1, Kc('k5', '#1e4cb0'));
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
      c.fillStyle = Kc('k3', '#cfc27a'); c.fillRect(M, D.tool.y, CW, 1);
      if (D.input) { c.fillStyle = '#ffffff'; c.fillRect(D.input.x, D.input.y, D.input.w, D.input.h); c.strokeStyle = Kc('k3', '#cfc27a'); c.strokeRect(D.input.x + 0.5, D.input.y + 0.5, D.input.w - 1, D.input.h - 1); }
    } else if (skin === 'strawberry') { // 스프링 구멍 + 점선 밑줄 + 초록 날짜줄 + 메뉴 상자 + 노트 줄
      for (let hy = 22; hy < cardH - 12; hy += 34) {
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(M + 24, hy, 7.5, 0, Math.PI * 2); c.fill();
        c.fillStyle = Kc('k5', '#b8445f'); c.beginPath(); c.arc(M + 24, hy, 4.6, 0, Math.PI * 2); c.fill();
      }
      c.save(); c.strokeStyle = Kc('k4', '#ea7f98'); c.lineWidth = 2; c.lineCap = 'round'; c.setLineDash([0.1, 5]);
      c.beginPath(); c.moveTo(x0, D.dot); c.lineTo(x0 + innerW, D.dot); c.stroke(); c.restore();
      if (D.bar) {
        c.fillStyle = Kc('k2', '#cfeab8'); c.fillRect(D.bar.x, D.bar.y, D.bar.w, D.bar.h);
        c.save(); c.strokeStyle = Kc('k4', '#86b95f'); c.lineWidth = 2; c.lineCap = 'round'; c.setLineDash([0.1, 5]);
        c.beginPath(); c.moveTo(D.bar.x, D.bar.y); c.lineTo(D.bar.x + D.bar.w, D.bar.y); c.moveTo(D.bar.x, D.bar.y + D.bar.h); c.lineTo(D.bar.x + D.bar.w, D.bar.y + D.bar.h); c.stroke(); c.restore();
      }
      c.fillStyle = rgba(Kc('k4', '#ea7f98'), 0.42);
      items.filter((i) => i.group === 'body').forEach((i) => c.fillRect(x0, i.y + i.h - 1, innerW, 1));
      c.fillStyle = Kc('k1', '#fff7f9'); c.strokeStyle = Kc('k4', '#ea7f98'); c.lineWidth = 2; c.beginPath(); rr(c, D.menu.x, D.menu.y, D.menu.w, D.menu.h, 10); c.fill(); c.stroke();
    } else if (skin === 'sdcard') { // 금색 단자 + 옆 스위치
      const ax = M + 36, aw = CW - 36 - 20, n = 8, u = aw / n;
      c.fillStyle = Kc('k6', '#4d4838'); c.fillRect(ax, 16, aw, 30);
      c.fillStyle = Kc('k4', '#dcae4b'); for (let i = 0; i < n; i++) c.fillRect(ax + i * u + 1.5, 16, u - 3, 30);
      c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(ax, 43, aw, 3);
      c.fillStyle = Kc('k4', '#d8a93f'); c.beginPath(); rr(c, M + CW - 4, cardH * 0.46 - 14, 7, 28, 3); c.fill();
    } else if (skin === 'iphone') { // 검은 베젤 + 다이내믹 아일랜드 + 상태줄 + 홈 바
      c.strokeStyle = '#0b0b0c'; c.lineWidth = 9; c.beginPath(); rr(c, M + 4.5, 4.5, CW - 9, cardH - 9, K.r - 4); c.stroke();
      c.fillStyle = '#0b0b0c'; c.beginPath(); rr(c, M + CW / 2 - 38, 14, 76, 22, 11); c.fill();
      c.font = `700 13px ${F_UI}`; c.textBaseline = 'middle'; c.fillText('9:41', M + 38, 26);
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(M + CW - 70 + i * 8, 26, 2.6, 0, Math.PI * 2); c.fill(); }
      c.beginPath(); rr(c, M + CW - 46, 21, 18, 10, 3); c.fill();
      c.beginPath(); rr(c, M + CW / 2 - 54, D.home, 108, 5, 2.5); c.fill();
    } else if (skin === 'phone') { // 폴더폰 몸체 + 주황 제목줄 + 분홍 테두리 화면 + 소프트키
      c.fillStyle = '#9b988c'; c.beginPath(); rr(c, M + CW / 2 - 32, 12, 64, 7, 3.5); c.fill();
      const sc = D.screen;
      c.fillStyle = '#ffffff'; c.fillRect(sc.x, sc.y, sc.w, sc.h);
      let g = c.createLinearGradient(0, sc.y, 0, sc.y + D.bar.h); g.addColorStop(0, Kc('k3', '#f9b866')); g.addColorStop(1, Kc('k4', '#e9792c'));
      c.fillStyle = g; c.fillRect(sc.x, sc.y, sc.w, D.bar.h);
      c.strokeStyle = Kc('k3', '#e98ab0'); c.lineWidth = 1.2; c.strokeRect(sc.x + 5, sc.y + D.bar.h + 5, sc.w - 10, sc.h - D.bar.h - D.soft.h - 7);
      g = c.createLinearGradient(0, D.soft.y, 0, D.soft.y + D.soft.h); g.addColorStop(0, Kc('k2', '#fbd1da')); g.addColorStop(1, Kc('k4', '#f29a54'));
      c.fillStyle = g; c.fillRect(sc.x, D.soft.y, sc.w, D.soft.h);
      c.strokeStyle = Kc('k5', '#c9672a'); c.lineWidth = 2; c.strokeRect(sc.x, sc.y, sc.w, sc.h);
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(sc.x + 12, sc.y + 16); c.lineTo(sc.x + 20, sc.y + 11); c.lineTo(sc.x + 20, sc.y + 21); c.fill();
      c.beginPath(); c.moveTo(sc.x + sc.w - 12, sc.y + 16); c.lineTo(sc.x + sc.w - 20, sc.y + 11); c.lineTo(sc.x + sc.w - 20, sc.y + 21); c.fill();
    } else if (skin === 'lined') { // 여백선 + 줄 + 종이 클립 + 집게
      c.fillStyle = rgba(Kc('k4', '#e05a5a'), 0.45); c.fillRect(M + 46, 0, 1, cardH);
      c.fillStyle = rgba(Kc('k4', '#6e87aa'), 0.35);
      items.filter((i) => i.group === 'body').forEach((i) => c.fillRect(x0, i.y + i.h - 1, innerW, 1));
      drawPaperClip(c, M + 20, -20);
      drawBinderClip(c, M + CW - 62, -20);
    }
  }

  // 4-2) 말풍선 상자(@이름 말풍선) — 쪽(왼쪽/오른쪽)에 따라 꼬리 쪽 모서리만 작게
  D.bubbles.forEach((bb) => {
    const r = 14, t = 4, tl = r, tr = r, br = bb.side === 'r' ? t : r, bl = bb.side === 'r' ? r : t, { x, y: by, w, h: hh } = bb;
    c.beginPath(); c.moveTo(x + tl, by); c.lineTo(x + w - tr, by); c.arcTo(x + w, by, x + w, by + tr, tr);
    c.lineTo(x + w, by + hh - br); c.arcTo(x + w, by + hh, x + w - br, by + hh, br);
    c.lineTo(x + bl, by + hh); c.arcTo(x, by + hh, x, by + hh - bl, bl); c.lineTo(x, by + tl); c.arcTo(x, by, x + tl, by, tl); c.closePath();
    c.fillStyle = bb.bg; c.fill();
  });

  // 5) 글자 — 제목·출처는 또렷하게, 본문은 ‘글자 블러’만큼(전체 또는 [[b]]로 지정한 부분만) 흐리게
  const nonBody = items.filter((i) => i.group !== 'body'), bodyItems = items.filter((i) => i.group === 'body');
  const lightInk = K.ink === '#ffffff';
  const textShadow = (g) => { // 카드 없이 사진 위에 놓인 글자가 잘 읽히게 살짝 그림자
    if (!(plain || o.textColor !== 'auto') || !hasBd) return;
    g.shadowColor = lightInk ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.55)'; g.shadowBlur = 8 * S * fit; g.shadowOffsetY = S * fit;
  };
  const drawList = (g, list, pick, opt) => list.forEach((i) => drawItem(g, i, pick && ((k) => pick(i, k)), opt));
  const blurLayer = (list, pick) => {
    const tc = newCanvas(cv.width, cv.height), g = tc.getContext('2d');
    g.setTransform(...tf);
    drawList(g, list, pick, { hl: false }); // 형광펜은 또렷하게 따로 그려서 글자만 흐리게
    const tb = blurred(tc, o.tblur * S);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(tb, 0, 0); c.restore();
  };
  c.save(); textShadow(c);
  drawList(c, nonBody);
  if (!o.editing) { // 화면에서 바로 고치는 중이면 본문은 위에 얹은 입력칸이 대신 보여 줘요
    if (o.tblur > 0 && o.tmode === 'part') drawList(c, bodyItems, (i, k) => !(i.flags && i.flags[k]));
    else if (o.tblur <= 0) drawList(c, bodyItems);
    else drawList(c, bodyItems, () => false); // 전체 블러: 형광펜(글자 뒤)만 또렷하게
  }
  c.restore();
  if (!o.editing && o.tblur > 0) {
    if (o.tmode === 'part') { const marked = bodyItems.filter((i) => i.flags); if (marked.length) blurLayer(marked, (i, k) => !!(i.flags && i.flags[k])); }
    else blurLayer(bodyItems);
  }

  // 6) 오른쪽 위 ASCII 아이콘 + 아래쪽 장식
  if (iconPos && iconOn) {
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
    c.font = `400 17px ${F_HAND}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ARCHIVED', 0, 1);
    c.restore();
  }
  return cv;
}

// ───────────── 설정 저장/불러오기 ─────────────
const PERSIST = ['size', 'ls', 'lh', 'sx', 'align', 'ratio', 'backdrop', 'backColor', 'opacity', 'blur', 'scope', 'tblur', 'font', 'tmode', 'textColor', 'dim', 'gblur', 'gpad', 'pad', 'showTitle', 'showMeta', 'outW'];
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
  if (!['card', 'text', 'none'].includes(o.scope)) o.scope = 'card';
  if (!['part', 'all'].includes(o.tmode)) o.tmode = 'part';
  if (!['skin', 'ui', 'type', 'hand'].includes(o.font)) o.font = 'skin';
  if (!['auto', 'white', 'black'].includes(o.textColor) && !/^#[0-9a-f]{6}$/i.test(o.textColor)) o.textColor = 'auto';
  if (o.backdrop === 'photo') o.backdrop = 'color'; // 사진은 저장하지 않아요
  if (![720, 1080, 1440, 2160].includes(o.outW)) o.outW = 1080;
  if (!/^#[0-9a-f]{6}$/i.test(o.backColor)) o.backColor = DEFAULTS.backColor;
  return o;
}
const saveSettings = (o) => storage.set(STORE_KEY, JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, o[k]]))));

// ───────────── 팝업(미리보기 + 조절) ─────────────
let openDialog = null;
/** 열려 있는 발췌 팝업을 닫아요(화면을 옮길 때 쓰라고 열어 둬요) */
export const closeExcerptDialog = () => openDialog?.close();

/** post 가 없거나 id 가 없으면 ‘기본 발췌기’(글과 상관없이 아무 글이나 붙여 넣어 만드는 모드)예요 */
export function openExcerptDialog({ post, text }) {
  openDialog?.close();
  post = post || {};
  const free = !post.id;
  const okHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const o = {
    ...loadSaved(),
    text: String(text || '').replace(/\r/g, '').trim().slice(0, MAX_CHARS),
    skin: skinOf(free ? storage.get('loog.xc.skin') || post.skin : post.skin).id,
    accent: free ? (okHex(storage.get('loog.xc.accent')) ? storage.get('loog.xc.accent') : '') : okHex(post.accent) ? post.accent : '', // '' = 포인트 색 없음
    editing: false,
  };
  const meta = {
    title: post.title || '',
    author: post.anonymous ? '익명' : post.authorName || (free ? storage.get('loog.xc.author') || '나' : 'anonymous'),
    date: formatDate(post.createdAt || new Date(), false),
    speakers: normSpeakers(post.speakers), // 말머리 목록 { name, color, side, solid }
  };
  let photo = null, token = 0, raf = 0, closed = false, editing = false;
  const sliders = {}, redraws = {};

  // 미리보기 (+ 그 위에 얹어 바로 고치는 입력칸 · 플로팅 도구줄)
  const host = h('div', { class: 'xc-cv' });
  const stage = h('div', { class: 'xc-stage' }, host);
  const hint = h('p', { class: 'xc-hint hint' });
  const ta2 = h('textarea', { class: 'xc-edit', hidden: true, maxlength: MAX_CHARS, spellcheck: 'false', 'aria-label': '발췌 글 — 화면에서 바로 고치기',
    onInput() { setText(ta2.value, false); } });
  host.append(ta2);
  // 입력칸을 카드 본문 자리에 같은 글꼴·크기·자간·행간·장평으로 맞춰 얹어요
  const place = () => {
    const cv = host.querySelector('canvas');
    if (!editing || !cv?.xc || !cv.clientWidth) return;
    const X = cv.xc, cs = Math.min(cv.clientWidth / cv.width, cv.clientHeight / cv.height);
    const offX = (cv.clientWidth - cv.width * cs) / 2, offY = (cv.clientHeight - cv.height * cs) / 2, a = X.tf[0] * cs;
    Object.assign(ta2.style, {
      left: `${offX + X.tf[4] * cs + X.body.x * a}px`, top: `${offY + X.tf[5] * cs + X.body.y * a}px`,
      width: `${(X.body.w * a) / X.sx}px`, fontFamily: X.fam, fontSize: `${X.size * a}px`, lineHeight: `${X.lhPx * a}px`,
      letterSpacing: `${(X.ls / X.sx) * a}px`, color: X.ink, textAlign: X.align === 'center' ? 'center' : 'left',
      transform: `scaleX(${X.sx})`, transformOrigin: '0 0',
    });
    ta2.style.height = '0px';
    ta2.style.height = `${Math.max(ta2.scrollHeight, X.body.h * a)}px`;
  };
  const paint = async () => {
    const my = ++token;
    let cv;
    try { cv = await renderCard({ ...o, editing }, meta, photo, 1.5); } catch (e) { console.error(e); return; }
    if (my !== token || closed) return;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '발췌 이미지 미리보기 — 눌러서 글 고치기');
    const old = host.querySelector('canvas');
    if (old) old.replaceWith(cv); else host.prepend(cv);
    const notes = [];
    if (o.backdrop === 'none' && o.blur > 0) notes.push('뒷배경이 없어 배경 블러가 보이지 않음');
    if (cv.xc.fs < 0.995) notes.push(`글이 길어 본문 글자를 ${Math.round(cv.xc.fs * 100)}%로 줄여 ${o.ratio} 비율에 맞춤`);
    if (cv.xc.fit < 0.995) notes.push(`그래도 넘쳐 카드를 ${Math.round(cv.xc.fit * 100)}%로 축소 — 글을 줄이거나 다른 비율 선택`);
    if (o.tblur > 0 && o.tmode === 'part' && !/\[\[blur\]\]/.test(o.text)) notes.push('가릴 글자를 드래그한 뒤 [선택 부분 블러] 클릭');
    hint.textContent = notes.join(' ');
    const dm = document.querySelector('.xc-dims');
    if (dm) dm.textContent = `${o.outW} × ${Math.round((o.outW * cv.height) / cv.width)}px`;
    place();
  };
  const change = () => {
    if (free) { storage.set('loog.xc.skin', o.skin); storage.set('loog.xc.accent', o.accent); }
    saveSettings(o); cancelAnimationFrame(raf); raf = requestAnimationFrame(paint);
  };

  // ── 조절 부품 ──
  const UNIT = { size: 'px', ls: '%', lh: '%', sx: '%', tblur: 'px', gblur: 'px', gpad: 'px', dim: '%', opacity: '%', blur: 'px', bgZoom: '%', bgX: '', bgY: '', pad: 'px' };
  const seg = (label, key, opts, after) => {
    const box = h('div', { class: 'seg wrap xc-seg', role: 'radiogroup', 'aria-label': label });
    const draw = () => box.replaceChildren(...opts.map(([v, name]) =>
      h('button', { type: 'button', class: o[key] === v ? 'on' : '', role: 'radio', 'aria-checked': String(o[key] === v),
        onClick() { o[key] = v; draw(); after?.(v); change(); } }, name)));
    redraws[key] = draw;
    draw();
    return box;
  };
  // 숫자 칸 + − + 버튼 + 슬라이더 (같은 값을 어디서 바꿔도 함께 움직임)
  const slider = (label, key) => {
    const [min, max, step] = RANGE[key];
    const put = (v) => { o[key] = clamp(Math.round(v * 100) / 100, min, max); sync(); change(); };
    const num = h('input', { type: 'number', class: 'xc-num', min, max, step, value: o[key], 'aria-label': label,
      onInput() { const v = Number(num.value); if (num.value !== '' && Number.isFinite(v)) { o[key] = clamp(v, min, max); inp.value = o[key]; change(); } },
      onChange() { num.value = o[key]; } });
    const inp = h('input', { type: 'range', min, max, step, value: o[key], class: 'xc-range', 'aria-label': `${label} 슬라이더`, onInput() { put(Number(inp.value)); } });
    const sync = () => { inp.value = o[key]; num.value = o[key]; };
    sliders[key] = sync;
    const b = (t, name, d) => h('button', { type: 'button', class: 'xc-st', title: name, 'aria-label': `${label} ${name}`, onClick() { put(o[key] + d); } }, t);
    return h('div', { class: 'xc-sl' }, h('span', { class: 'xc-l' }, label),
      h('div', { class: 'xc-stepper' }, b('−', '줄이기', -step), num, h('i', {}, UNIT[key] || ''), b('+', '늘리기', step)),
      h('button', { type: 'button', class: 'xc-reset', title: '기본값', 'aria-label': `${label} 기본값`, onClick() { put(DEFAULTS[key]); } }, '↺'), inp);
  };
  const toggle = (label, key) => {
    const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': label });
    const paintSw = () => { sw.classList.toggle('on', !!o[key]); sw.setAttribute('aria-checked', String(!!o[key])); };
    sw.addEventListener('click', () => { o[key] = !o[key]; paintSw(); change(); });
    paintSw();
    return h('div', { class: 'xc-row xc-sw' }, h('span', { class: 'xc-l' }, label), sw);
  };
  const row = (label, ...kids) => h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, label), ...kids);
  const smallBtn = (label, title, fn, cls = '') => h('button', { type: 'button', class: ('chip-btn ' + cls).trim(), title, onMousedown(e) { e.preventDefault(); }, onClick: fn }, label);

  // ── 글 ──
  const hotkeys = (e) => { // Ctrl/Cmd + B · I · U
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    const t = { b: 'b', i: 'i', u: 'u' }[e.key.toLowerCase()];
    if (t) { e.preventDefault(); wrapTag(t); }
  };
  const ta = h('textarea', { rows: 6, maxlength: MAX_CHARS, 'aria-label': '발췌할 글', placeholder: free ? '글을 쓰거나 붙여넣기' : '글에서 드래그한 문장이 여기에 들어옴',
    onInput() { setText(ta.value, true); }, onKeydown: hotkeys });
  ta.value = o.text;
  ta2.addEventListener('keydown', hotkeys);
  const count = h('small', { class: 'xc-count' }, `${o.text.length}/${MAX_CHARS}`);
  const titleIn = h('input', { type: 'text', maxlength: 80, value: meta.title, placeholder: '제목 (선택)', 'aria-label': '카드에 넣을 제목',
    onInput() { meta.title = titleIn.value; change(); } });
  const authorIn = h('input', { type: 'text', maxlength: 30, value: meta.author, placeholder: '이름', 'aria-label': '카드에 넣을 이름',
    onInput() { meta.author = authorIn.value; if (free) storage.set('loog.xc.author', meta.author); change(); } });
  const dateIn = h('input', { type: 'text', maxlength: 30, value: meta.date, placeholder: '날짜', 'aria-label': '카드에 넣을 날짜',
    onInput() { meta.date = dateIn.value; change(); } });
  // 글 바꾸기(두 입력칸 + 글자 수를 한꺼번에 맞춤)
  function setText(t, fromMain) {
    o.text = String(t).slice(0, MAX_CHARS);
    if (fromMain) ta2.value = o.text; else ta.value = o.text;
    count.textContent = `${o.text.length}/${MAX_CHARS}`;
    change();
  }
  // 글자 꾸미기: 글에 [[b]]굵게[[/b]] 같은 표시를 넣어요(이미지에는 나오지 않음)
  //   [[blur]] 블러 · [[b]] 굵게 · [[i]] 기울임 · [[u]] 밑줄 · [[s]] 취소선 · [[c=#hex]] 글자색 · [[hl=#hex]] 형광펜
  const activeTa = () => (editing ? ta2 : ta);
  const putText = (t, a, b) => { setText(t, true); const el = activeTa(); el.focus(); el.setSelectionRange(a, b); };
  const TAGS = '(?:blur|b|i|u|s|hl|c)', COLOR = '(?:=#[0-9a-fA-F]{6})?';
  function wrapTag(tag, val) {
    const el = activeTa(), s0 = el.selectionStart, e0 = el.selectionEnd;
    if (s0 === e0) { toast('꾸밀 글자를 먼저 드래그'); return; }
    const t = el.value, before = t.slice(0, s0), mid = t.slice(s0, e0), after = t.slice(e0);
    const open = val ? `[[${tag}=${val}]]` : `[[${tag}]]`, close = `[[/${tag}]]`;
    const mo = before.match(new RegExp(`\\[\\[${tag}${COLOR}\\]\\]$`));
    if (mo && after.startsWith(close)) { // 이미 같은 꾸밈이면 풀고(색은 새 색으로 바꿔요)
      const nb = before.slice(0, before.length - mo[0].length);
      if (val && mo[0] !== open) putText(nb + open + mid + after, nb.length + open.length, nb.length + open.length + mid.length);
      else putText(nb + mid + after.slice(close.length), nb.length, nb.length + mid.length);
      return;
    }
    putText(before + open + mid + close + after, s0 + open.length, s0 + open.length + mid.length);
  }
  function clearFmt() {
    const el = activeTa(), s0 = el.selectionStart, e0 = el.selectionEnd;
    if (s0 === e0) { toast('서식을 지울 글자를 선택'); return; }
    const t = el.value;
    let before = t.slice(0, s0), after = t.slice(e0);
    const mid = t.slice(s0, e0).replace(new RegExp(`\\[\\[/?${TAGS}${COLOR}\\]\\]`, 'g'), '');
    for (;;) { // 선택을 감싼 서식도 함께 걷어내요
      const mo = before.match(new RegExp(`\\[\\[(${TAGS})${COLOR}\\]\\]$`));
      if (!mo || !after.startsWith(`[[/${mo[1]}]]`)) break;
      before = before.slice(0, -mo[0].length); after = after.slice(`[[/${mo[1]}]]`.length);
    }
    putText(before + mid + after, before.length, before.length + mid.length);
  }
  const markSel = () => {
    if (o.tmode !== 'part') { o.tmode = 'part'; redraws.tmode?.(); }
    if (o.tblur <= 0) { o.tblur = 6; sliders.tblur?.(); }
    wrapTag('blur');
  };
  const unmarkSel = () => {
    const el = activeTa(), t = el.value, s0 = el.selectionStart, e0 = el.selectionEnd;
    const re = /\[\[blur\]\]([\s\S]*?)(\[\[\/blur\]\]|$)/g;
    let m, hit = null;
    while ((m = re.exec(t))) { if (s0 >= m.index && e0 <= m.index + m[0].length) { hit = m; break; } if (!m[0]) re.lastIndex++; }
    if (hit) { putText(t.slice(0, hit.index) + hit[1] + t.slice(hit.index + hit[0].length), hit.index, hit.index + hit[1].length); return; }
    if (s0 === e0) { toast('가려진 글을 선택하거나 그 안에 커서 놓기'); return; }
    const cleaned = t.slice(s0, e0).replace(/\[\[\/?blur\]\]/g, '');
    putText(t.slice(0, s0) + cleaned + t.slice(e0), s0, s0 + cleaned.length);
  };
  /** 꾸밈 도구 한 벌 — 글 탭과 떠 있는 도구줄이 같은 도구를 써요. mk(라벨, 설명, 함수, 클래스) 로 버튼을 만들어요 */
  const fmtSet = (mk) => [
    mk('B', '굵게 (Ctrl+B)', () => wrapTag('b'), 'f-b'), mk('I', '기울임 (Ctrl+I)', () => wrapTag('i'), 'f-i'),
    mk('U', '밑줄 (Ctrl+U)', () => wrapTag('u'), 'f-u'), mk('S', '취소선', () => wrapTag('s'), 'f-s'),
    colorPicker({ value: '#ff4f9a', compact: true, title: '선택한 글자 색', onChange: (c) => wrapTag('c', c) }).el,
    colorPicker({ value: '#ffe14d', compact: true, title: '형광펜', onChange: (c) => wrapTag('hl', c) }).el,
    mk('서식 지움', '선택한 글자의 꾸밈 모두 지우기', clearFmt, 'f-x'),
  ];

  // ── 모양: 드롭다운 (18개를 한 번에 늘어놓지 않고 묶어서) ──
  const GROUPS = [['종이 · 노트', ['sticky', 'paper', 'lined', 'folder', 'strawberry', 'ticket']], ['화면 · 기기', ['win95', 'messenger', 'iphone', 'phone', 'terminal']], ['카드 · 물건', ['pantone', 'idcard', 'sdcard', 'dial', 'slot', 'map']]];
  const grouped = new Set(GROUPS.flatMap(([, ids]) => ids));
  const rest = SKINS.map((k) => k.id).filter((id) => !grouped.has(id));
  if (rest.length) GROUPS.push(['기타', rest]);
  const info = (id) => SKINS.find((k) => k.id === id);
  const shapeBtn = h('button', { type: 'button', class: 'xc-shape', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
  const shapePop = h('div', { class: 'xc-shapepop', role: 'listbox', hidden: true });
  const closePop = () => { shapePop.hidden = true; shapeBtn.setAttribute('aria-expanded', 'false'); };
  const pickShape = (id) => { if (id) o.skin = id; o.scope = id ? (o.scope === 'none' ? 'card' : o.scope) : 'none'; drawShape(); closePop(); change(); };
  function drawShape() {
    const cur = o.scope === 'none' ? { glyph: 'Aa', name: '카드 없음' } : info(o.skin) || { glyph: '', name: o.skin };
    shapeBtn.replaceChildren(h('span', { class: 'xc-sg' }, cur.glyph), h('b', {}, cur.name), h('i', {}, '▾'));
    const opt = (k, on) => h('button', { type: 'button', role: 'option', 'aria-selected': String(on), class: 'xc-opt' + (on ? ' on' : ''), onClick: () => pickShape(k.id) }, h('span', { class: 'xc-sg' }, k.glyph), k.name);
    shapePop.replaceChildren(...GROUPS.map(([g, ids]) => h('div', { class: 'xc-sgrp' }, h('small', {}, g),
      h('div', { class: 'xc-sgrid' }, ...ids.map(info).filter(Boolean).map((k) => opt(k, o.scope !== 'none' && o.skin === k.id))))),
      h('div', { class: 'xc-sgrp' }, h('small', {}, '글자만'), h('div', { class: 'xc-sgrid' }, opt({ id: '', glyph: 'Aa', name: '카드 없음' }, o.scope === 'none'))));
  }
  shapeBtn.addEventListener('click', () => { shapePop.hidden = !shapePop.hidden; shapeBtn.setAttribute('aria-expanded', String(!shapePop.hidden)); });
  drawShape();
  const shapeWrap = h('div', { class: 'xc-shapewrap' }, shapeBtn, shapePop);

  // ── 포인트 색 (직접 만든 컬러피커 · 없음 = 모양 고유 색) ──
  const accPick = colorPicker({ value: o.accent || '#1fd17f', title: '포인트 색', onChange(c) { o.accent = c; drawAcc(); change(); } });
  const dot = (col, name) => h('button', { type: 'button', class: 'xc-dot', style: { background: col }, title: name, 'aria-label': name,
    onClick() { o.accent = col; accPick.set(col); drawAcc(); change(); } });
  const accNone = smallBtn('없음', '포인트 색 해제 — 모양 고유 색', () => { o.accent = ''; drawAcc(); change(); });
  function drawAcc() { accNone.classList.toggle('on', !o.accent); accPick.el.classList.toggle('dim', !o.accent); }
  drawAcc();

  // ── 배경 ──
  const backPick = colorPicker({ value: o.backColor, title: '뒷배경 색', onChange(c) { o.backColor = c; change(); } });
  const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': '뒷배경 사진',
    async onChange() {
      const f = fileIn.files?.[0];
      if (!f) return;
      try {
        const bmp = await loadBitmap(f), k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
        const cvs = newCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
        cvs.getContext('2d').drawImage(bmp, 0, 0, cvs.width, cvs.height);
        photo = cvs; o.bgZoom = 100; o.bgX = 0; o.bgY = 0; ['bgZoom', 'bgX', 'bgY'].forEach((k2) => sliders[k2]?.());
        o.backdrop = 'photo'; drawBackdropSeg(); syncBack(); change();
      } catch (e) { toast('사진을 열 수 없음'); }
      fileIn.value = '';
    } });
  const pickBtn = h('button', { type: 'button', class: 'btn ghost xc-pick', onClick: () => fileIn.click() }, '사진 선택');
  let bgMove = false;
  const moveBtn = smallBtn('미리보기에서 끌어 이동', '켜면 미리보기를 끌어서 사진 위치 이동, 휠로 확대·축소', () => { bgMove = !bgMove; paintMove(); });
  const resetPos = smallBtn('위치 초기화', '확대·위치 되돌리기', () => { o.bgZoom = 100; o.bgX = 0; o.bgY = 0; ['bgZoom', 'bgX', 'bgY'].forEach((k) => sliders[k]?.()); change(); });
  const photoCtl = h('div', { class: 'xc-grp' },
    slider('확대', 'bgZoom'), slider('가로 위치', 'bgX'), slider('세로 위치', 'bgY'), h('div', { class: 'xc-tools' }, moveBtn, resetPos));
  function paintMove() { moveBtn.classList.toggle('on', bgMove); stage.classList.toggle('bgmove', bgMove && !editing); }
  const syncBack = () => { backPick.el.hidden = o.backdrop !== 'color'; pickBtn.hidden = o.backdrop !== 'photo'; photoCtl.hidden = !(o.backdrop === 'photo' && photo); if (photoCtl.hidden) { bgMove = false; paintMove(); } };
  const backdropSeg = h('div', { class: 'seg wrap xc-seg', role: 'radiogroup', 'aria-label': '뒷배경' });
  const drawBackdropSeg = () => backdropSeg.replaceChildren(...[['none', '투명'], ['color', '단색'], ['photo', '사진']].map(([v, name]) =>
    h('button', { type: 'button', class: o.backdrop === v ? 'on' : '', role: 'radio', 'aria-checked': String(o.backdrop === v),
      onClick() {
        o.backdrop = v; drawBackdropSeg(); syncBack();
        if (v === 'photo' && !photo) fileIn.click(); else change();
      } }, name)));
  drawBackdropSeg(); syncBack();
  // 사진 위치: 미리보기를 끌면 이동, 휠로 확대
  let drag = null;
  host.addEventListener('pointerdown', (e) => {
    const cv = host.querySelector('canvas');
    if (!bgMove || editing || !photo || !cv || !e.target.closest('canvas')) return;
    drag = { x: e.clientX, y: e.clientY, bx: o.bgX, by: o.bgY, cv }; host.setPointerCapture(e.pointerId); e.preventDefault();
  });
  host.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const cv = drag.cv, sc = 1 / Math.min(cv.clientWidth / cv.width, cv.clientHeight / cv.height);
    const k = Math.max(cv.width / photo.width, cv.height / photo.height) * (o.bgZoom / 100), ow = photo.width * k - cv.width, oh = photo.height * k - cv.height;
    if (ow > 1) o.bgX = clamp(Math.round(drag.bx + (((e.clientX - drag.x) * sc) / (ow / 2)) * 100), -100, 100);
    if (oh > 1) o.bgY = clamp(Math.round(drag.by + (((e.clientY - drag.y) * sc) / (oh / 2)) * 100), -100, 100);
    sliders.bgX?.(); sliders.bgY?.(); change();
  });
  const endDrag = () => { drag = null; };
  host.addEventListener('pointerup', endDrag); host.addEventListener('pointercancel', endDrag);
  host.addEventListener('wheel', (e) => {
    if (!bgMove || !photo) return;
    e.preventDefault(); o.bgZoom = clamp(o.bgZoom + (e.deltaY < 0 ? 5 : -5), 100, 300); sliders.bgZoom?.(); change();
  }, { passive: false });

  // ── 글자 색: 기본 / 흰색 / 검정 / 직접 고르기 ──
  const txtPick = colorPicker({ value: '#ff4f9a', compact: true, title: '글자 색 직접 고르기', onChange(c) { o.textColor = c; redraws.textColor?.(); change(); } });

  // ── 탭: 글 / 모양 / 글자 / 배경 ──
  const panes = {
    text: h('div', { class: 'xc-pane' }, titleIn, h('div', { class: 'xc-two' }, authorIn, dateIn),
      h('div', { class: 'xc-fmt', role: 'toolbar', 'aria-label': '글자 꾸미기' }, ...fmtSet((l, t, f, c) => h('button', { type: 'button', class: ('xc-fmtb ' + c).trim(), title: t, 'aria-label': t, onMousedown(e) { e.preventDefault(); }, onClick: f }, l)),
        h('i', { class: 'xc-fsep2' }), smallBtn('블러', '드래그한 글자만 흐리게', markSel), smallBtn('블러 풀기', '선택한(또는 커서가 있는) 가림 풀기', unmarkSel)),
      ta, count, toggle('제목 · 아스키', 'showTitle'), toggle('이름 · 날짜', 'showMeta')),
    shape: h('div', { class: 'xc-pane' },
      row('모양', shapeWrap),
      row('포인트 색', dot('#1fd17f', '초록'), dot('#ff4f9a', '핑크'), accPick.el, accNone),
      row('정렬', seg('정렬', 'align', [['left', '왼쪽'], ['center', '가운데']])),
      row('비율', seg('비율', 'ratio', [['auto', '자동'], ['1:1', '1:1'], ['4:5', '4:5'], ['3:4', '3:4'], ['9:16', '9:16'], ['16:9', '16:9']])),
      slider('카드 여백', 'pad')),
    type: h('div', { class: 'xc-pane' },
      slider('글자 크기', 'size'), slider('자간', 'ls'), slider('행간', 'lh'), slider('장평', 'sx'),
      row('글꼴', seg('글꼴', 'font', [['skin', '모양 따라'], ['ui', '고딕'], ['type', '조선굴림'], ['hand', '뚜레체']])),
      row('글자 색', seg('글자 색', 'textColor', [['auto', '기본'], ['white', '흰색'], ['black', '검정']]), txtPick.el),
      h('div', { class: 'xc-hr' }),
      slider('글자 블러', 'tblur'),
      row('블러 대상', seg('글자 블러 대상', 'tmode', [['part', '지정 부분'], ['all', '전체']])),
      h('small', { class: 'hint' }, '지정 부분: [글] 탭이나 수정 중에 드래그한 글자만 블러'),
      h('div', { class: 'xc-hr' }),
      slider('글자 뒤 블러', 'gblur'), slider('번짐 범위', 'gpad'),
      h('small', { class: 'hint' }, '글자 모양을 따라 그 둘레의 뒷배경만 블러 (뒷배경이 사진·단색일 때)')),
    back: h('div', { class: 'xc-pane' },
      row('뒷배경', backdropSeg, backPick.el, pickBtn, fileIn),
      photoCtl,
      slider('어둡게', 'dim'),
      row('카드', seg('카드', 'scope', [['card', '카드'], ['text', '글자 줄만']], () => drawShape())),
      slider('투명도', 'opacity'),
      slider('배경 블러', 'blur'),
      h('small', { class: 'hint' }, '투명도·블러는 뒷배경(단색·사진) 위에서 확인 가능. 모양을 “카드 없음”으로 두면 글자와 뒷배경만 남고, 배경 블러는 사진 전체에 적용')),
  };
  let tab = 'text';
  const tabBar = h('div', { class: 'xc-tabs', role: 'tablist' });
  const drawTabs = () => {
    tabBar.replaceChildren(...[['text', '글'], ['shape', '모양'], ['type', '글자'], ['back', '배경']].map(([id, name]) =>
      h('button', { type: 'button', role: 'tab', class: tab === id ? 'on' : '', 'aria-selected': String(tab === id), onClick() { tab = id; closePop(); drawTabs(); } }, name)));
    Object.entries(panes).forEach(([id, el]) => { el.hidden = id !== tab; });
  };
  drawTabs();
  const controls = h('div', { class: 'xc-controls' }, tabBar, ...Object.values(panes));

  // 저장 · 복사 · 공유
  const exportBlob = async () => {
    const cv = await renderCard({ ...o, editing: false }, meta, photo, o.outW / BASE_W);
    return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
  };
  const fileName = () => `loog-${post.id || 'excerpt'}-${o.skin}.png`;
  window.addEventListener('resize', place);
  const busy = (btn, fn) => async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try { await fn(); } catch (e) { console.error(e); toast('이미지 생성 실패'); }
    btn.disabled = false;
  };
  const saveBtn = h('button', { type: 'button', class: 'btn' }, 'PNG 저장');
  saveBtn.addEventListener('click', busy(saveBtn, async () => {
    const blob = await exportBlob(), url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: fileName() });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('이미지 저장 완료');
  }));
  const copyBtn = h('button', { type: 'button', class: 'btn ghost' }, '이미지 복사');
  copyBtn.addEventListener('click', busy(copyBtn, async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') { toast('이 브라우저는 이미지 복사 미지원 — 저장 사용'); return; }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': exportBlob() })]);
    toast('이미지 복사 완료');
  }));
  const canShare = !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  const shareBtn = canShare ? h('button', { type: 'button', class: 'btn ghost' }, '공유') : null;
  shareBtn?.addEventListener('click', busy(shareBtn, async () => {
    const blob = await exportBlob();
    try { await navigator.share({ files: [new File([blob], fileName(), { type: 'image/png' })] }); } catch (e) { if (e?.name !== 'AbortError') throw e; }
  }));

  // ── 미리보기에서 바로 고치기 + 플로팅 도구줄 ──
  const bump = (key, d) => { const [lo, hi] = RANGE[key]; o[key] = clamp(Math.round((o[key] + d) * 100) / 100, lo, hi); sliders[key]?.(); change(); };
  const fb = (label, title, fn, cls = '') => h('button', { type: 'button', class: ('xc-fb ' + cls).trim(), title, 'aria-label': title,
    onMousedown(e) { e.preventDefault(); }, onClick: fn }, label); // mousedown 을 막아야 글 선택이 풀리지 않아요
  const grip = h('span', { class: 'xc-fgrip', title: '끌어서 옮기기' }, '⠿');
  const fbar = h('div', { class: 'xc-fbar', hidden: true, role: 'toolbar', 'aria-label': '발췌 편집 도구' },
    h('div', { class: 'xc-frow' }, grip, ...fmtSet(fb), h('i', { class: 'xc-fsep' }), fb('블러', '선택한 글자 가리기', markSel, 'pri'), fb('풀기', '가림 풀기', unmarkSel)),
    h('div', { class: 'xc-frow' },
      fb('A−', '글자 작게', () => bump('size', -1)), fb('A+', '글자 크게', () => bump('size', 1)), h('i', { class: 'xc-fsep' }),
      fb('자−', '자간 좁게', () => bump('ls', -1)), fb('자+', '자간 넓게', () => bump('ls', 1)),
      fb('행−', '행간 좁게', () => bump('lh', -5)), fb('행+', '행간 넓게', () => bump('lh', 5)),
      fb('장−', '장평 좁게', () => bump('sx', -5)), fb('장+', '장평 넓게', () => bump('sx', 5)), h('i', { class: 'xc-fsep' }),
      fb('◧', '왼쪽 정렬', () => { o.align = 'left'; redraws.align?.(); change(); }), fb('▤', '가운데 정렬', () => { o.align = 'center'; redraws.align?.(); change(); }),
      h('i', { class: 'xc-fsep' }), fb('완료', '고치기 끝내기', () => stopEdit(), 'done')));
  makeDraggable(fbar, grip);
  const prev = h('div', { class: 'xc-prev' }, stage, fbar);
  function startEdit() {
    if (editing) return;
    editing = true; bgMove = false; paintMove(); ta2.value = o.text; ta2.hidden = false; fbar.hidden = false; stage.classList.add('editing'); paintBar();
    paint().then(() => ta2.focus({ preventScroll: true }));
  }
  function stopEdit() {
    if (!editing) return;
    editing = false; ta2.hidden = true; fbar.hidden = true; stage.classList.remove('editing'); paintBar();
    change();
  }
  host.addEventListener('click', (e) => { if (!editing && !bgMove && e.target.closest('canvas')) startEdit(); });

  // 팝업 틀
  const onKey = (e) => { if (e.key === 'Escape') { if (!shapePop.hidden) closePop(); else if (editing) stopEdit(); else close(); } };
  const onDown = (e) => { if (!shapePop.hidden && !e.target.closest('.xc-shapewrap')) closePop(); };
  document.addEventListener('pointerdown', onDown);
  function close() {
    if (closed) return;
    closed = true; token++;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    document.removeEventListener('pointerdown', onDown);
    document.body.classList.remove('modal-open');
    modal.remove();
    if (openDialog?.close === close) openDialog = null;
  }
  const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, h('i', {}, '▣'), '발췌 이미지'),
    h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: close }, '✕'));
  const barText = h('span', { class: 'xc-bartext' });
  const editBtn = h('button', { type: 'button', class: 'chip-btn', onClick() { if (editing) stopEdit(); else startEdit(); } });
  const paintBar = () => {
    barText.textContent = editing ? '수정 중 · 글자를 드래그한 뒤 도구줄의 [블러] 사용' : '미리보기를 눌러 글 수정';
    editBtn.textContent = editing ? '수정 완료' : '직접 수정'; editBtn.classList.toggle('on', editing);
  };
  paintBar();
  const resSeg = seg('저장 가로 크기(px)', 'outW', [[720, '720'], [1080, '1080'], [1440, '1440'], [2160, '2160']]);
  const left = h('div', { class: 'xc-left' }, prev, h('div', { class: 'xc-bar' }, barText, editBtn), hint,
    h('div', { class: 'xc-actions' }, saveBtn, copyBtn, shareBtn, h('span', { class: 'xc-grow' }), h('span', { class: 'xc-dims' }), resSeg));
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
/** 선택한 글을 문자열로. 말풍선(@이름 내용)과 대사(이름: "말")는 원래 쓴 모양으로 되살려요 */
function selectionText(sel, range) {
  const frag = range.cloneContents();
  if (!frag.querySelector('.bub, .say')) return sel.toString().trim();
  const box = document.createElement('div');
  box.append(frag);
  box.querySelectorAll('.bub').forEach((b) => b.replaceWith(document.createTextNode(`\n@${b.querySelector('b')?.textContent || ''} ${b.querySelector('span')?.textContent || ''}\n`)));
  box.querySelectorAll('.say').forEach((q) => q.replaceWith(document.createTextNode(`\n${q.dataset.who ? q.dataset.who + ': ' : ''}${q.textContent}\n`)));
  box.querySelectorAll('br').forEach((b) => b.replaceWith(document.createTextNode('\n')));
  box.querySelectorAll('p, li, h1, h2, h3, blockquote, div').forEach((n) => n.append(document.createTextNode('\n')));
  return box.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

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
    const t = selectionText(sel, r);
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
