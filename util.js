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
// append / prepend / replaceChildren 에 null·undefined·false 가 섞여도 "null" 글자가 화면에 찍히지 않게 걸러요
for (const name of ['append', 'prepend', 'replaceChildren']) {
  for (const proto of typeof Element === 'undefined' ? [] : [Element.prototype, DocumentFragment.prototype]) {
    const orig = proto[name];
    if (typeof orig !== 'function' || orig.__clean) continue;
    const wrapped = function (...nodes) { return orig.apply(this, nodes.flat().filter((n) => n != null && n !== false)); };
    wrapped.__clean = true;
    proto[name] = wrapped;
  }
}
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
  // 글자색 [[c:#hex]]글[[/c]] · 배경(형광펜) [[bg:#hex]]글[[/bg]] — hex 색만 받아서 안전해요
  t = t.replace(/\[\[c:(#[0-9a-fA-F]{3,8})\]\]([\s\S]*?)\[\[\/c\]\]/g, '<span style="color:$1">$2</span>');
  t = t.replace(/\[\[bg:(#[0-9a-fA-F]{3,8})\]\]([\s\S]*?)\[\[\/bg\]\]/g, '<mark class="hl" style="background:$1">$2</mark>');
  t = t.replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g, (_, a, u) => `<img src="${u}" alt="${a}" loading="lazy">`);
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, a, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${a}</a>`
  );
  t = t
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return t;
}

// 표: | 머리 | 머리 |  다음 줄이 |:--|:-:|--:| 꼴이면 표예요 (GFM). 셀 안에서도 굵게·색·링크가 먹고, \| 로 세로선 글자를 쓸 수 있어요.
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '\u0001').split('|').map((c) => c.replace(/\u0001/g, '|').trim());
const isSepRow = (line) => /\|/.test(line) && /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(line);
function renderTable(head, aligns, rows) {
  const cls = (i) => (aligns[i] === 'c' ? ' class="al-c"' : aligns[i] === 'r' ? ' class="al-r"' : '');
  const cell = (tag, c, i) => `<${tag}${cls(i)}>${inline(c)}</${tag}>`;
  const th = `<tr>${head.map((c, i) => cell('th', c, i)).join('')}</tr>`;
  const tr = rows.map((r) => `<tr>${head.map((_, i) => cell('td', r[i] ?? '', i)).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table><thead>${th}</thead><tbody>${tr}</tbody></table></div>`;
}

// 대사 한 줄: 줄 전체가 따옴표로 감싸이면 ‘대사’예요.  "안녕"   /   연인: "안녕"  (이름: 이 있으면 그 사람의 말머리)
//  1=앞부분(이름·여는 따옴표) 2=이름 3=대사 4=닫는 따옴표
export const SAY_RE = /^(\s*(?:([^\s:："“”@]{1,12})\s*[:：]\s*)?["“])(.+?)(["”]\s*)$/;
// 말풍선 한 줄:  @이름 하고 싶은 말
export const BUBBLE_RE = /^@([^\s@:："“”]{1,12})\s+(.+)$/;
// ── 붙여넣은 글에 화자만 지정하기 ──
/** 본문 한 줄 읽기 → { kind: 'bubble'|'say'|'plain'|'mixed', name, text } · 빈 줄·제목·목록·인용·표·사진·코드 자리는 null */
export function readLine(line) {
  const t = line.trim();
  if (!t || /^(#{1,3}\s|>|[-*]\s|\||!\[|⟦code:|```|-{3,}$|\*{3,}$)/.test(t)) return null;
  let m = t.match(BUBBLE_RE);
  if (m) return { kind: 'bubble', name: m[1], text: m[2] };
  m = t.match(SAY_RE);
  if (m && !(m[1].trim().endsWith('"') && m[3].includes('"'))) return { kind: 'say', name: m[2] || '', text: m[3] };
  return { kind: /["“”]/.test(t) && !/^["“][^"“”]*["”]$/.test(t) ? 'mixed' : 'plain', name: '', text: t };
}
/** 한 줄의 화자를 바꿔 써요. idx < 0 이면 보통 글(지문)로. names = 말머리 이름 목록 */
export function writeLine(line, idx, names, kind, def = names[0]) {
  const p = readLine(line);
  if (!p || p.kind === 'mixed') return line;
  let text = p.text;
  const pre = p.kind === 'plain' || p.kind === 'mixed' ? text.match(/^([^\s:："“”@]{1,12})\s*[:：]\s*(.+)$/) : null;
  if (pre && names.includes(pre[1])) text = pre[2]; // '이름: 대사' 로 붙여넣은 줄
  if (idx < 0) return text;
  if (kind === 'bubble') return `@${names[idx]} ${text.replace(/^["“](.*)["”]$/, '$1')}`;
  return `${names[idx] === def ? '' : names[idx] + ': '}"${text.replace(/^["“](.*)["”]$/, '$1').replace(/"/g, "'")}"`;
}
export const SPEAKER_COLORS = ['#111513', '#2f6fe0', '#e0368a', '#1a9e5a', '#7a4fe0', '#e07a1a'];
/** 글자 위에서 읽기 좋은 글자색(밝은 바탕 → 검정, 어두운 바탕 → 흰색) */
export function readableOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? '#111513' : '#ffffff';
}
// 말풍선 프로필 사진은 글에 같이 저장되는 작은 data 이미지(96px)만 받아요 — 외부 주소는 캔버스 저장을 막아서 안 써요
const IMG_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{20,30000}$/;
const SAY_MODES = ['plain', 'script', 'profile'];
/** 말풍선·대사 표시 설정: avatar = 프로필 사진 표시 · say = 대사 모양('plain' 기본 | 'script' 이름 | 대사 | 'profile' 사진 | 대사) · unquote = 따옴표 자동 제거 */
export const normChat = (o) => {
  o = o && typeof o === 'object' ? o : {};
  return { avatar: !!o.avatar, say: SAY_MODES.includes(o.say) ? o.say : 'plain', unquote: !!o.unquote, sayOn: o.sayOn !== false };
};
/** 저장용: sayOn 은 껐을 때만 남겨요(켠 상태의 글은 예전 보안 규칙으로도 올라가게) */
export const packChat = (o) => { const c = normChat(o); if (c.sayOn) delete c.sayOn; return c; };
// ── 인물 설정 도우미 ── noSay / noBub = 대사 · 말풍선 목록에서 따로 지운 표시(색 · 사진은 함께 써요)
export const hiddenKey = (kind) => (kind === 'say' ? 'noSay' : 'noBub');
export const defaultSayName = (list) => list.find((x) => !x.noSay)?.name || '';
const escRe = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 본문 한 줄의 말한 사람 이름 바꾸기 (@이름 … / 이름: "…") */
export const renameLine = (line, from, to) => line
  .replace(new RegExp(`^(\\s*@)${escRe(from)}(?=\\s)`), (m, a) => a + to)
  .replace(new RegExp(`^(\\s*)${escRe(from)}(?=\\s*[:：]\\s*["“])`), (m, a) => a + to);
/** 이름 없는 대사 줄에 이름을 적어 둬요 — 기본 화자가 바뀌어도 말한 사람이 그대로이게 */
export const nameSayLine = (line, name) => { const p = readLine(line); return p?.kind === 'say' && !p.name ? `${name}: ${line.trim()}` : line; };
/** 한쪽 목록에서만 지워요. 양쪽에서 지웠고 글에도 안 쓰이면 완전히 삭제 */
export function hideSpeaker(list, name, kind, text) {
  return list.map((x) => (x.name === name ? { ...x, [hiddenKey(kind)]: true } : x))
    .filter((x) => !(x.name === name && x.noSay && x.noBub && !text.split('\n').some((ln) => readLine(ln)?.name === name)));
}
// ── 인물 프리셋(글쓰기 · 발췌가 함께 써요): 이름 · 사진 · 색 · 쪽 · 채움 · 표시 방식 ──
const PRE_KEY = 'loog.spk.presets';
export function readSpkPresets() {
  try { const a = JSON.parse(storage.get(PRE_KEY) || '[]'); return Array.isArray(a) ? a.slice(0, 6) : []; } catch (e) { return []; }
}
export const writeSpkPresets = (a) => storage.set(PRE_KEY, JSON.stringify(a));
export const makeSpkPreset = (name, speakers, chat) => ({ name, items: normSpeakers(speakers), chat: normChat(chat) });
/** 프리셋의 인물로 바꿔요. 프리셋에 없지만 글에 나오는 인물은 뒤에 남겨요.
 *  이름 없이 저장된 예전 프리셋은 색 · 쪽 · 채움만 순서대로 입혀요. */
export function applySpkPreset(speakers, preset, text) {
  const items = Array.isArray(preset?.items) ? preset.items : [];
  if (!items.some((x) => x?.name)) {
    return speakers.map((sp, i) => ({ ...sp, color: items[i]?.color || '', side: items[i]?.side || '', solid: !!items[i]?.solid }));
  }
  const next = normSpeakers(items);
  const inText = new Set(String(text).split('\n').map((ln) => readLine(ln)?.name).filter(Boolean));
  return normSpeakers([...next, ...speakers.filter((x) => inText.has(x.name) && !next.some((n) => n.name === x.name))]);
}
// ── 내 기본값(이 브라우저에 저장) ──
const DEF_KEY = 'loog.spk.default';
export function readTalkDefaults() {
  let d = null;
  try { d = JSON.parse(storage.get(DEF_KEY) || 'null'); } catch (e) { d = null; }
  return d ? { speakers: normSpeakers(d.speakers), chat: normChat(d.chat) } : null;
}
export const saveTalkDefaults = (speakers, chat) => storage.set(DEF_KEY, JSON.stringify({ speakers: normSpeakers(speakers), chat: normChat(chat) }));
export const clearTalkDefaults = () => storage.set(DEF_KEY, 'null');
let OPT = normChat();
/** 말풍선 줄 끝의 [시간] 을 떼어내요 — [오후 3:20] · [읽음] · [오후 3:20 읽음] */
export function bubbleParts(rest) {
  const m = rest.match(/\s*\[([^\[\]]{1,20})\]\s*$/);
  if (!m || !rest.slice(0, m.index).trim()) return { text: rest, time: '', read: false };
  const raw = m[1].trim(), read = raw.includes('읽음');
  return { text: rest.slice(0, m.index), time: raw.replace('읽음', '').replace(/[·|,]/g, ' ').replace(/\s+/g, ' ').trim(), read };
}
/** 말머리 목록을 { name, color, side, solid, img } 로 정리해요(글마다 최대 6개).
 *  color '' = 자동(순서대로 검정·파랑·분홍…) · side 'r' | 'l' | '' = 자동(첫 번째는 오른쪽, 나머지는 왼쪽) · solid = 말풍선을 진한 색으로 채움.
 *  예전 글의 이름 문자열 목록도 받아요. */
export function normSpeakers(list) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const o = x && typeof x === 'object' ? x : {};
    const name = String(x && typeof x === 'object' ? o.name ?? o.n ?? '' : x ?? '').replace(/[\s:："“”@]/g, '').slice(0, 12);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const color = isHex6(o.color ?? o.c) ? (o.color ?? o.c).toLowerCase() : '';
    const sd = o.side ?? o.s;
    out.push({ name, color, side: sd === 'r' || sd === 'l' ? sd : '', solid: !!o.solid, img: IMG_RE.test(o.img) ? o.img : '',
      ...(SAY_MODES.includes(o.say) ? { say: o.say } : {}), ...(o.noSay ? { noSay: true } : {}), ...(o.noBub ? { noBub: true } : {}) });
    if (out.length >= 6) break;
  }
  return out;
}
/** 말머리 목록(글마다 최대 6개) — 순서가 기본 색·말풍선 쪽을 정해요(첫 번째 = 글쓴이 = 오른쪽/검정) */
let SPK = { list: [], names: [], seen: new Map(), def: '' };
const makeSpk = (list) => { const l = normSpeakers(list); return { list: l, names: l.map((x) => x.name), seen: new Map(), def: defaultSayName(l) }; };
export const makeSpeakers = makeSpk;
/** 이름 → { who, s(0~5 기본 색 번호), color, side, solid }. 이름이 없으면 첫 번째 말머리(없으면 글쓴이) */
export function speakerOf(name, spk = SPK) {
  const k = name || spk.def;
  if (!k) return { who: '', s: 0, color: '', side: 'r', solid: false, img: '' };
  let i = spk.names.indexOf(k);
  const cfg = i >= 0 ? spk.list[i] : null;
  if (i < 0) { if (!spk.seen.has(k)) spk.seen.set(k, spk.names.length + spk.seen.size); i = spk.seen.get(k); }
  if (!cfg && spk.names.length) return { who: k, s: i % 6, color: '#7b8480', side: 'l', solid: false, img: '' }; // 주요 인물이 아니면 회색
  return { who: k, s: i % 6, color: cfg?.color || '', side: cfg?.side || (i === 0 ? 'r' : 'l'), solid: !!cfg?.solid, img: cfg?.img || '', say: cfg?.say || '' };
}
/** 말풍선 한 개의 색 변수(색을 지정했을 때만) */
function bubStyle(color, solid) {
  if (!color) return '';
  return solid ? `--bb:${color};--bt:${readableOn(color)};--bl:${readableOn(color)}` : `--bb:${mixHex(color, 22, '#ffffff')};--bt:#111513;--bl:${mixHex(color, 70, '#000000')}`;
}
/** 문단 한 줄이 대사면 말머리 정보가 붙은 span 으로, 아니면 보통 글로 */
function sayLine(line) {
  const m = line.match(SAY_RE);
  const open = m ? m[1].trim().slice(-1) : '';
  if (!OPT.sayOn || !m || (open === '"' && m[3].includes('"'))) return { html: inline(line) }; // "안녕" 그가 말했다 "잘가" 같은 줄은 대사로 보지 않아요
  const { who, s, color, img, say } = speakerOf(m[2]);
  const mode = say || OPT.say, text = `<span class="say-t"><span class="qm">${esc(open)}</span>${inline(m[3])}<span class="qm">${esc(m[4].trim())}</span></span>`;
  const head = mode === 'script' ? `<span class="say-h${who ? '' : ' me'}"${color ? ` style="color:${color}"` : ''}>${esc(who)}</span>`
    : mode === 'profile' ? (img ? `<img class="say-av" src="${img}" alt="${esc(who)}">` : `<span class="say-av ini">${esc((who || '나').slice(0, 1))}</span>`) : '';
  return { say: true, html: `<span class="say${mode !== 'plain' ? ` say-${mode}` : ''}${OPT.unquote ? ' unq' : ''}"${who ? ` data-who="${esc(who)}"` : ''} data-s="${s}"${color ? ` style="color:${color}"` : ''}>${head}${text}</span>` };
}

function blocks(text) {
  const out = [];
  let chat = []; // 이어진 말풍선 줄들
  let chatPrev = ''; // 바로 앞 말풍선의 말한 사람 — 같은 사람이 이어 말하면 이름·꼬리·사진을 생략해요
  let para = [];
  let list = null; // { t: 'ul' | 'ol', items: [] }
  let quote = [];
  const flushP = () => {
    if (para.length) {
      const parts = para.map(sayLine); // 대사 줄은 블록이라 앞뒤에 <br> 을 넣지 않아요
      let html = '';
      parts.forEach((p, i) => { if (i && !p.say && !parts[i - 1].say) html += '<br>'; html += p.html; });
      out.push(`<p>${html}</p>`);
    }
    para = [];
  };
  const flushC = () => {
    if (chat.length) out.push(`<div class="chat">${chat.join('')}</div>`);
    chat = []; chatPrev = '';
  };
  const flushL = () => {
    if (list) out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.t}>`);
    list = null;
  };
  const flushQ = () => {
    if (quote.length) out.push(`<blockquote${quote[0].startsWith('↪ ') ? ' class="q-post"' : ''}>${quote.map(inline).join('<br>')}</blockquote>`);
    quote = [];
  };
  const flushAll = () => {
    flushC();
    flushP();
    flushL();
    flushQ();
  };
  const pushItem = (t, item) => {
    flushP();
    flushQ();
    if (list && list.t !== t) flushL();
    (list = list || { t, items: [] }).items.push(item);
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (!line.trim()) {
      flushAll();
      continue;
    }
    let m;
    const bub = line.match(BUBBLE_RE);
    if (bub) { // 말풍선: 이어진 줄은 한 묶음으로, 첫 번째 말머리는 오른쪽
      flushP(); flushL(); flushQ();
      const { s, color, side, solid } = speakerOf(bub[1]), st = bubStyle(color, solid);
      const { text: bt, time, read } = bubbleParts(bub[2]), cont = chatPrev === bub[1], img = speakerOf(bub[1]).img;
      chatPrev = bub[1];
      const av = OPT.avatar && img ? (cont ? '<span class="bub-av ph"></span>' : `<img class="bub-av" src="${img}" alt="${esc(bub[1])}">`) : '';
      const meta = time || read ? `<span class="bub-meta">${read ? '<i class="rd">읽음</i>' : ''}${time ? `<i class="tm">${esc(time)}</i>` : ''}</span>` : '';
      chat.push(`<div class="bub-row s${s} ${side}${cont ? ' cont' : ''}" data-who="${esc(bub[1])}"${st ? ` style="${st}"` : ''}>${av}<div class="bub-col">${cont ? '' : `<b class="bub-name">${esc(bub[1])}</b>`}<div class="bub-line"><div class="bub s${s} ${side}">${inline(bt)}</div>${meta}</div></div></div>`);
      continue;
    }
    flushC();
    if (line.includes('|') && i + 1 < lines.length && isSepRow(lines[i + 1])) {
      flushAll();
      const head = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'c' : c.endsWith(':') ? 'r' : ''));
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(splitRow(lines[i++]));
      i -= 1;
      out.push(renderTable(head, aligns, rows));
    } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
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
    } else if ((m = line.match(/^[-*]\s+(.*)$/))) pushItem('ul', m[1]);
    else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) pushItem('ol', m[1]);
    else {
      flushL();
      flushQ();
      para.push(line);
    }
  }
  flushAll();
  return out.join('\n');
}

/** 안전한 미니 마크다운: # 제목, **굵게**, *기울임*, ~~취소선~~, `코드`, 표(GFM), 1. 번호 목록, [링크](https://), ![이미지](https://), > 인용, - 목록, ---, ```ascii 블록,
 *  [[c:#hex]]글자색[[/c]], [[bg:#hex]]배경[[/bg]], ```html 블록(격리된 창에서 그려져요 — 스크립트·폼·외부 이동은 막혀 있어요).
 *  embed:false 면 html 블록을 그리지 않고 코드로만 보여 줘요(타임라인 카드처럼 가벼워야 하는 곳).
 *  speakers: 말머리 목록(대사·말풍선의 색과 쪽을 정해요).
 *  hideImages / veil: 사진 미리보기 방지(위 참고). ```html 360 처럼 언어 뒤에 숫자를 쓰면 그 높이(px)로 그려요. */
export function mdLite(src, { embed = true, hideImages = false, veil = false, speakers = [], chat = null } = {}) {
  const text = String(src ?? '').replace(/\r\n/g, '\n');
  SPK = makeSpk(speakers);
  OPT = normChat(chat);
  const html = text
    .split(/(```[\s\S]*?```)/g)
    .map((part) => {
      if (part.length >= 6 && part.startsWith('```') && part.endsWith('```')) {
        let inner = part.slice(3, -3);
        let lang = '', boxH = 280;
        const m = inner.match(/^([a-z]*)(?: (\d{2,3}))?\n/);
        if (m) {
          lang = m[1];
          if (m[2]) boxH = Math.max(120, Math.min(800, Number(m[2])));
          inner = inner.slice(m[0].length);
        } else inner = inner.replace(/^\n/, '');
        const code = inner.replace(/\n$/, '');
        if (lang === 'html' && embed) {
          // sandbox="" = 스크립트·폼·팝업·같은 출처 접근 전부 금지. srcdoc 은 esc 로 속성에서 빠져나갈 수 없게 해요.
          return `<figure class="html-block"><iframe sandbox="allow-same-origin" referrerpolicy="no-referrer" loading="lazy" title="HTML 블록" srcdoc="${esc(`<!doctype html><meta charset="utf-8"><base target="_blank"><style>html{scrollbar-width:none;-ms-overflow-style:none}::-webkit-scrollbar{width:0;height:0;display:none}html,body{margin:0;background:transparent;font:15px/1.6 system-ui,sans-serif;color:#222}body{display:flow-root}img{max-width:100%}</style>` + code)}"></iframe></figure>`;
        }
        return `<pre class="${lang === 'ascii' ? 'ascii-art' : 'code'}">${esc(code)}</pre>`;
      }
      return blocks(part);
    })
    .join('');
  // 사진 미리보기 방지: hideImages = 사진을 아예 불러오지 않고 자리만, veil = 흐리게 가렸다가 눌러야 보여요
  if (hideImages) return html.replace(/<img src="[^"]*" alt="([^"]*)" loading="lazy">/g, (_, a) => `<span class="img-ph">[사진${a ? ' · ' + a : ''}]</span>`);
  if (veil) return html.replace(/<img src="([^"]*)" alt="([^"]*)" loading="lazy">/g, '<img class="veil" src="$1" alt="$2" loading="lazy" tabindex="0" role="button" aria-label="가려진 사진 — 눌러서 보기">');
  return html;
}

// ───────────── image helpers ─────────────
export async function loadBitmap(file) {
  // imageOrientation: EXIF 회전값을 그림에 먼저 반영해요 (그 뒤 메타데이터는 캔버스에서 사라져요)
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* 아래 <img> 방식으로 */ }
  }
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/** 업로드 전 긴 변을 max px로 줄입니다. gif/svg는 그대로. */
// 모든 업로드 이미지는 캔버스로 다시 그려서 내보내므로 EXIF(위치·기기·촬영시각)·ICC·XMP 같은 메타데이터가 남지 않습니다.
// (EXIF 회전값은 그림에 먼저 반영됩니다.) GIF는 움직임을 지키려고 프레임은 그대로 두고 메타데이터 블록만 걸러냅니다.
export async function sanitizeGif(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(b[0], b[1], b[2]) !== 'GIF') throw new Error('올바른 GIF가 아니에요.');
  const parts = [];
  const take = (i, j) => parts.push(b.subarray(i, j));
  let p = 0;
  take(0, 6); p = 6;
  const flags = b[p + 4];
  take(p, p + 7); p += 7;
  if (flags & 0x80) { const n = 3 * (1 << ((flags & 7) + 1)); take(p, p + n); p += n; }
  while (p < b.length) {
    const t = b[p];
    if (t === 0x3b) { parts.push(new Uint8Array([0x3b])); break; }
    if (t === 0x2c) {
      const f = b[p + 9];
      let len = 10;
      if (f & 0x80) len += 3 * (1 << ((f & 7) + 1));
      take(p, p + len); p += len;
      take(p, p + 1); p += 1;
      while (b[p] !== 0) { const n = b[p]; take(p, p + n + 1); p += n + 1; }
      take(p, p + 1); p += 1;
      continue;
    }
    if (t === 0x21) {
      const label = b[p + 1];
      let q = p + 2;
      while (b[q] !== 0) q += b[q] + 1;
      q += 1;
      const netscape = label === 0xff && String.fromCharCode(...b.subarray(p + 3, p + 14)) === 'NETSCAPE2.0';
      if (label === 0xf9 || netscape) take(p, q);
      p = q;
      continue;
    }
    break;
  }
  return new Blob(parts, { type: 'image/gif' });
}

async function bitmapToBlob(bmp, w, hgt, sx, sy, sw, sh, file, quality) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hgt;
  const g = cv.getContext('2d');
  g.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, hgt);
  const type = file.type === 'image/png' || file.type === 'image/svg+xml' ? 'image/png' : 'image/webp';
  const blob = await new Promise((r) => cv.toBlob(r, type, quality));
  if (!blob) throw new Error('이미지를 처리하지 못했어요.');
  return blob;
}

export async function resizeImage(file, max = 1600, quality = 0.88) {
  if (file.type === 'image/gif') return sanitizeGif(file);
  const bmp = await loadBitmap(file);
  const w = bmp.width, hgt = bmp.height;
  if (!w || !hgt) throw new Error('이미지 크기를 읽지 못했어요.');
  const k = Math.min(1, max / Math.max(w, hgt));
  return bitmapToBlob(bmp, Math.round(w * k), Math.round(hgt * k), 0, 0, w, hgt, file, quality);
}

/** 프로필 사진: 가운데를 정사각형으로 잘라 size×size 로 (메타데이터 제거 포함) */
export async function squareImage(file, size = 384) {
  if (file.type === 'image/gif') return sanitizeGif(file);
  const bmp = await loadBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  if (!side) throw new Error('이미지 크기를 읽지 못했어요.');
  const out = Math.min(size, side);
  return bitmapToBlob(bmp, out, out, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, file, 0.9);
}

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


// ───────────── 메타데이터 검사 ─────────────
/**
 * 올릴 파일에 EXIF · XMP · ICC · 텍스트(설명/작성자) 같은 메타데이터가 남아 있는지 바이트를 직접 훑어요.
 * 남은 것의 이름 목록을 돌려줘요 (빈 배열이면 깨끗).
 */
export async function scanMeta(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const found = [];
  const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8) {                       // JPEG
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const m = b[i + 1];
      if (m === 0xd9 || m === 0xda) break;                    // 이미지 데이터 시작 — 그 앞이 메타데이터 자리
      if (m === 0xff) { i++; continue; }
      if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe1) found.push(ascii(i + 4, 4) === 'Exif' ? 'EXIF' : 'XMP');
      else if (m === 0xe2 && ascii(i + 4, 11) === 'ICC_PROFILE') found.push('ICC');
      else if (m === 0xed) found.push('IPTC');
      else if (m === 0xfe) found.push('주석');
      i += 2 + len;
    }
  } else if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') {            // PNG
    let i = 8;
    while (i + 8 <= b.length) {
      const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
      const type = ascii(i + 4, 4);
      if (['eXIf', 'tEXt', 'iTXt', 'zTXt', 'iCCP'].includes(type)) found.push(type === 'eXIf' ? 'EXIF' : type === 'iCCP' ? 'ICC' : '텍스트');
      if (type === 'IEND') break;
      i += 12 + len;
    }
  } else if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {  // WebP
    let i = 12;
    while (i + 8 <= b.length) {
      const type = ascii(i, 4);
      const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
      if (type === 'EXIF') found.push('EXIF');
      else if (type === 'XMP ') found.push('XMP');
      else if (type === 'ICCP') found.push('ICC');
      i += 8 + len + (len & 1);
    }
  } else if (ascii(0, 3) === 'GIF') {                          // GIF: 주석 · 응용 확장(NETSCAPE 제외)
    const flags = b[10];
    let p = 13 + (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0);
    while (p < b.length && b[p] !== 0x3b) {
      if (b[p] === 0x21) {
        const label = b[p + 1];
        let q = p + 2;
        if (label === 0xfe) found.push('주석');
        if (label === 0xff && ascii(p + 3, 11) !== 'NETSCAPE2.0') found.push('XMP');
        while (q < b.length && b[q] !== 0) q += b[q] + 1;
        p = q + 1;
      } else if (b[p] === 0x2c) {
        const f = b[p + 9];
        p += 10 + (f & 0x80 ? 3 * (1 << ((f & 7) + 1)) : 0) + 1;
        while (p < b.length && b[p] !== 0) p += b[p] + 1;
        p += 1;
      } else break;
    }
  }
  return [...new Set(found)];
}

/**
 * 인코더가 몰래 넣는 메타데이터 블록을 직접 잘라 내요. (예: 크롬은 캔버스 WebP 에 ICC 색 프로필 청크를 넣어요)
 * WebP: ICCP · EXIF · XMP 청크 제거 + VP8X 플래그 정리 / JPEG: APP1·APP2(ICC)·APP13·COM 제거.
 */
export async function stripMeta(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const ascii = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const parts = [b.subarray(0, 12)];
    let i = 12;
    while (i + 8 <= b.length) {
      const type = ascii(i, 4);
      const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
      const end = Math.min(b.length, i + 8 + len + (len & 1));
      if (!['ICCP', 'EXIF', 'XMP '].includes(type)) {
        const chunk = b.slice(i, end);
        if (type === 'VP8X') chunk[8] &= ~(0x20 | 0x08 | 0x04); // ICC · EXIF · XMP 플래그 끄기
        parts.push(chunk);
      }
      i = end;
    }
    const total = parts.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    parts.forEach((p) => { out.set(p, o); o += p.length; });
    const size = total - 8;
    out[4] = size & 255; out[5] = (size >> 8) & 255; out[6] = (size >> 16) & 255; out[7] = (size >>> 24) & 255;
    return new Blob([out], { type: 'image/webp' });
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    const parts = [b.subarray(0, 2)];
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const m = b[i + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = (b[i + 2] << 8) | b[i + 3];
      if (!(m === 0xe1 || m === 0xe2 || m === 0xed || m === 0xfe)) parts.push(b.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    parts.push(b.subarray(i));
    return new Blob(parts, { type: 'image/jpeg' });
  }
  return blob;
}

/** 팝업 카드를 손잡이(헤더)로 끌어 옮길 수 있게 해요. 화면 밖으로는 못 나가요. (translate 속성이라 등장 애니메이션과 안 부딪혀요) */
export function makeDraggable(card, handle) {
  let x = 0, y = 0;
  handle.classList.add('drag-handle');
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('button, a, input')) return;
    e.preventDefault();
    handle.setPointerCapture?.(e.pointerId);
    const r = card.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = x, oy = y;
    const minX = ox - r.left, maxX = ox + (window.innerWidth - r.right);
    const minY = oy - r.top, maxY = oy + (window.innerHeight - 60 - r.top);
    card.classList.add('dragging');
    const move = (ev) => {
      x = Math.min(maxX, Math.max(minX, ox + ev.clientX - sx));
      y = Math.min(maxY, Math.max(minY, oy + ev.clientY - sy));
      card.style.translate = `${x}px ${y}px`;
    };
    const up = () => {
      card.classList.remove('dragging');
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}


// ───────────── 포인트 색 → 스킨 색 팔레트 ─────────────
const HEX6 = /^#[0-9a-fA-F]{6}$/;
export const isHex6 = (c) => HEX6.test(c || '');
/** a 색 pct% + b 색 → '#rrggbb' */
export function mixHex(a, pct, b) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const A = p(a), B = p(b), t = pct / 100;
  return '#' + A.map((v, i) => Math.round(v * t + B[i] * (1 - t)).toString(16).padStart(2, '0')).join('');
}
/** 포인트 색 하나에서 스킨이 쓰는 색조를 뽑아요: k1~k3 밝은 색조, k4 포인트 색, k5~k6 어두운 색조, k7~k8 어두운 바탕 */
export function accentPalette(hex) {
  return { k1: mixHex(hex, 16, '#ffffff'), k2: mixHex(hex, 30, '#ffffff'), k3: mixHex(hex, 52, '#ffffff'), k4: hex,
    k5: mixHex(hex, 78, '#000000'), k6: mixHex(hex, 30, '#000000'), k7: mixHex(hex, 16, '#1c1b1a'), k8: mixHex(hex, 20, '#3a3937') };
}
/** 글·카드의 style 속성에 넣는 포인트 색 변수. 포인트 색이 없으면 --acc 만(스킨 고유 색이 그대로 나와요) */
export function accentStyle(accent, fallback = '#1fd17f') {
  if (!isHex6(accent)) return `--acc:${fallback}`;
  return `--acc:${accent};--acc-set:${accent};` + Object.entries(accentPalette(accent)).map(([k, v]) => `--${k}:${v}`).join(';');
}

// HTML 블록 높이를 내용에 맞춰요. 스크립트는 계속 막혀 있어요(allow-scripts 없음)
if (typeof document !== 'undefined') document.addEventListener('load', (e) => {
  const f = e.target;
  if (f?.tagName !== 'IFRAME' || !f.closest('.html-block')) return;
  const body = f.contentDocument?.body;
  if (!body) return;
  body.style.color = getComputedStyle(f.parentElement).color;
  const fit = () => { f.style.height = `${Math.ceil(body.getBoundingClientRect().height) + 2}px`; };
  fit(); new ResizeObserver(fit).observe(body);
}, true);
