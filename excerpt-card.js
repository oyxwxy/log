// 발췌 이미지 — 글에서 고른 문장을 글 모양(스킨)별 카드 이미지(PNG)로 저장해요.
// 외부 라이브러리 없이 캔버스로 직접 그려서, 자간·행간·장평·배경 투명도·블러를 바로 조절할 수 있어요.
// (캔버스라서 글 화면의 CSS와는 따로 그려요. 스킨 모양을 바꾸면 renderCard 의 skin 별 부분도 같이 손봐 주세요.)
import { peoplePanel } from './people-panel.js';
import { h, toast, storage, formatDate, loadBitmap, makeDraggable, SAY_RE, BUBBLE_RE, SPEAKER_COLORS, accentPalette, normSpeakers, normChat, bubbleParts, makeSpeakers, speakerOf, readableOn, mixHex, readLine, readTalkDefaults, applySpkPreset } from './util.js';
import { MOBILE_Q, isTouch, fitViewport, touchStage, saveSheet } from './xc-touch.js';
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
  showTitle: true, showIcon: true, showName: true, showDate: true, outW: 1080,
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
  const realAuthor = meta.author;                  // 말머리 이름 대체용 원래 이름
  const showMeta = !!(o.showName || o.showDate);   // 이름·날짜 중 하나라도 켜져 있으면 출처줄을 그려요
  meta = { ...meta, author: o.showName ? meta.author : '', date: o.showDate ? meta.date : '' };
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
    case 'sticky': Object.assign(K, { base: mix(acc, 8, '#ffffff'), bodyFam: F_HAND, titleFam: F_HAND, titleW: 400, titleSize: 22, titleLH: 29 }); break;
    case 'paper': Object.assign(K, { bodyFam: F_TYPE, titleFam: F_TYPE, titleW: 400 }); break;
    case 'terminal': Object.assign(K, { base: '#0f1713', ink: '#d9f5e8', ink2: '#7aa896', bodyFam: F_MONO }); break;
    case 'win95': Object.assign(K, { base: '#c3c3c3', r: 0, padL: 24, padR: 24, bodyFam: F_MONO, titleFam: F_MONO, titleSize: 18 }); break;
    case 'pantone': Object.assign(K, { r: 3, padL: 30, padR: 30, titleFam: F_UI, titleSize: 26, titleLH: 31, titleW: 800, icon: 'block', iconColor: '#ffffff' }); break;
    case 'idcard': Object.assign(K, { base: hasAcc ? mix(acc, 18, '#ffffff') : '#e6e4de', r: 16, outTop: 46, titleFam: F_HAND, titleSize: 24, titleLH: 30, titleW: 400 }); break;
    case 'folder': Object.assign(K, { base: '#f3f1ec', r: 5, outTop: 22, outBottom: 14, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 16, titleLH: 24 }); break;
    case 'ticket': Object.assign(K, { base: hasAcc ? mix(acc, 14, '#ffffff') : '#ecebe3', r: 3, padL: 54, padR: 26, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 20, titleLH: 28, titleW: 400 }); break;
    case 'messenger': Object.assign(K, { base: Kc('k1', '#fffef0'), r: 6, padL: 24, padR: 24, titleFam: F_UI, titleSize: 14, icon: 'none' }); break;
    case 'strawberry': Object.assign(K, { bodyFam: F_HAND, titleFam: F_HAND, titleW: 400, base: Kc('k1', '#ffe4ea'), r: 16, padL: 58, padR: 26, ink: Kc('k6', '#5a2433'), ink2: Kc('k5', '#a1566b'), titleSize: 20, titleLH: 27, iconColor: Kc('k5', '#c2294e') }); break;
    case 'sdcard': Object.assign(K, { bodyFam: F_MONO, base: Kc('k7', '#3a3937'), r: 10, padL: 30, padR: 30, ink: '#f3efe6', ink2: '#b8b2a4', titleSize: 20, titleLH: 27, iconColor: Kc('k3', '#ffd76a') }); break;
    case 'iphone': Object.assign(K, { base: '#ffffff', r: 36, padL: 28, padR: 28, titleFam: F_UI, titleSize: 28, titleLH: 34, titleW: 800, iconColor: Kc('k4', '#e5a400') }); break;
    case 'phone': Object.assign(K, { base: hasAcc ? mix(acc, 30, '#e8e8e8') : '#e3dfd2', r: 26, padL: 30, padR: 30, bodyFam: F_MONO, titleFam: F_MONO, titleSize: 16, titleLH: 22, iconColor: Kc('k4', '#e9792c') }); break;
    case 'lined': Object.assign(K, { base: '#fdfdfa', r: 3, padL: 58, padR: 26, outTop: 24, outBottom: 8, bodyFam: F_TYPE, titleFam: F_TYPE, titleSize: 20, titleLH: 28 }); break;
  }
  if (plain) { // 카드 없음: 글꼴만 모양 것을 쓰고 여백·장식은 없애요
    Object.assign(K, { r: 18, padL: 28, padR: 28, outTop: 0, outBottom: 0, icon: 'head', iconColor: acc, base: '#ffffff', ink: '#111513', ink2: '#5b6360' });
  }
  if (o.font !== 'skin') { const fam = { ui: F_UI, type: F_TYPE, hand: F_HAND }[o.font]; K.bodyFam = fam; K.titleFam = fam; K.titleW = o.font === 'ui' ? 700 : 400; }
  // 글자색: 직접 고르거나, 카드 없음이면 뒷배경에 맞춰 흰색/검정으로
  const lum = (hex) => { const [r, g, b] = hexRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const photoLum = (p) => { // 사진 평균 밝기(0~1) — 한 번만 재요
    if (p._lum != null) return p._lum;
    const t = newCanvas(16, 16), tg = t.getContext('2d');
    tg.drawImage(p, 0, 0, 16, 16);
    const d = tg.getImageData(0, 0, 16, 16).data;
    let sum = 0; for (let k = 0; k < d.length; k += 4) sum += 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
    return (p._lum = sum / (d.length / 4) / 255);
  };
  const explicit = o.textColor === 'white' ? '#ffffff' : o.textColor === 'black' ? '#111513' : /^#[0-9a-f]{6}$/i.test(o.textColor) ? o.textColor : null;
  let tcol = explicit;
  if (!tcol && plain) { // 카드 없이 뒷배경 위에 바로 놓이면 뒷배경 밝기에 맞춰 글자색을 알아서 정해요
    const dimK = 1 - (o.dim || 0) / 100;
    if (o.backdrop === 'photo' && photo) tcol = photoLum(photo) * dimK < 0.55 ? '#ffffff' : '#111513';
    else if (o.backdrop === 'color') tcol = lum(o.backColor) * dimK < 0.55 ? '#ffffff' : '#111513';
  }
  // 카드가 있으면 고른 글자색은 본문에만 — 제목·출처·장식은 모양 고유 색을 지켜요
  if (tcol && plain) { K.ink = tcol; K.ink2 = tcol === '#ffffff' ? 'rgba(255,255,255,0.78)' : tcol === '#111513' ? '#4a5350' : rgba(tcol, 0.75); K.iconColor = tcol; }
  const { ink, ink2 } = K;
  const bodyInk = tcol || ink;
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
  const chatO = { ...normChat(meta.chat), colors: meta.chat?.colors || {} }, AV = 30; // 말풍선 사진 표시 · 대사 모양 · 따옴표 제거 / 프로필 사진 지름
  const avImgs = new Map(); // 말머리 이름 → 프로필 사진(글에 같이 저장된 data 이미지라 저장해도 캔버스가 막히지 않아요)
  if (spk.list.some((x) => x.img)) {
    await Promise.all(spk.list.filter((x) => x.img).map(async (x) => {
      try { const im = new Image(); im.src = x.img; await im.decode(); avImgs.set(x.name, im); } catch (e) { /* 깨진 사진은 건너뜀 */ }
    }));
  }
  const BPX = 12, BPY = 8;
  const BUB_TINT = ['#eceeed', '#e6efff', '#ffe6f1', '#e3f6ea', '#eee7ff', '#fff0dc'];
  const lines = [];
  let off = 0, bubSeq = 0, profSeq = 0, prevBub = '';
  T.split('\n').forEach((para) => {
    const start = off; off += [...para].length + 1;
    if (!para.trim()) { lines.push({ t: '', blank: true, at: start }); prevBub = ''; return; }
    const bm = para.match(BUBBLE_RE);
    const m = !bm && chatO.sayOn ? para.match(SAY_RE) : null, open = m ? m[1].trim().slice(-1) : '';
    const say = !!m && !(open === '"' && m[3].includes('"'));
    let preSt = null, preN = 0, pre = '', text = para, cut = 0, color = null, bub = null, prof = null, wrapW = innerW;
    if (!bm) prevBub = '';
    if (bm) {
      const sp = speakerOf(bm[1], spk), pick = chatO.colors?.[sp.who], pt = bubbleParts(bm[2]), cont = prevBub === bm[1], img = chatO.avatar ? avImgs.get(sp.who) || null : null;
      prevBub = bm[1];
      if (pick) sp.color = pick;
      const bg = sp.color ? (sp.solid ? sp.color : mixHex(sp.color, 22, '#ffffff')) : sp.s === 0 ? mix(acc, 24, '#ffffff') : BUB_TINT[sp.s];
      text = pt.text; cut = [...para].length - [...bm[2]].length;
      const tx = sp.color && sp.solid ? readableOn(sp.color) : '#111513';
      bub = { id: ++bubSeq, name: bm[1], side: sp.side, bg, tx, label: sp.color ? mixHex(sp.color, 70, '#000000') : '#5b6360', cont, img, time: pt.time, read: pt.read }; // 이름표는 말풍선 밖(위)에 있어서 어두운 색조
      wrapW = innerW * 0.82 - BPX * 2 - (img ? AV + 8 : 0) - (pt.time || pt.read ? 52 : 0);
      color = tx;
    } else if (say) {
      const sp = speakerOf(m[2], spk);
      const nm = sp.who || realAuthor;
      const pick = chatO.colors?.[sp.who];
      if (pick) sp.color = pick;
      const mode = sp.say || chatO.say, tint = sp.color || (sp.s ? SPEAKER_COLORS[sp.s] : bodyInk);
      const bare = chatO.unquote || lay === 'messenger'; // 따옴표는 ‘자동 제거’를 켰거나 메신저 모양일 때만 빼요
      pre = mode === 'script' ? `${nm} | ` : mode === 'plain' && lay === 'messenger' ? `${nm} : ` : '';
      text = bare ? m[3] : open + m[3] + m[4].trim(); cut = [...m[1]].length - (bare ? 0 : 1);
      color = mode === 'plain' ? tint : bodyInk;
      if (mode === 'script') { preSt = { ...blankSt(), b: true, c: tint === bodyInk ? '' : tint }; preN = [...nm].length; } // 이름만 색
      if (mode === 'profile') { prof = { id: ++profSeq, img: avImgs.get(sp.who) || null, ini: nm.slice(0, 1), color: sp.color || SPEAKER_COLORS[sp.s] || '#111513' }; wrapW = innerW - AV - 10; }
    }
    const plen = [...pre].length, src = (g) => (g >= plen ? start + cut + g - plen : -1);
    wrapLines(pre + text, wrapW, (ch, g) => mStyled(ch, src(g) >= 0 ? ST[src(g)] : g < preN ? preSt : null) * sx + ls).forEach((l) => {
      const f = [], sy = [], ix = [], av = []; let k = 0;
      for (const ch of l.t) {
        const q = src(l.s + k); f.push(q >= 0 && !!MK[q]); const st = q >= 0 ? ST[q] || null : l.s + k < preN ? preSt : null;
        sy.push(st);
        ix.push(q); av.push(mStyled(ch, st) * sx + ls); k++; // 글자 번호와 폭 — 화면에서 커서를 글자 위에 맞추는 데 써요
      }
      lines.push({ ...l, idx: ix, adv: av, color, bub, prof, flags: f.some(Boolean) ? f : null, styles: sy.some(Boolean) ? sy : null });
    });
  });

  // ── 아이콘 · 제목 ──
  const icon = ICON[skin] || ICON.sticky;
  const iconFont = `400 8px ${F_MONO}`;
  mc.font = iconFont;
  const iconOn = o.showIcon && K.icon !== 'none'; // 아스키는 제목과 따로 켜고 꺼요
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
  const metaText = [meta.author, meta.date].filter(Boolean).join('  ·  ');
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
      if (showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 18; }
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
      if (o.showName) row('BY', meta.author); if (o.showDate) row('SINCE', meta.date);
      y += 4; break;
    }
    case 'folder': {
      y = 30;
      const nw = innerW - iconW - 18, ts = wrapTitle(nw - 24, 3);
      D.note = null;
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
      y = Math.max(12 + iconH, 30) + 8; D.r1 = y; y += 12;
      const ts = wrapTitle(innerW, 3); pushTitle(ts, x0, y, ink, innerW); y += ts.length * TLH;
      if (showMeta) {
        const t = [o.showName && `ARTIST  ${meta.author.toUpperCase()}`, o.showDate && `DATE  ${meta.date}`].filter(Boolean).join('     ');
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
      if (showMeta) { D.bar = { x: x0 - 6, y, w: innerW + 12, h: 26 }; items.push(mk(`★★★★★   ${metaText}`, x0 + 2, y + 4, 18, `400 13px ${F_TYPE}`, Kc('k6', '#3f6b2c'), measurer(mc, `400 13px ${F_TYPE}`), 1, 0, 'meta')); y += 26; }
      y += 16; break;
    }
    case 'sdcard': {
      y = 72;
      const ts = wrapTitle(innerW); pushTitle(ts, x0, y, ink, innerW); // 제목은 가운데, 아이콘은 카드 아래쪽
      y += ts.length * TLH + 4;
      if (showMeta) { const it = mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta'); it.x = x0 + (innerW - it.w) / 2; items.push(it); y += 22; }
      y += 12; break;
    }
    case 'iphone': {
      items.push(mk('‹ 메모', x0, 52, 22, `400 16px ${F_UI}`, Kc('k4', '#e5a400'), measurer(mc, `400 16px ${F_UI}`), 1, 0, 'misc'));
      const dm = mk('완료', 0, 52, 22, `400 16px ${F_UI}`, Kc('k4', '#e5a400'), measurer(mc, `400 16px ${F_UI}`), 1, 0, 'misc'); dm.x = M + CW - K.padR - dm.w; items.push(dm);
      y = 92; iconPos = { x: M + CW - K.padR - iconW, y: y - 2 };
      const ts = wrapTitle(innerW - iconW - 16); pushTitle(ts, x0, y, ink);
      y += Math.max(ts.length * TLH, iconH) + 2;
      if (showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 22; }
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
  D.bubbles = []; D.avatars = []; D.blanks = [];
  const bodyItem = (l) => {
    const it = mk(l.t, x0, y, lhPx, bodyFont, l.color || bodyInk, mBody, sx, ls, 'body');
    it.size = SIZE; it.idx = l.idx; it.adv = l.adv;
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
    if (l.blank) { D.blanks.push({ x: x0, y, h: lhPx * 0.55, at: l.at }); y += lhPx * 0.55; gi++; continue; }
    if (l.bub) { // 같은 말풍선의 줄들을 한 상자로
      let gj = gi; while (gj < lines.length && lines[gj].bub?.id === l.bub.id) gj++;
      const its = lines.slice(gi, gj).map(bodyItem), b = l.bub, avW = b.img ? AV + 8 : 0;
      const bw = Math.max(...its.map((i) => i.w)) + BPX * 2, bx = b.side === 'r' ? x0 + innerW - avW - bw : x0 + avW;
      if (b.cont) y -= 4; // 같은 사람이 이어 말하면 이름 없이 바짝 붙여요
      const top0 = y;
      if (!b.cont) { // 이름은 말풍선 위
        const lf = `700 11px ${F_UI}`, lm = measurer(mc, lf), lab = mk(b.name, 0, y, 15, lf, b.label, lm, 1, 0, 'misc');
        lab.x = b.side === 'r' ? x0 + innerW - avW - lab.w - 4 : x0 + avW + 4; items.push(lab); y += 15;
        if (b.img) D.avatars.push({ x: b.side === 'r' ? x0 + innerW - AV : x0, y: top0, r: AV / 2, img: b.img });
      }
      const by = y; y += BPY;
      its.forEach((it) => { it.x = bx + BPX; it.y = y; y += lhPx; items.push(it); });
      y += BPY; D.bubbles.push({ x: bx, y: by, w: bw, h: y - by, bg: b.bg, side: b.side, cont: b.cont });
      if (b.time || b.read) { // 말풍선 옆(바깥쪽) 아래쪽에 읽음 · 시간
        const mf = `400 10px ${F_UI}`, mm = measurer(mc, mf), rows = [];
        if (b.read) rows.push(['읽음', mix(acc, 70, '#000000')]);
        if (b.time) rows.push([b.time, '#7b8480']);
        rows.forEach(([txt, col], k) => {
          const mi = mk(txt, 0, y - 13 * (rows.length - k), 13, mf, col, mm, 1, 0, 'misc');
          mi.x = b.side === 'r' ? bx - 6 - mi.w : bx + bw + 6; items.push(mi);
        });
      }
      y += 6; gi = gj; continue;
    }
    if (l.prof) { // 프로필형 대사: 사진 | 대사
      let gj = gi; while (gj < lines.length && lines[gj].prof?.id === l.prof.id) gj++;
      const top = y;
      lines.slice(gi, gj).map(bodyItem).forEach((it) => { it.x = x0 + AV + 10; it.y = y; y += lhPx; items.push(it); });
      D.avatars.push({ x: x0, y: top, r: AV / 2, img: l.prof.img, ini: l.prof.ini, color: l.prof.color });
      y = Math.max(y, top + AV + 2); gi = gj; continue;
    }
    const it = bodyItem(l);
    if (o.align === 'center') it.x = x0 + (innerW - it.w) / 2;
    else if (o.align === 'right') it.x = x0 + innerW - it.w;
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
      if (showMeta) { D.status = { x: M + 8, y, w: CW - 16, h: 22 }; items.push(mk(metaText, M + 14, y + 2, 18, metaFont, '#111513', mMeta, 1, 0, 'meta')); y += 22 + 8; }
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
      if (showMeta) { items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); }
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
      if (showMeta) {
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
      if (showMeta) { y += 6; items.push(mk(metaText, x0, y, 18, `400 13px ${F_MONO}`, '#7a5b66', measurer(mc, `400 13px ${F_MONO}`), 1, 0, 'meta')); y += 22; }
      y += 12; D.soft = { y, h: 28 };
      const sf = `700 13px ${F_MONO}`, ms = measurer(mc, sf);
      items.push(mk('SMS', x0 - 4, y + 5, 18, sf, '#ffffff', ms, 1, 0, 'misc'));
      const cn = mk('취소', 0, y + 5, 18, sf, '#ffffff', ms, 1, 0, 'misc'); cn.x = x0 + innerW + 4 - cn.w; items.push(cn);
      y += 28; D.screen.h = y - D.screen.y; cardH = Math.ceil(y + 34); break;
    }
    case 'lined': { // 기본 아래쪽 + 아래 여백
      if (showMeta) { y += 16; footY = y; items.push(mk(metaText, x0, y, 18, metaFont, ink2, mMeta, 1, 0, 'meta')); y += 18; }
      cardH = Math.ceil(y + 26); break;
    }
    default: {
      if (showMeta) {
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
  const cmap = [ // 줄마다 { x, y, h, idx[], adv[], first, end } — 글 번호(첫 글자 ~ 끝 다음)와 글자 폭
    ...items.filter((i) => i.group === 'body' && i.idx).map((i) => ({ x: i.x, y: i.y, h: lhPx, idx: i.idx, adv: i.adv })),
    ...D.blanks.map((b) => ({ x: b.x, y: b.y, h: b.h, idx: [], adv: [], blank: true, first: b.at, end: b.at })),
  ].sort((a, b) => a.y - b.y || a.x - b.x);
  cmap.forEach((l) => { if (!l.blank) { const real = l.idx.filter((q) => q >= 0); l.first = real.length ? real[0] : 0; l.end = real.length ? real[real.length - 1] + 1 : 0; } });
  cv.xc = { cmap, fit, tf, S, body: { x: x0, y: bodyTop, w: innerW, h: Math.max(lhPx, bodyBottom - bodyTop) },
    fam: K.bodyFam, ink: bodyInk, lhPx, sx, ls, size: SIZE, fs: FS, align: o.align };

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
    const bc = { terminal: 'rgba(255,255,255,0.1)', ticket: Kc('k6', '#1b1d1c'), messenger: Kc('k4', '#b8b27a'), folder: '#d8d4c8', idcard: '#b9bbb6', strawberry: Kc('k4', '#ea7f98'), phone: hasAcc ? mix(acc, 55, '#999999') : '#b4b0a1', lined: '#d9d9d2' }[skin] || 'rgba(17,21,19,0.1)';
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
      c.fillStyle = hasAcc ? mix(acc, 55, '#777777') : '#9b988c'; c.beginPath(); rr(c, M + CW / 2 - 32, 12, 64, 7, 3.5); c.fill();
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
    }
  }

  // 4-2) 말풍선 상자(@이름 말풍선) — 쪽(왼쪽/오른쪽)에 따라 꼬리 쪽 모서리만 작게
  D.bubbles.forEach((bb) => {
    const r = 14, t = bb.cont ? r : 4, tl = r, tr = r, br = bb.side === 'r' ? t : r, bl = bb.side === 'r' ? r : t, { x, y: by, w, h: hh } = bb;
    c.beginPath(); c.moveTo(x + tl, by); c.lineTo(x + w - tr, by); c.arcTo(x + w, by, x + w, by + tr, tr);
    c.lineTo(x + w, by + hh - br); c.arcTo(x + w, by + hh, x + w - br, by + hh, br);
    c.lineTo(x + bl, by + hh); c.arcTo(x, by + hh, x, by + hh - bl, bl); c.lineTo(x, by + tl); c.arcTo(x, by, x + tl, by, tl); c.closePath();
    c.fillStyle = bb.bg; c.fill();
  });

  // 4-3) 프로필 사진(말풍선 옆 · 프로필형 대사) — 사진이 없으면 이름 첫 글자 동그라미
  D.avatars.forEach((a) => {
    c.save(); c.beginPath(); c.arc(a.x + a.r, a.y + a.r, a.r, 0, Math.PI * 2); c.clip();
    if (a.img) {
      const k = Math.max((2 * a.r) / a.img.width, (2 * a.r) / a.img.height), iw = a.img.width * k, ih = a.img.height * k;
      c.drawImage(a.img, a.x + a.r - iw / 2, a.y + a.r - ih / 2, iw, ih);
    } else { c.fillStyle = mix(a.color, 14, '#ffffff'); c.fillRect(a.x, a.y, a.r * 2, a.r * 2); }
    c.restore();
    if (!a.img) { c.save(); c.fillStyle = a.color; c.font = `700 ${a.r}px ${F_UI}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(a.ini || '', a.x + a.r, a.y + a.r + 1); c.restore(); }
  });

  // 5) 글자 — 제목·출처는 또렷하게, 본문은 ‘글자 블러’만큼(전체 또는 [[b]]로 지정한 부분만) 흐리게
  const nonBody = items.filter((i) => i.group !== 'body'), bodyItems = items.filter((i) => i.group === 'body');
  const lightInk = K.ink === '#ffffff';
  const textShadow = (g) => { // 카드 없이 사진 위에 놓인 글자가 잘 읽히게 살짝 그림자
    if (!plain || !hasBd) return;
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

  if (showMeta && footY) {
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
  return cv;
}

// ───────────── 설정 저장/불러오기 ─────────────
const PERSIST = ['size', 'ls', 'lh', 'sx', 'align', 'ratio', 'backdrop', 'backColor', 'opacity', 'blur', 'scope', 'tblur', 'font', 'tmode', 'textColor', 'dim', 'gblur', 'gpad', 'pad', 'showTitle', 'showIcon', 'showName', 'showDate', 'outW'];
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
  o.tmode = 'part'; // 글 전체 블러는 없앰 — 가릴 글자만 골라서 블러
  if (!['left', 'center', 'right'].includes(o.align)) o.align = 'left';
  if (raw.showMeta === false) { o.showName = false; o.showDate = false; } // 예전 설정 이어받기
  if (raw.showTitle === false && !('showIcon' in raw)) o.showIcon = false;
  if (!['skin', 'ui', 'type', 'hand'].includes(o.font)) o.font = 'skin';
  if (!['auto', 'white', 'black'].includes(o.textColor) && !/^#[0-9a-f]{6}$/i.test(o.textColor)) o.textColor = 'auto';
  if (o.backdrop === 'photo') o.backdrop = 'color'; // 사진은 저장하지 않아요
  if (![720, 1080, 1440, 2160].includes(o.outW)) o.outW = 1080;
  if (!/^#[0-9a-f]{6}$/i.test(o.backColor)) o.backColor = DEFAULTS.backColor;
  return o;
}
const saveSettings = (o) => storage.set(STORE_KEY, JSON.stringify(Object.fromEntries(PERSIST.map((k) => [k, o[k]]))));

// ───────────── 글 모델: 화면에는 서식 표시 없이 글자만 보이고, 그리기용 문자열에만 [[b]] 표시가 들어가요 ─────────────
const MARK_RE = /\[\[(\/?)(blur|b|i|u|s|hl|c)(?:=(#[0-9a-fA-F]{6}))?\]\]/g;
const blankSt = () => ({ blur: false, b: false, i: false, u: false, s: false, c: '', hl: '' });
function toModel(raw) {
  const re = new RegExp(MARK_RE.source, 'g');
  const chars = [], st = [], cs = [], hs = [], n = { blur: 0, b: 0, i: 0, u: 0, s: 0 };
  raw = String(raw ?? '');
  let last = 0, m;
  const push = (seg) => { for (const ch of seg) { chars.push(ch); st.push({ blur: n.blur > 0, b: n.b > 0, i: n.i > 0, u: n.u > 0, s: n.s > 0, c: cs[cs.length - 1] || '', hl: hs[hs.length - 1] || '' }); } };
  while ((m = re.exec(raw))) {
    push(raw.slice(last, m.index)); last = m.index + m[0].length;
    const t = m[2];
    if (t === 'c') { if (m[1]) cs.pop(); else cs.push(m[3] || ''); }
    else if (t === 'hl') { if (m[1]) hs.pop(); else hs.push(m[3] || '#ffe14d'); }
    else n[t] = Math.max(0, n[t] + (m[1] ? -1 : 1));
  }
  push(raw.slice(last));
  return { chars, st };
}
const stKey = (s) => `${+s.blur}${+s.b}${+s.i}${+s.u}${+s.s}|${s.c}|${s.hl}`;
function fromModel({ chars, st }) {
  let out = '', i = 0;
  while (i < chars.length) {
    const s = st[i], k = stKey(s);
    let j = i + 1;
    while (j < chars.length && stKey(st[j]) === k) j++;
    let open = '', close = '';
    if (s.blur) { open += '[[blur]]'; close = '[[/blur]]' + close; }
    for (const t of ['b', 'i', 'u', 's']) if (s[t]) { open += `[[${t}]]`; close = `[[/${t}]]` + close; }
    if (s.c) { open += `[[c=${s.c}]]`; close = '[[/c]]' + close; }
    if (s.hl) { open += `[[hl=${s.hl}]]`; close = '[[/hl]]' + close; }
    out += open + chars.slice(i, j).join('') + close;
    i = j;
  }
  return out;
}
/** 입력칸의 새 글(next)에 맞춰 모델을 고쳐요 — 바뀐 가운데 부분만 갈아 끼우고, 새로 친 글자는 앞 글자의 꾸밈을 이어받아요 */
function patchModel(M, next) {
  const a = M.chars, b = [...next], lim = Math.min(a.length, b.length);
  let p = 0, q = 0;
  while (p < lim && a[p] === b[p]) p++;
  while (q < lim - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const del = a.length - p - q, mid = b.slice(p, b.length - q), base = M.st[p - 1] || M.st[p] || blankSt();
  M.chars.splice(p, del, ...mid);
  M.st.splice(p, del, ...mid.map(() => ({ ...base })));
}

// ───────────── 팝업(미리보기 + 조절) ─────────────
let openDialog = null;
/** 열려 있는 발췌 팝업을 닫아요(화면을 옮길 때 쓰라고 열어 둬요) */
export const closeExcerptDialog = () => openDialog?.close();

const ALIGN_SVG = {
  left: 'M1 1h14M1 4.5h9M1 8h14M1 11.5h7', center: 'M1 1h14M4 4.5h8M1 8h14M5 11.5h6', right: 'M1 1h14M6 4.5h9M1 8h14M8 11.5h7',
};
const alignIcon = (k) => `<svg viewBox="0 0 16 12.5" width="16" height="13" aria-hidden="true"><path d="${ALIGN_SVG[k]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

/** post 가 없거나 id 가 없으면 ‘기본 발췌기’(글과 상관없이 아무 글이나 붙여 넣어 만드는 모드)예요 */
const memDrafts = new Map(); // 잠긴 글은 브라우저에 남기지 않고 새로고침 전까지만 기억해요
export function openExcerptDialog({ post, text }) {
  openDialog?.close(true);
  post = post || {};
  const free = !post.id;
  const okHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const o = {
    ...loadSaved(),
    text: String(text || '').replace(/\r/g, '').trim().slice(0, MAX_CHARS),
    skin: skinOf(free ? storage.get('loog.xc.skin') || post.skin : post.skin).id,
    accent: free ? (okHex(storage.get('loog.xc.accent')) ? storage.get('loog.xc.accent') : '') : okHex(post.accent) ? post.accent : '', // '' = 포인트 색 없음
  };
  const clean = (v) => (v == null || v === 'null' || v === 'undefined' ? '' : String(v));
  const meta = {
    title: clean(post.title),
    author: clean(post.anonymous ? '익명' : post.authorName || (free ? storage.get('loog.xc.author') || '나' : 'anonymous')),
    date: clean(formatDate(post.createdAt || new Date(), false)),
    speakers: normSpeakers(post.speakers), // 말머리 목록 { name, color, side, solid, img }
    chat: normChat(post.chatOpts),         // 말풍선 사진 · 대사 모양 · 따옴표 제거
  };
  const mine = readTalkDefaults(); // 글에 인물 설정이 없으면 내 기본값으로 시작해요
  if (mine && !meta.speakers.length) { meta.speakers = mine.speakers; meta.chat = mine.chat; }
  // ── 작업 이어하기: 창을 닫거나 새로고침해도 남아요 ──
  const src = o.text, secret = !!(post?.locked || post?.enc), dKey = `loog.xc.draft.${post?.id || 'free'}`;
  let draft = null, kept = true;
  try { draft = secret ? memDrafts.get(dKey) : JSON.parse(storage.get(dKey) || 'null'); } catch (e) { draft = null; }
  if (draft && (!src || draft.src === src)) { // 새로 다른 글을 드래그했으면 새 작업으로 시작해요
    for (const k of ['text', 'skin', 'accent']) if (typeof draft[k] === 'string') o[k] = draft[k];
    for (const k of ['title', 'author', 'date']) if (typeof draft[k] === 'string') meta[k] = draft[k];
    Object.assign(meta.chat, draft.chat);
    if (draft.speakers) meta.speakers = normSpeakers(draft.speakers);
    toast('이전 작업을 불러왔어요');
  } else draft = null;
  const keepDraft = () => {
    if (!kept) return;
    const d = { src: draft?.src ?? src, text: o.text, skin: o.skin, accent: o.accent, title: meta.title, author: meta.author, date: meta.date, chat: meta.chat, speakers: meta.speakers };
    if (secret) memDrafts.set(dKey, d); else storage.set(dKey, JSON.stringify(d));
  };
  const restart = () => { // 저장한 작업을 지우고 원문으로
    kept = false; memDrafts.delete(dKey); storage.set(dKey, 'null');
    openExcerptDialog({ post, text: draft?.src ?? src });
  };
  let zoom = null, photo = null, token = 0, raf = 0, closed = false;
  const sliders = {}, redraws = {}, painters = [];
  const model = toModel(o.text);
  const plain = () => model.chars.join('');

  // 미리보기 — 보이는 카드 위에서 바로 고쳐요. 입력은 안 보이는 입력칸이 받고, 커서·선택 영역은 카드의 글자 자리에 맞춰 직접 그려요
  const host = h('div', { class: 'xc-cv' });
  const stage = h('div', { class: 'xc-stage' }, host);
  const hint = h('p', { class: 'xc-hint hint' });
  const ta2 = h('textarea', { class: 'xc-edit', maxlength: MAX_CHARS, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': '발췌 글' });
  ta2.value = plain();
  const selLayer = h('div', { class: 'xc-sel', 'aria-hidden': 'true' });
  host.append(selLayer, ta2);
  const geom = () => {
    const cv = host.querySelector('canvas');
    if (!cv?.xc || !cv.clientWidth) return null;
    const cs = Math.min(cv.clientWidth / cv.width, cv.clientHeight / cv.height);
    return { cv, X: cv.xc, cs, offX: (cv.clientWidth - cv.width * cs) / 2, offY: (cv.clientHeight - cv.height * cs) / 2 };
  };
  const u2c = (v, i) => [...v.slice(0, i)].length; // 입력칸 위치(UTF-16) ↔ 글자 번호
  const c2u = (v, c) => [...v].slice(0, c).join('').length;
  const getSel = () => {
    const v = ta2.value, s = u2c(v, ta2.selectionStart), e = u2c(v, ta2.selectionEnd), back = ta2.selectionDirection === 'backward';
    return { s, e, anchor: back ? e : s, focus: back ? s : e };
  };
  let hintLine = -1, goalX = null; // 줄 끝 커서가 다음 줄 맨 앞과 헷갈리지 않게 / 위아래 이동 때 기억하는 가로 위치
  const lineOf = (L, p) => {
    if (hintLine >= 0 && L[hintLine] && L[hintLine].end === p) return hintLine;
    let endI = -1;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (l.blank) { if (l.first === p && endI < 0) endI = i; continue; }
      if (p >= l.first && p < l.end) return i;
      if (l.end === p) endI = i;
    }
    return endI;
  };
  const caretAt = (l, p) => {
    let acc = l.x;
    for (let k = 0; k < l.idx.length; k++) { if (l.idx[k] >= p) break; acc += l.adv[k]; }
    return { x: acc, y: l.y, h: l.h };
  };
  const hitLine = (l, cx) => {
    if (l.blank) return { p: l.first, atEnd: false };
    let acc = l.x;
    for (let k = 0; k < l.idx.length; k++) {
      if (l.idx[k] >= 0 && cx < acc + l.adv[k] / 2) return { p: l.idx[k], atEnd: false };
      acc += l.adv[k];
    }
    return { p: l.end, atEnd: true };
  };
  const hit = (g, cx, cy) => {
    const L = g.X.cmap;
    if (!L.length) return { p: 0, li: -1, atEnd: false };
    let li = 0, best = Infinity;
    L.forEach((l, i) => { const d = cy < l.y ? l.y - cy : cy > l.y + l.h ? cy - (l.y + l.h) : 0; if (d < best) { best = d; li = i; } });
    return { ...hitLine(L[li], cx), li };
  };
  const toCard = (g, e) => {
    const r = g.cv.getBoundingClientRect();
    const z = zoom?.view.z || 1;
    return [(((e.clientX - r.left) / z - g.offX) / g.cs - g.X.tf[4]) / g.X.tf[0], (((e.clientY - r.top) / z - g.offY) / g.cs - g.X.tf[5]) / g.X.tf[0]];
  };
  const setSel = (a, f) => {
    const v = ta2.value, ua = c2u(v, a), uf = c2u(v, f);
    ta2.setSelectionRange(Math.min(ua, uf), Math.max(ua, uf), uf < ua ? 'backward' : 'forward');
    paintSel();
  };
  function paintSel() { // 선택 영역 · 깜빡이는 커서를 카드 위에 그려요
    selLayer.replaceChildren();
    const g = geom();
    if (!g || (document.activeElement !== ta2 && !(isTouch() && ta2.selectionStart !== ta2.selectionEnd))) return;
    const { X } = g, L = X.cmap, { s, e, focus } = getSel(), k = X.tf[0] * g.cs;
    const px = (x) => g.offX + (X.tf[4] + x * X.tf[0]) * g.cs, py = (y) => g.offY + (X.tf[5] + y * X.tf[0]) * g.cs;
    if (s !== e) {
      L.forEach((l) => {
        let x0 = null, x1 = null, acc = l.x;
        l.idx.forEach((q, i) => { if (q >= s && q < e) { if (x0 == null) x0 = acc; x1 = acc + l.adv[i]; } acc += l.adv[i]; });
        if (l.blank && l.first >= s && l.first < e) { x0 = l.x; x1 = l.x + 8; }
        if (x0 != null) selLayer.append(h('i', { class: 'xc-selr', style: { left: `${px(x0)}px`, top: `${py(l.y)}px`, width: `${(x1 - x0) * k}px`, height: `${l.h * k}px` } }));
      });
    }
    if (s !== e && isTouch()) {
      const ends = [...selLayer.querySelectorAll('.xc-selr')];
      [['s', ends[0], 'left'], ['e', ends[ends.length - 1], 'right']].forEach(([end, r, side]) => r && selLayer.append(h('b', { class: 'xc-hd', 'data-end': end,
        style: { left: `${parseFloat(r.style.left) + (side === 'right' ? parseFloat(r.style.width) : 0)}px`, top: `${parseFloat(r.style.top) + parseFloat(r.style.height)}px` } })));
    }
    const li = lineOf(L, focus), pos = li >= 0 ? caretAt(L[li], focus) : { x: X.body.x, y: X.body.y, h: X.lhPx };
    if (s === e) selLayer.append(h('i', { class: 'xc-caret', style: { left: `${px(pos.x)}px`, top: `${py(pos.y)}px`, height: `${pos.h * k}px`, background: X.ink } }));
    Object.assign(ta2.style, { left: `${px(pos.x)}px`, top: `${py(pos.y)}px`, height: `${pos.h * k}px` }); // 한글 조합 창이 커서 옆에 뜨게
  }
  const place = paintSel;
  let painting = false, again = false;
  const paint = async () => {
    if (painting) { again = true; return; }
    painting = true;
    try { await draw1(); } finally { painting = false; if (again && !closed) { again = false; paint(); } }
  };
  const draw1 = async () => {
    const my = ++token;
    let cv;
    try { cv = await renderCard({ ...o, editing: false }, meta, photo, isTouch() ? 2 : 1.5); } catch (e) { console.error(e); return; }
    if (my !== token || closed) return;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', '발췌 이미지 미리보기');
    const old = host.querySelector('canvas');
    if (old) old.replaceWith(cv); else host.prepend(cv);
    const notes = [];
    if (cv.xc.fs < 0.995) notes.push(`글이 길어 본문 글자를 ${Math.round(cv.xc.fs * 100)}%로 줄여 ${o.ratio} 비율에 맞춤`);
    if (cv.xc.fit < 0.995) notes.push(`그래도 넘쳐 카드를 ${Math.round(cv.xc.fit * 100)}%로 축소 — 글을 줄이거나 다른 비율 선택`);
    hint.textContent = notes.join(' ');
    const dm = document.querySelector('.xc-dims');
    if (dm) dm.textContent = `${o.outW} × ${Math.round((o.outW * cv.height) / cv.width)}px`;
    zoom?.apply(); place();
  };
  const change = () => {
    if (free) { storage.set('loog.xc.skin', o.skin); storage.set('loog.xc.accent', o.accent); }
    saveSettings(o); keepDraft(); cancelAnimationFrame(raf); raf = requestAnimationFrame(paint);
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
  const row = (label, ...kids) => h('div', { class: 'xc-row' }, h('span', { class: 'xc-l' }, label), ...kids);
  const smallBtn = (label, title, fn, cls = '') => h('button', { type: 'button', class: ('chip-btn ' + cls).trim(), title, onMousedown(e) { e.preventDefault(); }, onClick: fn }, label);
  // 켜고 끄는 스위치 (입력칸이 있으면 같은 줄에 붙여요)
  const field = (label, key, input) => {
    const sw = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': label });
    const paintSw = () => { sw.classList.toggle('on', !!o[key]); sw.setAttribute('aria-checked', String(!!o[key])); if (input) input.disabled = !o[key]; };
    sw.addEventListener('click', () => { o[key] = !o[key]; paintSw(); change(); });
    paintSw(); painters.push(paintSw);
    return h('div', { class: 'xc-field' }, sw, h('span', { class: 'xc-l' }, label), input);
  };

  // ── 글 ──
  const count = h('small', { class: 'xc-count' }, `${plain().length}/${MAX_CHARS}`);
  const ta = h('textarea', { rows: 5, maxlength: MAX_CHARS, 'aria-label': '발췌할 글', placeholder: free ? '글을 쓰거나 붙여넣기' : '글에서 드래그한 문장' });
  ta.value = plain();
  const titleIn = h('input', { type: 'text', maxlength: 80, value: meta.title, placeholder: '제목', 'aria-label': '카드에 넣을 제목',
    onInput() { meta.title = titleIn.value; change(); } });
  const authorIn = h('input', { type: 'text', maxlength: 30, value: meta.author, placeholder: '이름', 'aria-label': '카드에 넣을 이름',
    onInput() { meta.author = authorIn.value; if (free) storage.set('loog.xc.author', meta.author); change(); } });
  const dateIn = h('input', { type: 'text', maxlength: 30, value: meta.date, placeholder: '날짜', 'aria-label': '카드에 넣을 날짜',
    onInput() { meta.date = dateIn.value; change(); } });
  const commit = () => { o.text = fromModel(model); count.textContent = `${plain().length}/${MAX_CHARS}`; change(); };
  const onType = (el, other) => () => { patchModel(model, el.value); other.value = plain(); commit(); };
  ta.addEventListener('input', onType(ta, ta2));
  ta2.addEventListener('input', onType(ta2, ta));
  const queueSel = () => requestAnimationFrame(paintSel);
  ['focus', 'blur', 'select', 'keyup', 'input'].forEach((ev) => ta2.addEventListener(ev, queueSel));
  const onSel = () => { if (document.activeElement === ta2) queueSel(); };
  document.addEventListener('selectionchange', onSel);
  ta2.addEventListener('input', () => { hintLine = -1; goalX = null; });
  ta2.addEventListener('keydown', (e) => { // 위·아래·Home·End 는 카드에 보이는 줄 기준으로 움직여요
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) { goalX = null; hintLine = -1; return; }
    const g = geom();
    if (!g || !g.X.cmap.length) return;
    e.preventDefault();
    const L = g.X.cmap, { anchor, focus } = getSel(), li = lineOf(L, focus);
    if (li < 0) return;
    let p = focus;
    if (e.key === 'Home') { p = L[li].first; hintLine = -1; goalX = null; }
    else if (e.key === 'End') { p = L[li].end; hintLine = li; goalX = null; }
    else {
      goalX ??= caretAt(L[li], focus).x;
      const t = li + (e.key === 'ArrowUp' ? -1 : 1);
      if (t < 0) { p = 0; hintLine = -1; } else if (t >= L.length) { p = [...ta2.value].length; hintLine = -1; }
      else { const r = hitLine(L[t], goalX); p = r.p; hintLine = r.atEnd ? t : -1; }
    }
    setSel(e.shiftKey ? anchor : p, p);
  });
  const activeTa = () => (document.activeElement === ta ? ta : ta2);
  const rangeOf = (el) => [[...el.value.slice(0, el.selectionStart)].length, [...el.value.slice(0, el.selectionEnd)].length];

  // 글자 꾸미기 — 고른 글자의 꾸밈을 켜고 끄고(이미 다 켜져 있으면 끔), 색은 바꿔요. 입력칸 값은 그대로라 드래그가 풀리지 않아요
  function fmt(tag, val) {
    const [a, b] = rangeOf(activeTa());
    if (a === b) { toast('글자를 먼저 드래그'); return; }
    const part = model.st.slice(a, b);
    if (tag === 'c' || tag === 'hl') part.forEach((s) => { s[tag] = val; });
    else {
      const all = part.every((s) => s[tag]);
      part.forEach((s) => { s[tag] = !all; });
      if (tag === 'blur' && !all && o.tblur <= 0) { o.tblur = 6; sliders.tblur?.(); }
    }
    commit();
  }
  function clearFmt() {
    const [a, b] = rangeOf(activeTa());
    if (a === b) { toast('서식을 지울 글자를 선택'); return; }
    model.st.slice(a, b).forEach((s) => Object.assign(s, blankSt()));
    commit();
  }
  const hotkeys = (e) => { // Ctrl/Cmd + B · I · U
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    const t = { b: 'b', i: 'i', u: 'u' }[e.key.toLowerCase()];
    if (t) { e.preventDefault(); fmt(t); }
  };
  ta.addEventListener('keydown', hotkeys);
  ta2.addEventListener('keydown', hotkeys);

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
  const cardGrp = h('div', { class: 'xc-grp' }); // 카드 설정 — 카드 없음이면 통째로 숨겨요
  function drawShape() {
    const cur = o.scope === 'none' ? { glyph: 'Aa', name: '카드 없음' } : info(o.skin) || { glyph: '', name: o.skin };
    shapeBtn.replaceChildren(h('span', { class: 'xc-sg' }, cur.glyph), h('b', {}, cur.name), h('i', {}, '▾'));
    const opt = (k, on) => h('button', { type: 'button', role: 'option', 'aria-selected': String(on), class: 'xc-opt' + (on ? ' on' : ''), onClick: () => pickShape(k.id) }, h('span', { class: 'xc-sg' }, k.glyph), k.name);
    shapePop.replaceChildren(...GROUPS.map(([g, ids]) => h('div', { class: 'xc-sgrp' }, h('small', {}, g),
      h('div', { class: 'xc-sgrid' }, ...ids.map(info).filter(Boolean).map((k) => opt(k, o.scope !== 'none' && o.skin === k.id))))),
      h('div', { class: 'xc-sgrp' }, h('small', {}, '글자만'), h('div', { class: 'xc-sgrid' }, opt({ id: '', glyph: 'Aa', name: '카드 없음' }, o.scope === 'none'))));
    cardGrp.hidden = o.scope === 'none';
    redraws.scope?.();
  }
  shapeBtn.addEventListener('click', () => { shapePop.hidden = !shapePop.hidden; shapeBtn.setAttribute('aria-expanded', String(!shapePop.hidden)); });
  const shapeWrap = h('div', { class: 'xc-shapewrap' }, shapeBtn, shapePop);

  // ── 포인트 색 (직접 만든 컬러피커 · 없음 = 모양 고유 색) ──
  const accPick = colorPicker({ value: o.accent || '#1fd17f', title: '포인트 색', onChange(c) { o.accent = c; drawAcc(); change(); } });
  const dot = (col, name) => h('button', { type: 'button', class: 'xc-dot', style: { background: col }, title: name, 'aria-label': name,
    onClick() { o.accent = col; accPick.set(col); drawAcc(); change(); } });
  const accNone = smallBtn('없음', '포인트 색 해제 — 모양 고유 색', () => { o.accent = ''; drawAcc(); change(); });
  function drawAcc() { accNone.classList.toggle('on', !o.accent); accPick.el.classList.toggle('dim', !o.accent); }
  drawAcc();

  // ── 내 프리셋: 모양·색·글자·배경 설정을 이름 붙여 저장 ──
  const PKEY = 'loog.xc.presets';
  const readPresets = () => { try { const a = JSON.parse(storage.get(PKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const presetRow = h('div', { class: 'xc-presets' });
  const presetName = h('input', { type: 'text', maxlength: 12, placeholder: '프리셋 이름', 'aria-label': '프리셋 이름' });
  const writePresets = (a) => { storage.set(PKEY, JSON.stringify(a)); drawPresets(); };
  function applyPreset(p) {
    for (const k of [...PERSIST, 'skin', 'accent']) if (k in p.o) o[k] = p.o[k];
    Object.assign(meta.chat, p.chat);
    if (p.speakers?.length) meta.speakers = applySpkPreset(meta.speakers, { items: p.speakers }, plain());
    Object.values(redraws).forEach((f) => f()); Object.values(sliders).forEach((f) => f()); painters.forEach((f) => f());
    if (o.accent) accPick.set(o.accent);
    backPick.set(o.backColor); drawAcc(); change();
  }
  function drawPresets() {
    presetRow.replaceChildren(...readPresets().map((p, i) => h('span', { class: 'xc-preset' },
      h('button', { type: 'button', class: 'chip-btn', onClick() { applyPreset(p); toast(`'${p.name}' 적용`); } }, p.name),
      h('button', { type: 'button', class: 'chip-btn', 'aria-label': `${p.name} 삭제`, onClick() { writePresets(readPresets().filter((_, k) => k !== i)); } }, '×'))));
  }
  const presetSave = smallBtn('저장', '지금 설정을 프리셋으로 저장', () => {
    const list = readPresets(), name = presetName.value.trim() || `프리셋 ${list.length + 1}`;
    const item = { name, o: Object.fromEntries([...PERSIST, 'skin', 'accent'].map((k) => [k, o[k]])), chat: { ...meta.chat }, speakers: normSpeakers(meta.speakers) };
    writePresets([...list.filter((p) => p.name !== name), item].slice(-10));
    presetName.value = ''; toast(`'${name}' 저장됨`);
  });
  drawPresets();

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
        photo = cvs; o.bgZoom = 100; o.bgX = 0; o.bgY = 0; sliders.bgZoom?.();
        o.backdrop = 'photo'; drawBackdropSeg(); syncBack(); change();
      } catch (e) { toast('사진을 열 수 없음'); }
      fileIn.value = '';
    } });
  const pickBtn = h('button', { type: 'button', class: 'btn ghost xc-pick', onClick: () => fileIn.click() }, '사진 선택');
  const resetPos = smallBtn('위치 초기화', '확대·위치 되돌리기', () => { o.bgZoom = 100; o.bgX = 0; o.bgY = 0; sliders.bgZoom?.(); change(); });
  const photoGrp = h('div', { class: 'xc-grp' }, slider('확대', 'bgZoom'), h('div', { class: 'xc-tools' }, resetPos, h('small', { class: 'hint' }, '미리보기를 끌어서 위치 이동')));
  const dimRow = slider('어둡게', 'dim');
  const blurGrp = h('div', { class: 'xc-grp' }, slider('배경 블러', 'blur'), slider('글자 뒤 블러', 'gblur'), slider('번짐 범위', 'gpad'));
  const syncBack = () => {
    const kind = o.backdrop;
    backPick.el.hidden = kind !== 'color'; pickBtn.hidden = kind !== 'photo';
    photoGrp.hidden = !(kind === 'photo' && photo); blurGrp.hidden = !(kind === 'photo' && photo); dimRow.hidden = kind === 'none';
    stage.classList.toggle('photo', kind === 'photo' && !!photo);
  };
  const backdropSeg = h('div', { class: 'seg wrap xc-seg', role: 'radiogroup', 'aria-label': '뒷배경' });
  const drawBackdropSeg = () => backdropSeg.replaceChildren(...[['none', '투명'], ['color', '단색'], ['photo', '사진']].map(([v, name]) =>
    h('button', { type: 'button', class: o.backdrop === v ? 'on' : '', role: 'radio', 'aria-checked': String(o.backdrop === v),
      onClick() {
        o.backdrop = v; drawBackdropSeg(); syncBack();
        if (v === 'photo' && !photo) fileIn.click(); else change();
      } }, name)));
  drawBackdropSeg();
  // 미리보기를 누르면 그 자리에 커서, 끌면 글자 선택. 글 영역 밖을 끌면 사진 이동
  let drag = null, tsel = null;
  const inText = (g, cx, cy) => { const b = g.X.body; return cx >= b.x - 10 && cx <= b.x + b.w + 10 && cy >= b.y - 6 && cy <= b.y + b.h + 6; };
  host.addEventListener('pointerdown', (e) => {
    const g = geom();
    if (!g || !e.target.closest('canvas')) return;
    const [cx, cy] = toCard(g, e);
    e.preventDefault(); // 눌러도 입력칸이 포커스를 잃지 않게
    if (!(o.backdrop === 'photo' && photo) || inText(g, cx, cy)) {
      const r = hit(g, cx, cy);
      hintLine = r.atEnd ? r.li : -1; goalX = null;
      const anchor = e.shiftKey && document.activeElement === ta2 ? getSel().anchor : r.p;
      ta2.focus({ preventScroll: true }); setSel(anchor, r.p);
      tsel = { anchor }; host.setPointerCapture(e.pointerId);
      return;
    }
    // 다시 그리면 캔버스가 교체되므로, 크기는 끌기 시작할 때 한 번만 재요
    const w = g.cv.width, hh = g.cv.height, k = Math.max(w / photo.width, hh / photo.height) * (o.bgZoom / 100);
    drag = { x: e.clientX, y: e.clientY, bx: o.bgX, by: o.bgY, sc: 1 / (g.cs * (zoom?.view.z || 1)), ow: photo.width * k - w, oh: photo.height * k - hh }; host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (tsel) {
      const g = geom();
      if (!g) return;
      const [cx, cy] = toCard(g, e), r = hit(g, cx, cy);
      hintLine = r.atEnd ? r.li : -1;
      setSel(tsel.anchor, r.p);
      return;
    }
    if (!drag) return;
    const { sc, ow, oh } = drag;
    if (ow > 1) o.bgX = clamp(Math.round(drag.bx + (((e.clientX - drag.x) * sc) / (ow / 2)) * 100), -100, 100);
    if (oh > 1) o.bgY = clamp(Math.round(drag.by + (((e.clientY - drag.y) * sc) / (oh / 2)) * 100), -100, 100);
    change();
  });
  const endDrag = () => { drag = null; tsel = null; };
  host.addEventListener('pointerup', endDrag); host.addEventListener('pointercancel', endDrag);
  const wordAt = (x, y) => {
    const g = geom();
    if (!g) return null;
    const [cx, cy] = toCard(g, { clientX: x, clientY: y }), { p } = hit(g, cx, cy), ch = [...ta2.value];
    let a = p, b = p;
    while (a > 0 && !/\s/.test(ch[a - 1])) a--;
    while (b < ch.length && !/\s/.test(ch[b])) b++;
    return b > a ? [a, b] : null;
  };
  // 터치: 선택만 할 땐 키보드를 띄우지 않고, 탭하면 띄워요
  const keyboard = (on) => {
    const mode = on ? 'text' : 'none';
    if (ta2.inputMode !== mode) { ta2.blur(); ta2.inputMode = mode; }
    ta2.focus({ preventScroll: true });
  };
  zoom = touchStage(stage, host, {
    word: wordAt,
    pos(x, y) { const g = geom(); if (!g) return 0; const [cx, cy] = toCard(g, { clientX: x, clientY: y }), r = hit(g, cx, cy); hintLine = r.atEnd ? r.li : -1; goalX = null; return r.p; },
    select: (a, f) => setSel(a, f),
    otherEnd(end) { const { s: a, e: b } = getSel(); return end === 's' ? b : a; },
    finish(a, f, typing) { const keep = a == null ? getSel() : { anchor: a, focus: f }; keyboard(typing); setSel(keep.anchor, keep.focus); },
    photoDrag(x, y) {
      const g = geom();
      if (!g || !(o.backdrop === 'photo' && photo)) return false;
      const [cx, cy] = toCard(g, { clientX: x, clientY: y });
      if (inText(g, cx, cy)) return false;
      const w = g.cv.width, hh = g.cv.height, k = Math.max(w / photo.width, hh / photo.height) * (o.bgZoom / 100);
      drag = { x, y, bx: o.bgX, by: o.bgY, sc: 1 / (g.cs * zoom.view.z), ow: photo.width * k - w, oh: photo.height * k - hh };
      return true;
    },
    movePhoto(x, y) {
      if (!drag) return;
      const { sc, ow, oh } = drag;
      if (ow > 1) o.bgX = clamp(Math.round(drag.bx + (((x - drag.x) * sc) / (ow / 2)) * 100), -100, 100);
      if (oh > 1) o.bgY = clamp(Math.round(drag.by + (((y - drag.y) * sc) / (oh / 2)) * 100), -100, 100);
      change();
    },
    endDrag: () => { drag = null; },
  });
  host.addEventListener('dblclick', (e) => { // 두 번 누르면 단어 선택
    const g = geom();
    if (!g || !e.target.closest('canvas')) return;
    const [cx, cy] = toCard(g, e), { p } = hit(g, cx, cy), ch = [...ta2.value];
    let a = p, b = p;
    while (a > 0 && !/\s/.test(ch[a - 1])) a--;
    while (b < ch.length && !/\s/.test(ch[b])) b++;
    if (b > a) setSel(a, b);
  });

  // ── 글자 색: 기본 / 흰색 / 검정 / 직접 고르기 ──
  const txtPick = colorPicker({ value: '#ff4f9a', compact: true, kind: 'text', glyph: 'A', title: '글자 색 직접 고르기', onChange(c) { o.textColor = c; redraws.textColor?.(); change(); } });

  // ── 인물 · 말풍선 · 대사 (이 발췌 이미지에만) ──
  const editLines = (fn) => { // 한 줄씩 고쳐야 글자 꾸밈이 유지돼요
    for (let i = 0; i < plain().split('\n').length; i++) {
      const lines = plain().split('\n'), next = fn(lines[i], i);
      if (next !== lines[i]) { lines[i] = next; patchModel(model, lines.join('\n')); }
    }
    ta.value = ta2.value = plain(); commit();
  };
  const people = peoplePanel({ meta, textIn: ta, editLines, changed: change });
  painters.push(people.draw);
  ta.addEventListener('input', people.sync);
  ta2.addEventListener('input', people.sync);

  // ── 탭: 글 / 글자 / 모양 / 배경 ──
  cardGrp.append(
    seg('카드 범위', 'scope', [['card', '카드 전체'], ['text', '글자 줄만']]),
    slider('카드 여백', 'pad'), slider('카드 투명도', 'opacity'));
  const panes = {
    text: h('div', { class: 'xc-pane' }, ta, count,
      smallBtn('처음부터 다시', '저장된 작업을 지우고 원문으로', () => restart()),
      field('제목', 'showTitle', titleIn), field('아스키', 'showIcon'), field('이름', 'showName', authorIn), field('날짜', 'showDate', dateIn),
      people.el),
    type: h('div', { class: 'xc-pane' },
      slider('글자 크기', 'size'), slider('자간', 'ls'), slider('행간', 'lh'), slider('장평', 'sx'),
      row('글꼴', seg('글꼴', 'font', [['skin', '모양 따라'], ['ui', '고딕'], ['type', '조선굴림'], ['hand', '뚜레체']])),
      row('글자 색', seg('글자 색', 'textColor', [['auto', '자동'], ['white', '흰색'], ['black', '검정']]), txtPick.el),
      slider('선택 글자 블러', 'tblur')),
    shape: h('div', { class: 'xc-pane' },
      row('내 프리셋', presetName, presetSave), presetRow,
      row('모양', shapeWrap),
      row('포인트 색', dot('#1fd17f', '초록'), dot('#ff4f9a', '핑크'), accPick.el, accNone),
      row('비율', seg('비율', 'ratio', [['auto', '자동'], ['1:1', '1:1'], ['4:5', '4:5'], ['3:4', '3:4'], ['9:16', '9:16'], ['16:9', '16:9']])),
      cardGrp),
    back: h('div', { class: 'xc-pane' },
      row('뒷배경', backdropSeg, backPick.el, pickBtn, fileIn),
      photoGrp, dimRow, blurGrp),
  };
  drawShape(); syncBack();
  let tab = 'text';
  const tabBar = h('div', { class: 'xc-tabs', role: 'tablist' });
  const drawTabs = () => {
    tabBar.replaceChildren(...[['text', '글'], ['type', '글자'], ['shape', '모양'], ['back', '배경']].map(([id, name]) =>
      h('button', { type: 'button', role: 'tab', class: tab === id ? 'on' : '', 'aria-selected': String(tab === id), onClick() { tab = id; closePop(); drawTabs(); } }, name)));
    Object.entries(panes).forEach(([id, el]) => { el.hidden = id !== tab; });
  };
  drawTabs();
  const controls = h('div', { class: 'xc-controls' }, tabBar, ...Object.values(panes));

  // ── 미리보기 위 도구줄: 굵게·기울임·밑줄·취소선 | 글자색 · 형광펜 | 블러 · 서식 지움 | 정렬 ──
  const fbtn = (label, title, fn, cls = '', extra = {}) => h('button', { type: 'button', class: ('xc-fmtb ' + cls).trim(), title, 'aria-label': title, ...extra,
    onMousedown(e) { e.preventDefault(); }, onClick: fn }, label); // mousedown 을 막아야 글 선택이 풀리지 않아요
  const alignBtns = ['left', 'center', 'right'].map((k) => fbtn('', { left: '왼쪽 정렬', center: '가운데 정렬', right: '오른쪽 정렬' }[k], () => { o.align = k; redraws.align?.(); drawAlignBtns(); change(); }, 'f-al', { html: alignIcon(k), 'data-al': k }));
  const drawAlignBtns = () => alignBtns.forEach((b) => b.classList.toggle('on', b.dataset.al === o.align));
  const sep = () => h('i', { class: 'xc-fsep2' });
  const fmtBar = h('div', { class: 'xc-fmt', role: 'toolbar', 'aria-label': '글자 꾸미기' },
    fbtn('B', '굵게 (Ctrl+B)', () => fmt('b'), 'f-b'), fbtn('I', '기울임 (Ctrl+I)', () => fmt('i'), 'f-i'),
    fbtn('U', '밑줄 (Ctrl+U)', () => fmt('u'), 'f-u'), fbtn('S', '취소선', () => fmt('s'), 'f-s'), sep(),
    colorPicker({ value: '#ff4f9a', compact: true, kind: 'text', glyph: 'A', title: '글자 색', onChange: (c) => fmt('c', c) }).el,
    colorPicker({ value: '#ffe14d', compact: true, kind: 'hl', glyph: '가', title: '형광펜', onChange: (c) => fmt('hl', c) }).el, sep(),
    fbtn('블러', '선택한 글자 흐리게 (다시 누르면 풀림)', () => fmt('blur'), 'f-blur'), fbtn('서식 지움', '선택한 글자의 꾸밈 모두 지우기', clearFmt, 'f-x'), sep(),
    ...alignBtns);
  drawAlignBtns();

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

  // 팝업 틀
  const onKey = (e) => { if (e.key === 'Escape') { if (!shapePop.hidden) closePop(); else close(); } };
  const onDown = (e) => { if (!shapePop.hidden && !e.target.closest('.xc-shapewrap')) closePop(); };
  document.addEventListener('pointerdown', onDown);
  let unfit = null, sheet = null;
  const onPop = () => close(true);
  function close(keepHistory) {
    if (closed) return;
    closed = true; token++;
    unfit?.(); sheet?.close(); sizeRO.disconnect();
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('selectionchange', onSel);
    if (keepHistory !== true && history.state?.xc) history.back(); // 버튼으로 닫으면 쌓은 기록도 지워요
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    document.removeEventListener('pointerdown', onDown);
    document.body.classList.remove('modal-open');
    modal.remove();
    if (openDialog?.close === close) openDialog = null;
  }
  const head = h('div', { class: 'modal-head' }, h('span', { class: 'modal-t' }, h('i', {}, '▣'), '발췌 이미지'),
    h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onClick: () => close() }, '✕'));
  const headSave = h('button', { type: 'button', class: 'btn xc-headsave', onClick() {
    ta2.blur();
    sheet?.close();
    sheet = saveSheet(modal, { make: exportBlob, name: fileName, sizes: [720, 1080, 1440, 2160], size: () => o.outW, setSize(v) { o.outW = v; redraws.outW?.(); change(); } });
  } }, '저장');
  head.insertBefore(headSave, head.lastChild);
  const resSeg = seg('저장 가로 크기(px)', 'outW', [[720, '720'], [1080, '1080'], [1440, '1440'], [2160, '2160']]);
  const left = h('div', { class: 'xc-left' }, fmtBar, h('div', { class: 'xc-prev' }, stage), hint,
    h('div', { class: 'xc-actions' }, saveBtn, copyBtn, shareBtn, h('span', { class: 'xc-grow' }), h('span', { class: 'xc-dims' }), resSeg));
  const card = h('div', { class: 'modal-card xc-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': '발췌 이미지 만들기' },
    head, h('div', { class: 'xc-body' }, left, controls));
  const modal = h('div', { class: 'modal xc-modal', onClick(e) { if (e.target === modal) close(); } }, card);
  document.body.append(modal);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
  openDialog = { close };
  const sizeRO = new ResizeObserver(() => { zoom.apply(); place(); });
  sizeRO.observe(stage);
  if (window.matchMedia?.(MOBILE_Q).matches) { // 휴대폰: 뒤로가기 = 편집기 닫기
    if (!history.state?.xc) history.pushState({ ...history.state, xc: true }, '');
    window.addEventListener('popstate', onPop);
  }
  unfit = fitViewport(modal, () => requestAnimationFrame(place));
  paint();
  return { close };
}

// ───────────── 글 화면에 붙이기 (글에서 드래그 → 떠오르는 버튼) ─────────────
/** 선택한 글을 문자열로. 말풍선(@이름 내용)과 대사(이름: "말")는 원래 쓴 모양으로 되살려요 */
function selectionText(sel, range) {
  const frag = range.cloneContents();
  if (!frag.querySelector('.bub-row, .bub, .say')) return sel.toString().trim();
  const box = document.createElement('div');
  box.append(frag);
  box.querySelectorAll('.bub-row').forEach((r) => { // 이름 · 말풍선 · [시간 읽음] 을 @이름 내용 [시간 읽음] 으로
    const tag = [r.querySelector('.rd') ? '읽음' : '', r.querySelector('.tm')?.textContent || ''].filter(Boolean).join(' ');
    r.replaceWith(document.createTextNode(`\n@${r.dataset.who || ''} ${r.querySelector('.bub')?.textContent || ''}${tag ? ` [${tag}]` : ''}\n`));
  });
  box.querySelectorAll('.bub').forEach((b) => b.replaceWith(document.createTextNode(`\n${b.textContent}\n`))); // 일부만 드래그한 말풍선
  box.querySelectorAll('.say').forEach((q) => q.replaceWith(document.createTextNode(`\n${q.dataset.who ? q.dataset.who + ': ' : ''}${q.querySelector('.say-t')?.textContent ?? q.textContent}\n`)));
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
    btn.classList.toggle('docked', !!coarse);
    if (coarse) { btn.style.top = btn.style.left = ''; return; }
    let top = rect.top - 46;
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
