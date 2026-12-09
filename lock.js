// 글 비밀번호 잠금 — 서버가 없는 정적 사이트라서 본문을 브라우저에서 암호화해 저장해요.
// AES-GCM(256) + PBKDF2(SHA-256, 15만 회). 비밀번호는 어디에도 저장되지 않아요.
// 비밀번호를 잊으면 작성자도 관리자도 본문을 복구할 수 없어요. (제목·공개 범위·작성자는 암호화되지 않아요)
const te = new TextEncoder();
const td = new TextDecoder();
const ITER = 150000;

function toB64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(str) {
  const s = atob(str);
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(String(password)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** 본문을 비밀번호로 잠가요 → { body: 암호문(base64), enc: { v, salt, iv } } */
export async function lockText(text, password) {
  if (!crypto?.subtle) throw new Error('이 브라우저(주소)에서는 비밀번호 잠금을 쓸 수 없어요. https 로 열어 주세요.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(String(text ?? '')));
  return { body: toB64(cipher), enc: { v: 1, salt: toB64(salt), iv: toB64(iv) } };
}

/** 잠긴 본문을 풀어요. 비밀번호가 틀리면 throw */
export async function unlockText(body, enc, password) {
  if (!crypto?.subtle) throw new Error('이 브라우저(주소)에서는 비밀번호 잠금을 쓸 수 없어요. https 로 열어 주세요.');
  try {
    const key = await deriveKey(password, fromB64(enc.salt));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(enc.iv) }, key, fromB64(body));
    return td.decode(plain);
  } catch (e) {
    throw { code: 'app/bad-password' };
  }
}

// 이번 방문 동안만 기억해요(새로고침하면 사라져요). 글 보기 → 수정으로 갈 때 다시 묻지 않으려고.
const known = new Map();
export const rememberPw = (id, pw) => known.set(id, pw);
export const knownPw = (id) => known.get(id) || '';
export const forgetPw = (id) => known.delete(id);

// 비밀번호는 숫자만(3D 키패드로 입력). 숫자만이라 경우의 수가 적어서, 암호문을 가진 사람이 대입으로 풀어 볼 수 있어요 → 가능하면 6자리 이상을 권해요(지금은 4자리부터 허용).
// (예전에 만든 문자 비밀번호 글은 열기 화면의 '예전 비밀번호' 칸으로 열 수 있어요.)
export const MIN_PW = 4;
export const MAX_PW = 12;
export const isPin = (s) => /^\d+$/.test(String(s));
