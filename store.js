// Firebase 데이터/인증 계층 — 화면은 이 파일의 함수만 사용
import { auth, db } from './firebase.js';
import { IMGBB_KEY } from './config.js';
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut as fbSignOut, updateProfile, deleteUser, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  doc, getDoc, getDocs, setDoc, deleteDoc, updateDoc, addDoc, collection, query, where, orderBy, limit,
  onSnapshot, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { genId, genCode, cleanImage } from './util.js';

// ───────────── session ─────────────
export const session = { user: null, profile: null, ready: false };
const listeners = new Set();
export const onSession = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((f) => f(session));
export const isMember = () => !!session.profile;
export const isAdmin = () => session.profile?.role === 'admin';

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
  userCache.delete(session.user?.uid);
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
export async function signUp({ email, password, name, code }) {
  const invCode = String(code || '').trim().toUpperCase();
  const inv = await getDoc(doc(db, 'invites', invCode)).catch(() => null);
  if (!inv || !inv.exists()) throw { code: 'app/bad-invite' };
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await updateProfile(cred.user, { displayName: name });
    const myCode = genCode();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', cred.user.uid), {
      displayName: name, bio: '', avatar: '', role: 'member',
      invitedByCode: invCode, inviteCode: myCode, createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invites', myCode), { ownerUid: cred.user.uid, ownerName: name, createdAt: serverTimestamp() });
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
    'app/bad-invite': '추천인 코드 오류',
    'auth/invalid-email': '이메일 형식 오류',
    'auth/email-already-in-use': '이미 가입된 이메일',
    'auth/weak-password': '비밀번호 6자 이상',
    'auth/invalid-credential': '이메일 또는 비밀번호 불일치',
    'auth/wrong-password': '이메일 또는 비밀번호 불일치',
    'auth/user-not-found': '이메일 또는 비밀번호 불일치',
    'auth/too-many-requests': '요청 제한. 잠시 후 재시도',
    'auth/network-request-failed': '네트워크 오류',
    'permission-denied': '권한 없음',
  };
  return map[e?.code] || e?.message || '오류';
}

// ───────────── site config ─────────────
export const SITE_DEFAULT = { siteTitle: 'LOOG', tagline: '', ogTitle: 'LOOG', ogDesc: '', ogImage: '' };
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

// ───────────── users / profile ─────────────
const userCache = new Map();
export async function getUser(uid) {
  if (!uid) return null;
  if (userCache.has(uid)) return userCache.get(uid);
  let u = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    u = snap.exists() ? { uid, ...snap.data() } : null;
  } catch (e) { /* 무시 */ }
  userCache.set(uid, u);
  return u;
}
export async function saveProfile({ displayName, bio, avatar }) {
  const uid = session.user.uid;
  const data = {
    displayName: String(displayName || '').trim().slice(0, 24),
    bio: String(bio || '').trim().slice(0, 160),
    avatar: String(avatar || '').slice(0, 600),
  };
  if (!data.displayName) throw new Error('이름 필수');
  await updateDoc(doc(db, 'users', uid), data);
  await updateProfile(session.user, { displayName: data.displayName }).catch(() => {});
  await refreshProfile();
}

// ───────────── posts ─────────────
const withId = (d) => ({ id: d.id, ...d.data() });
const byDateDesc = (a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now());

export const DEMO_POSTS = [
  { id: 'demo-1', title: 'MEMO 01', skin: 'sticky', body: '샘플 글.\n\n- 본문\n- 목록' },
  { id: 'demo-2', title: 'PAPER 02', skin: 'paper', body: '샘플 글.\n\n> 인용' },
  { id: 'demo-3', title: 'DIAL 03', skin: 'dial', body: '샘플 글.' },
  { id: 'demo-4', title: 'MAP 04', skin: 'map', body: '샘플 글.\n\n## 소제목\n본문' },
  { id: 'demo-5', title: 'SLOT 05', skin: 'slot', body: '샘플 글.' },
  { id: 'demo-6', title: 'TERMINAL 06', skin: 'terminal', body: '샘플 글.\n\n```ascii\n .-"""-.\n/ .--.   \\\n| (    )  |\n \\  `--`  /\n  `-.__.-\'\n```' },
].map((p, i) => ({
  ...p, demo: true, visibility: 'public', authorName: 'LOOG', authorUid: '', accent: i % 2 ? '#ff4d9d' : '#16c47f',
  createdAt: new Date(Date.now() - i * 864e5),
}));

