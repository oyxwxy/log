// Firebase 초기화 (CDN ESM — 빌드 도구 없이 동작)
// 웹 앱용 Firebase 설정값(apiKey 등)은 공개되어도 괜찮은 값입니다.
// 실제 보안은 firestore.rules / storage.rules 와 Authentication 설정이 담당합니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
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
// 저장소(indexedDB/localStorage)가 막힌 iframe 등에서도 죽지 않도록 메모리 저장으로 폴백
export const auth = (() => {
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
    });
  } catch (e) {
    return getAuth(app);
  }
})();
export const db = getFirestore(app);

auth.languageCode = 'ko';

isSupported()
  .then((ok) => ok && getAnalytics(app))
  .catch(() => {});
