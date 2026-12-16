// Firebase 데이터/인증 계층 — 화면(views)은 이 파일의 함수만 부르면 됩니다.
import { auth, db } from './firebase.js';
import { IMGBB_KEY } from './config.js';
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  deleteUser,
  sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { genId, genCode, scanMeta, normSpeakers, normChat } from './util.js';
import { editImage } from './image-editor.js';
import { lockText } from './lock.js';

// ───────────── session ─────────────
export const session = { user: null, profile: null, ready: false };
const listeners = new Set();
export const onSession = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((f) => f(session));

export const isMember = () => !!session.profile;
export const isAdmin = () => session.profile?.role === 'admin';
/** 관리자이거나, 관리자가 '코드 공유'를 켜 준 회원 */
export const canShareInvite = () => isAdmin() || session.profile?.canInvite === true;

async function loadProfile(u) {
  if (!u) return null;
  try {
    const snap = await getDoc(doc(db, 'users', u.uid));
    return snap.exists() ? { uid: u.uid, ...snap.data() } : null;
  } catch (e) {
    console.warn('profile load failed', e);
    return null;
  }
}
export async function refreshProfile() {
  session.profile = await loadProfile(session.user);
  emit();
}

export const sessionReady = new Promise((resolve) => {
  onAuthStateChanged(auth, async (u) => {
    session.user = u;
    session.profile = await loadProfile(u);
    session.ready = true;
    emit();
    resolve();
  });
});

// ───────────── auth ─────────────
export const inviteLeft = (inv) => (inv?.maxUses == null ? Infinity : Math.max(0, inv.maxUses - (inv.uses || 0)));

export async function signUp({ email, password, name, code }) {
  const invCode = String(code || '').trim().toUpperCase();
  const invRef = doc(db, 'invites', invCode || '-');
  const inv = invCode ? await getDoc(invRef).catch(() => null) : null;
  if (!inv || !inv.exists()) throw { code: 'app/bad-invite' };
  const invData = inv.data();
  if (inviteLeft(invData) <= 0) throw { code: 'app/invite-used-up' };

  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await updateProfile(cred.user, { displayName: name });
    // 가입과 코드 사용 횟수 +1 을 한 번에 — 둘 다 성공해야 가입이 완료돼요.
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', cred.user.uid), {
      displayName: name,
      role: 'member',
      invitedByCode: invCode,
      createdAt: serverTimestamp(),
    });
    batch.update(invRef, { uses: (invData.uses || 0) + 1 });
    await batch.commit();
  } catch (e) {
    await deleteUser(cred.user).catch(() => {});
    throw e;
  }
  await refreshProfile();
}
export const signIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const signOut = () => fbSignOut(auth);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);

export function authMessage(e) {
  const map = {
    'app/bad-invite': '추천인 코드가 올바르지 않아요.',
    'app/invite-used-up': '이 추천인 코드는 사용 횟수를 모두 썼어요. 새 코드를 받아 주세요.',
    'auth/invalid-email': '이메일 형식을 확인해 주세요.',
    'auth/email-already-in-use': '이미 가입된 이메일이에요.',
    'auth/weak-password': '비밀번호는 6자 이상이어야 해요.',
    'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/wrong-password': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/user-not-found': '이메일 또는 비밀번호가 맞지 않아요.',
    'auth/too-many-requests': '시도가 너무 많아요. 잠시 후 다시 해주세요.',
    'app/bad-count': '횟수는 1 이상의 숫자로 적어 주세요.',
    'auth/network-request-failed': '네트워크 연결을 확인해 주세요.',
    'permission-denied': '가입하지 못했어요. 코드의 남은 횟수나 규칙 배포를 확인해 주세요.',
  };
  return map[e?.code] || e?.message || '알 수 없는 오류가 발생했어요.';
}

// ───────────── site config ─────────────
export const SITE_DEFAULT = {
  siteTitle: 'LOOG',
  tagline: '다이얼을 돌려, 로그를 펼쳐요',
  ogTitle: 'LOOG',
  ogDesc: '흩어진 로그를 접고, 돌리고, 펼쳐서 보관하는 곳.',
  ogImage: '',
};
let siteCache = null;
export async function getSite(force = false) {
  if (siteCache && !force) return siteCache;
  try {
    const snap = await getDoc(doc(db, 'config', 'site'));
    siteCache = { ...SITE_DEFAULT, ...(snap.exists() ? snap.data() : {}) };
  } catch (e) {
    siteCache = { ...SITE_DEFAULT };
  }
  return siteCache;
}
export async function saveSite(data) {
  await setDoc(doc(db, 'config', 'site'), { ...data, updatedAt: serverTimestamp() }, { merge: true });
  siteCache = null;
}

