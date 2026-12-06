// Firebase 초기화 (CDN ESM — 빌드 도구 없이 동작)
// 웹 앱용 Firebase 설정값(apiKey 등)은 공개되어도 괜찮은 값입니다.
// 실제 보안은 firestore.rules / storage.rules 와 Authentication 설정이 담당합니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import { getAnalytics, isSupported } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-analytics.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyDFoyYZfmuBjaSkgqSzHrakvwF8rr_80HI',
  authDomain: 'loog-d8cdd.firebaseapp.com',
  projectId: 'loog-d8cdd',
  storageBucket: 'loog-d8cdd.firebasestorage.app',
  messagingSenderId: '762147965819',
  appId: '1:762147965819:web:5635aea04d626b7beacbde',
  measurementId: 'G-N56CGYZPW7',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

auth.languageCode = 'ko';

isSupported()
  .then((ok) => ok && getAnalytics(app))
  .catch(() => {});
