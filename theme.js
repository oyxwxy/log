// 다크 모드 — 저장한 선택이 없으면 기기 설정을 따라가요. index.html 맨 위 작은 스크립트가 깜빡임 없이 먼저 적용해 둬요.
import { storage } from './util.js';

const KEY = 'loog.theme';
export const isDark = () => document.documentElement.dataset.theme === 'dark';
export const savedTheme = () => { const v = storage.get(KEY); return v === 'dark' || v === 'light' ? v : null; };
export const systemTheme = () => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

export function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0b1110' : '#ffffff');
  window.dispatchEvent(new CustomEvent('loog:theme', { detail: t }));
}
export function setTheme(t) { storage.set(KEY, t); applyTheme(t); }
export const nextTheme = () => (isDark() ? 'light' : 'dark');

// 저장한 선택이 없을 땐 기기 설정이 바뀌면 같이 바꿔요
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (!savedTheme()) applyTheme(systemTheme()); });