// ───────────── demo posts (글이 하나도 없을 때 보여줄 샘플) ─────────────
const DEMO_BODY_ASCII = [
  '```ascii',
  '   .-""""-.        ',
  '  / .--.   \\       ',
  ' | (    )   |      ',
  ' |  `--`  _ |      ',
  '  \\      (_)/      ',
  "   `-.____.-'      ",
  '```',
].join('\n');

export const DEMO_POSTS = [
  { id: 'demo-1', title: '첫 로그', authorName: 'LOOG', accent: '#1fd17f',
    body: '여기는 LOOG.\n로그를 접고, 돌리고, 펼쳐서 보관하는 작은 아카이브예요.\n\n지금 이 순간에도 오브젝트들은 천천히 돌고 있어요.' },
  { id: 'demo-2', title: 'ascii', authorName: 'void', accent: '#ff4f9a',
    body: '사진을 ASCII로 바꿔서 올릴 수 있어요.\n\n' + (DEMO_BODY_ASCII.trim().startsWith('```') ? DEMO_BODY_ASCII : '```ascii\n' + DEMO_BODY_ASCII + '\n```') },
  { id: 'demo-3', title: '색', authorName: 'naru', accent: '#1fd17f',
    body: '글마다 포인트 색을 고를 수 있어요. 기본은 초록, 핑크.' },
  { id: 'demo-4', title: '조용한 밤', authorName: 'hana', accent: '#ff4f9a',
    body: '아무도 없는 줄 알았는데 타임라인이 계속 움직이고 있네요.' },
].map((p, i) => ({ ...p, demo: true, ogTitle: '', ogDesc: '', ogImage: '', createdAt: new Date(Date.now() - i * 864e5) }));

// ───────────── posts ─────────────
const withId = (d) => ({ id: d.id, ...d.data() });
const byDateDesc = (a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now());

async function queryWithFallback(build, fallbackBuild) {
  try {
    return (await getDocs(build())).docs.map(withId);
  } catch (e) {
    if (e?.code === 'failed-precondition') {
      // 복합 인덱스가 아직 없을 때: 정렬 없이 가져와 클라이언트에서 정렬
      console.warn('Firestore 인덱스가 없어 클라이언트 정렬로 대체합니다. `firebase deploy --only firestore` 를 실행하세요.');
      return (await getDocs(fallbackBuild())).docs.map(withId).sort(byDateDesc);
    }
    throw e;
  }
}

export function listPosts(max = 120) {
  const col = collection(db, 'posts');
  return queryWithFallback(
    () => query(col, where('visibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(max)),
    () => query(col, where('visibility', '==', 'public'), limit(max))
  );
}
/** 공개 글 실시간 구독. withMembers=true(로그인한 회원)이면 '회원 공개' 글도 같이 받아 합쳐요. */
export function subscribePosts(cb, onError, max = 120, withMembers = false) {
  const col = collection(db, 'posts');
  const kinds = withMembers ? ['public', 'members'] : ['public'];
  const got = {};
  const stops = [];
  const push = () => cb(kinds.flatMap((k) => got[k] || []).sort(byDateDesc).slice(0, max));
  kinds.forEach((k) => {
    const make = (ordered) => ordered
      ? query(col, where('visibility', '==', k), orderBy('createdAt', 'desc'), limit(max))
      : query(col, where('visibility', '==', k), limit(max));
    // 회원 공개 쪽 오류(예: 규칙을 아직 안 올림)는 공개 글 목록을 막지 않게 조용히 넘겨요.
    const fail = (e) => { if (k === 'public') onError?.(e); else { console.warn('회원 공개 글을 불러오지 못했어요(규칙 배포 확인)', e); got[k] = []; push(); } };
    let un = onSnapshot(make(true), (snap) => { got[k] = snap.docs.map(withId); push(); }, (e) => {
      if (e?.code === 'failed-precondition') un = onSnapshot(make(false), (snap) => { got[k] = snap.docs.map(withId); push(); }, fail);
      else fail(e);
    });
    stops.push(() => un());
  });
  return () => stops.forEach((f) => f());
}
export function listMyPosts(uid) {
  const col = collection(db, 'posts');
  return queryWithFallback(
    () => query(col, where('authorUid', '==', uid), orderBy('createdAt', 'desc'), limit(200)),
    () => query(col, where('authorUid', '==', uid), limit(200))
  );
}
export async function listAllPosts() {
  const snap = await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(300)));
  return snap.docs.map(withId);
}
export async function getPost(id) {
  if (id.startsWith('demo-')) return DEMO_POSTS.find((p) => p.id === id) || null;
  const snap = await getDoc(doc(db, 'posts', id));
  return snap.exists() ? withId(snap) : null;
}