async function queryWithFallback(build, fallbackBuild) {
  try {
    return (await getDocs(build())).docs.map(withId);
  } catch (e) {
    if (e?.code === 'failed-precondition') {
      console.warn('Firestore 인덱스 없음 — 클라이언트 정렬로 대체. firestore.indexes.json 배포 필요.');
      return (await getDocs(fallbackBuild())).docs.map(withId).sort(byDateDesc);
    }
    throw e;
  }
}
export function listPosts(max = 150) {
  const col = collection(db, 'posts');
  return queryWithFallback(
    () => query(col, where('visibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(max)),
    () => query(col, where('visibility', '==', 'public'), limit(max))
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
  accent: /^#[0-9a-f]{6}$/i.test(d.accent || '') ? d.accent : '',
});
export async function createPost(data) {
  const id = genId(8);
  await setDoc(doc(db, 'posts', id), {
    ...cleanPost(data),
    authorUid: session.user.uid,
    authorName: session.profile?.displayName || session.user.displayName || 'anonymous',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return id;
}
export async function updatePost(id, original, data) {
  await setDoc(doc(db, 'posts', id), {
    ...cleanPost(data),
    authorUid: original.authorUid, authorName: original.authorName,
    createdAt: original.createdAt, updatedAt: serverTimestamp(),
  });
}
export const deletePost = (id) => deleteDoc(doc(db, 'posts', id));

// ───────────── comments / reactions ─────────────
export function subscribeComments(postId, cb, onError) {
  const q = query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(300));
  return onSnapshot(q, (snap) => cb(snap.docs.map(withId)), onError);
}
export async function addComment(postId, { name, body, kind = 'text' }) {
  const data = { name: String(name).trim().slice(0, 24), body: String(body).trim().slice(0, 600), kind, createdAt: serverTimestamp() };
  if (session.user) data.uid = session.user.uid;
  await addDoc(collection(db, 'posts', postId, 'comments'), data);
}
export const deleteComment = (postId, cid) => deleteDoc(doc(db, 'posts', postId, 'comments', cid));

// ───────────── images (imgbb) — 업로드 전 메타데이터 제거 필수 ─────────────
export async function uploadImage(file, opts) {
  if (!session.user) throw new Error('로그인 필요');
  const blob = await cleanImage(file, opts); // EXIF/GPS/ICC/주석 제거 후 재인코딩
  const fd = new FormData();
  fd.append('image', blob, 'image.' + (blob.type.split('/')[1] || 'webp')); // 원본 파일명도 전송하지 않음
  let res;
  try {
    res = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_KEY}`, { method: 'POST', body: fd });
  } catch (e) {
    throw new Error('imgbb 연결 실패');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error?.message || `업로드 실패 (${res.status})`);
  return json.data.url;
}

// ───────────── admin ─────────────
export async function listInvites() {
  const snap = await getDocs(query(collection(db, 'invites'), orderBy('createdAt', 'desc'), limit(300)));
  return snap.docs.map(withId);
}
export async function createInvite() {
  const code = genCode();
  await setDoc(doc(db, 'invites', code), { ownerUid: session.user.uid, ownerName: session.profile?.displayName || 'admin', createdAt: serverTimestamp() });
  return code;
}
export const deleteInvite = (code) => deleteDoc(doc(db, 'invites', code));
export async function listUsers() {
  const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(300)));
  return snap.docs.map(withId);
}
export const setUserRole = (uid, role) => updateDoc(doc(db, 'users', uid), { role });
