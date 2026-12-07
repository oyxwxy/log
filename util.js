// ───────────── 주소(해시 라우팅) ─────────────
// 이전 사이트(Drawer)처럼 '#/경로' 방식이라 어떤 호스팅(GitHub Pages, 폴더 안, iframe 등)에서도 새로고침/직접 접속이 됩니다.
export const appHref = (p) => '#' + p;
/** 현재 위치를 '/경로?쿼리' 로 */
export const appFull = () => {
  const hsh = location.hash.slice(1);
  return hsh.startsWith('/') ? hsh : '/';
};
export const appPath = () => appFull().split('?')[0];
/** 앱 경로 → 이 사이트의 절대 URL (초대 링크 등) */
export const appUrl = (p) => location.href.split('#')[0] + '#' + p;
/** 글 공유 링크 */
export const postShareUrl = (id) => appUrl('/p/' + id);

/** localStorage가 막힌 환경에서도 에러 없이 동작 */
export const storage = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};

// ───────────── DOM helpers ─────────────
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** h('div', {class:'a', onClick(){}}, child, 'text') */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
export function s(tag, props = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function debounce(fn, ms = 150) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

// ───────────── random / ids ─────────────
export function hashStr(str) {
  let x = 2166136261;
  for (const c of String(str)) {
    x ^= c.codePointAt(0);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomString(alphabet, n) {
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  return [...buf].map((v) => alphabet[v % alphabet.length]).join('');
}
export const genId = (n = 8) => randomString('abcdefghijkmnpqrstuvwxyz23456789', n);
export const genCode = (n = 8) => randomString('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', n);

// ───────────── text helpers ─────────────
export function formatDate(ts, withTime = true) {
  const d = ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null;
  if (!d) return '방금';
  const p = (n) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  return withTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
}

export function excerpt(body, n = 120) {
  return String(body || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
}

export const clip = (str, n) => {
  const a = [...String(str ?? '')];
  return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join('');
};

/** 한글(전각)=2, 그 외=1 단위로 줄바꿈 */
export function wrapUnits(str, max = 20, maxLines = 4) {
  const chars = [...String(str ?? '').replace(/\s+/g, ' ').trim()];
  const lines = [];
  let cur = '';
  let u = 0;
  let cut = false;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = ch.charCodeAt(0) > 255 ? 2 : 1;
    if (u + w > max) {
      lines.push(cur.trim());
      cur = '';
      u = 0;
      if (lines.length === maxLines) {
        cut = true;
        break;
      }
    }
    cur += ch;
    u += w;
  }
  if (!cut && cur.trim()) lines.push(cur.trim());
  if (cut) lines[lines.length - 1] = clip(lines[lines.length - 1] + '…', 99);
  return lines.filter(Boolean);
}
export const textUnits = (str) => [...String(str)].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 1.8 : 1), 0);

// ───────────── tiny markdown ─────────────
function inline(src) {
  let t = esc(src);
  t = t.replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g, (_, a, u) => `<img src="${u}" alt="${a}" loading="lazy">`);
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, a, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${a}</a>`
  );
  t = t
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t;
}

function blocks(text) {
  const out = [];
  let para = [];
  let list = null;
  let quote = [];
  const flushP = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushL = () => {
    if (list) out.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`);
    list = null;
  };
  const flushQ = () => {
    if (quote.length) out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`);
    quote = [];
  };
  const flushAll = () => {
    flushP();
    flushL();
    flushQ();
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushAll();
      continue;
    }
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flushAll();
      const n = m[1].length + 1;
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushAll();
      out.push('<hr>');
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flushP();
      flushL();
      quote.push(m[1]);
    } else if ((m = line.match(/^[-*]\s+(.*)$/))) {
      flushP();
      flushQ();
      (list = list || []).push(m[1]);
    } else {
      flushL();
      flushQ();
      para.push(line);
    }
  }
  flushAll();
  return out.join('\n');
}

/** 안전한 미니 마크다운: # 제목, **굵게**, *기울임*, `코드`, [링크](https://), ![이미지](https://), > 인용, - 목록, ---, ```ascii 블록 */
export function mdLite(src) {
  const text = String(src ?? '').replace(/\r\n/g, '\n');
  return text
    .split(/(```[\s\S]*?```)/g)
    .map((part) => {
      if (part.length >= 6 && part.startsWith('```') && part.endsWith('```')) {
        let inner = part.slice(3, -3);
        let lang = '';
        const m = inner.match(/^([a-z]*)\n/);
        if (m) {
          lang = m[1];
          inner = inner.slice(m[0].length);
        } else inner = inner.replace(/^\n/, '');
        return `<pre class="${lang === 'ascii' ? 'ascii-art' : 'code'}">${esc(inner.replace(/\n$/, ''))}</pre>`;
      }
      return blocks(part);
    })
    .join('');
}

// ───────────── image helpers ─────────────
async function loadBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* 아래 폴백 */ }
  }
  return new Promise((res, rej) => {
    const img = new Image(); // 브라우저가 EXIF 회전을 반영해서 그림
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/** GIF: 주석/응용/텍스트 확장 블록 제거 (그래픽 제어·NETSCAPE 반복 정보만 유지) */
async function stripGif(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) throw new Error('GIF 형식 오류');
  const out = [];
  const push = (from, to) => { for (let k = from; k < to; k++) out.push(b[k]); };
  const skipSub = (p) => { while (p < b.length && b[p] !== 0) p += b[p] + 1; return p + 1; };
  let end = 13;
  if (b[10] & 0x80) end += 3 * (1 << ((b[10] & 7) + 1));
  push(0, end);
  let i = end;
  while (i < b.length) {
    const t = b[i];
    if (t === 0x3b) { out.push(0x3b); break; }
    if (t === 0x21) {
      const label = b[i + 1];
      const next = skipSub(i + 2);
      let keep = label === 0xf9;
      if (label === 0xff) keep = String.fromCharCode(...b.slice(i + 3, i + 14)) === 'NETSCAPE2.0';
      if (keep) push(i, next);
      i = next;
    } else if (t === 0x2c) {
      let p = i + 10;
      if (b[i + 9] & 0x80) p += 3 * (1 << ((b[i + 9] & 7) + 1));
      p = skipSub(p + 1);
      push(i, p);
      i = p;
    } else break;
  }
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}

/**
 * 업로드 전 이미지 정리 — EXIF·GPS·ICC·주석 등 메타데이터 전부 제거.
 * 캔버스로 다시 그려서 저장하므로 원본 파일의 부가 정보가 남지 않음 (회전 정보는 픽셀에 반영).
 * square > 0 이면 정사각 중앙 크롭(프로필용). SVG는 거부.
 */
export async function cleanImage(file, { max = 1600, quality = 0.9, square = 0 } = {}) {
  if (!/^image\//.test(file.type)) throw new Error('이미지 파일 아님');
  if (/svg/.test(file.type)) throw new Error('SVG 불가');
  if (file.type === 'image/gif' && !square) return stripGif(file);
  const bmp = await loadBitmap(file);
  let sx = 0, sy = 0, sw = bmp.width, sh = bmp.height, ow, oh;
  if (square) {
    const m = Math.min(sw, sh);
    sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m;
    ow = oh = Math.min(square, m);
  } else {
    const k = Math.min(1, max / Math.max(sw, sh));
    ow = Math.round(sw * k); oh = Math.round(sh * k);
  }
  const cv = document.createElement('canvas');
  cv.width = ow; cv.height = oh;
  cv.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, ow, oh);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', quality));
  if (!blob) throw new Error('이미지 변환 실패');
  return blob;
}

/** 이미지 → ASCII 문자열 */
export async function imageToAscii(file, cols = 80, { invert = false, ramp = ' .:-=+*#%@' } = {}) {
  const bmp = await loadBitmap(file);
  const rows = Math.max(1, Math.round((cols * bmp.height) / bmp.width / 2));
  const cv = document.createElement('canvas');
  cv.width = cols;
  cv.height = rows;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cols, rows);
  ctx.drawImage(bmp, 0, 0, cols, rows);
  const { data } = ctx.getImageData(0, 0, cols, rows);
  const chars = [...ramp];
  let out = '';
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      let l = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255; // 0 dark … 1 light
      if (!invert) l = 1 - l; // 밝은 배경 + 어두운 글자: 어두울수록 진한 문자
      line += chars[Math.min(chars.length - 1, Math.floor(l * chars.length))];
    }
    out += line.replace(/\s+$/, '') + '\n';
  }
  return out.trimEnd();
}

// ───────────── misc UI ─────────────
export function toast(msg, ms = 2400) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = h('div', { class: 'toast' }, msg);
  box.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 400);
  }, ms);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {}
    ta.remove();
    return ok;
  }
}

function upsertMeta(attr, key, content) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.setAttribute('content', content ?? '');
}

/** 클라이언트에서도 탭 제목/OG를 맞춰 둡니다. (크롤러용 OG는 Cloud Function이 주입) */
export function setMeta({ title, desc, image, url } = {}) {
  const full = title && title !== 'LOOG' ? `${title} · LOOG` : title || 'LOOG';
  document.title = full;
  if (desc != null) {
    upsertMeta('name', 'description', desc);
    upsertMeta('property', 'og:description', desc);
    upsertMeta('name', 'twitter:description', desc);
  }
  upsertMeta('property', 'og:title', title || 'LOOG');
  upsertMeta('name', 'twitter:title', title || 'LOOG');
  if (image != null) {
    upsertMeta('property', 'og:image', image);
    upsertMeta('name', 'twitter:image', image);
  }
  upsertMeta('property', 'og:url', url || location.href);
}

export const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