const cleanPost = (d) => ({
  title: String(d.title || '').trim().slice(0, 120),
  body: String(d.body || '').slice(0, 60000),
  skin: d.skin,
  visibility: d.visibility,
  noComments: !!d.noComments,
  noReactions: !!d.noReactions,
  anonymous: !!d.anonymous,
  hideText: !!d.hideText,     // 목록·링크 미리보기에서 글 가리기
  hideImages: !!d.hideImages, // 목록에선 사진을 불러오지 않고, 글에선 흐리게
  speakers: normSpeakers(d.speakers), // 대사·말풍선의 말머리 목록 { name, color, side, solid, img }
  chatOpts: normChat(d.chatOpts),     // 말풍선 사진 표시 · 대사 모양 · 따옴표 제거
  ogTitle: String(d.ogTitle || '').trim().slice(0, 120),
  ogDesc: String(d.ogDesc || '').trim().slice(0, 300),
  ogImage: String(d.ogImage || '').trim().slice(0, 600),
  ...(/^#[0-9a-fA-F]{6}$/.test(d.accent || '') ? { accent: d.accent } : {}),
});

/** 비밀번호(d.password)가 있으면 본문을 암호화해서 저장할 형태로 만들어요. */
async function sealPost(d) {
  const base = cleanPost(d);
  if (!d.password) return base;
  const sealed = await lockText(base.body, d.password);
  return { ...base, body: sealed.body, locked: true, enc: sealed.enc };
}

export const ANON_NAME = '익명';
const realName = () => session.profile?.displayName || session.user.displayName || 'anonymous';

export async function createPost(data) {
  const id = genId(8);
  await setDoc(doc(db, 'posts', id), {
    ...(await sealPost(data)),
    authorUid: session.user.uid,
    authorName: data.anonymous ? ANON_NAME : realName(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}
export async function updatePost(id, original, data) {
  // 익명 ↔ 실명 전환: 실명으로 돌릴 땐 글쓴이(관리자가 고치는 경우 그 글의 주인)의 현재 이름을 써요.
  let authorName = original.authorName;
  if (data.anonymous) authorName = ANON_NAME;
  else if (original.anonymous || original.authorName === ANON_NAME) {
    authorName = original.authorUid === session.user.uid ? realName() : ((await getUser(original.authorUid).catch(() => null))?.displayName || 'anonymous');
  }
  await setDoc(doc(db, 'posts', id), {
    ...(await sealPost({ ...data, accent: data.accent ?? original.accent })),
    authorUid: original.authorUid,
    authorName,
    createdAt: original.createdAt,
    updatedAt: serverTimestamp(),
  });
}
export const deletePost = (id) => deleteDoc(doc(db, 'posts', id));

// ───────────── comments / reactions ─────────────
export function subscribeComments(postId, cb, onError) {
  const q = query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(300));
  return onSnapshot(q, (snap) => cb(snap.docs.map(withId)), onError);
}
export async function addComment(postId, { name, body, kind = 'text' }) {
  const data = {
    name: String(name).trim().slice(0, 24),
    body: String(body).trim().slice(0, 600),
    kind,
    createdAt: serverTimestamp(),
  };
  if (session.user) data.uid = session.user.uid;
  await addDoc(collection(db, 'posts', postId, 'comments'), data);
}
export const deleteComment = (postId, cid) => deleteDoc(doc(db, 'posts', postId, 'comments', cid));

// ───────────── images (imgbb) ─────────────
/** 사진 편집기를 열어 자르고 다듬은 결과(메타데이터 없는 Blob)를 돌려줘요. 취소하면 null. */
export async function prepareImage(file, { avatar = false, title = '' } = {}) {
  if (!session.user) throw new Error('로그인이 필요해요.');
  const blob = await editImage(file, { avatar, title });
  if (!blob) return null;
  const left = await scanMeta(blob);
  if (left.length) throw new Error(`메타데이터(${left.join(', ')})가 남아 있어 올리지 않았어요.`);
  return blob;
}

/** imgbb 에 올려요 (XHR 로 진행률을 알려 줘요). 파일 이름은 무작위로 바꿔서 보내요. */
export function uploadBlob(blob, { onProgress } = {}) {
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/gif' ? 'gif' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const fd = new FormData();
  fd.append('image', blob, `${genId(12)}.${ext}`);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.imgbb.com/1/upload?key=${IMGBB_KEY}`);
    xhr.timeout = 90000;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onerror = () => reject(new Error('imgbb에 연결하지 못했어요. 네트워크를 확인해 주세요.'));
    xhr.ontimeout = () => reject(new Error('업로드가 너무 오래 걸려서 멈췄어요. 다시 시도해 주세요.'));
    xhr.onload = () => {
      let json = null;
      try { json = JSON.parse(xhr.responseText); } catch (e) { /* 아래에서 처리 */ }
      if (xhr.status >= 200 && xhr.status < 300 && json?.success) resolve(json.data.url);
      else reject(new Error(json?.error?.message || `imgbb 업로드 실패 (${xhr.status})`));
    };
    xhr.send(fd);
  });
}

/** 편집 → 업로드를 한 번에 (프로필·OG 처럼 끝까지 기다려도 되는 곳). 취소하면 null. */
export async function uploadImage(file, opts = {}) {
  const blob = await prepareImage(file, opts);
  return blob ? uploadBlob(blob, opts) : null;
}

// ───────────── admin ─────────────
export async function listInvites() {
  const snap = await getDocs(query(collection(db, 'invites'), orderBy('createdAt', 'desc'), limit(300)));
  return snap.docs.map(withId);
}
export const INVITE_MAX_ADMIN = 1000;
export const INVITE_MAX_MEMBER = 10; // 관리자가 코드 공유를 켜 준 회원이 한 코드에 줄 수 있는 최대 횟수 (firestore.rules 와 같은 값)
/** 추천인 코드 만들기 — 사용 횟수(maxUses) 필수. 관리자 또는 관리자가 '코드 공유'를 켜 준 회원만 가능 */
export async function createInvite({ maxUses = 1, memo = '' } = {}) {
  const limitN = isAdmin() ? INVITE_MAX_ADMIN : INVITE_MAX_MEMBER;
  const n = Math.round(Number(maxUses));
  if (!Number.isFinite(n) || n < 1 || n > limitN) throw { code: 'app/bad-count', limit: limitN };
  const code = genCode();
  await setDoc(doc(db, 'invites', code), {
    ownerUid: session.user.uid,
    ownerName: session.profile?.displayName || 'admin',
    createdAt: serverTimestamp(),
    maxUses: n,
    uses: 0,
    memo: String(memo || '').trim().slice(0, 40),
  });
  return code;
}
export async function listMyInvites(uid) {
  const snap = await getDocs(query(collection(db, 'invites'), where('ownerUid', '==', uid), limit(100)));
  return snap.docs.map(withId).sort(byDateDesc);
}
export const setInviteMax = (code, maxUses) => updateDoc(doc(db, 'invites', code), { maxUses });
export const deleteInvite = (code) => deleteDoc(doc(db, 'invites', code));
export async function listUsers() {
  const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(300)));
  return snap.docs.map(withId);
}
export const setCanInvite = (uid, canInvite) => updateDoc(doc(db, 'users', uid), { canInvite: !!canInvite });
export const renameUser = (uid, displayName) => updateDoc(doc(db, 'users', uid), { displayName });

// ───────────── profile ─────────────
const userCache = new Map();
export async function getUser(uid) {
  const s = await getDoc(doc(db, 'users', uid));
  const u = s.exists() ? { uid, ...s.data() } : null;
  userCache.set(uid, Promise.resolve(u));
  return u;
}
/** 타임라인에서 작성자 프로필(프사)을 가볍게 가져오기 — 같은 사람은 한 번만 읽어요 */
export function getUserCached(uid) {
  if (!uid) return Promise.resolve(null);
  if (!userCache.has(uid)) userCache.set(uid, getUser(uid).catch(() => null));
  return userCache.get(uid);
}
export async function saveProfile(uid, { displayName, bio, accent, avatar }) {
  const data = { displayName, bio, accent };
  if (avatar !== undefined) data.avatar = avatar;
  await updateDoc(doc(db, 'users', uid), data);
  userCache.delete(uid);
  await refreshProfile();
}
export async function listUserPosts(uid) {
  const snap = await getDocs(query(collection(db, 'posts'), where('authorUid', '==', uid), where('visibility', '==', 'public'), limit(100)));
  // 익명으로 쓴 글은 그 사람의 프로필에 걸리지 않아요
  return snap.docs.map(withId).filter((p) => !p.anonymous).sort(byDateDesc);
}
