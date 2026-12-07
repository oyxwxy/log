// 글 형태(skin) — 에디터 선택지, 글 화면 스타일(.skin-<id>), 3D 월드에서 카메라가 향하는 오브젝트
export const SKINS = [
  { id: 'sticky',   name: 'MEMO',     ko: '메모',   world: 'ring' },
  { id: 'paper',    name: 'PAPER',    ko: '종이',   world: 'ring' },
  { id: 'dial',     name: 'DIAL',     ko: '다이얼', world: 'dial' },
  { id: 'map',      name: 'MAP',      ko: '지도',   world: 'map' },
  { id: 'slot',     name: 'SLOT',     ko: '슬롯',   world: 'slot' },
  { id: 'terminal', name: 'TERMINAL', ko: '터미널', world: 'ring' },
];
export const skinOf = (id) => SKINS.find((s) => s.id === id) || SKINS[0];

export const VISIBILITY = [
  { id: 'public',   name: '공개' },
  { id: 'unlisted', name: '링크 공개' },
  { id: 'private',  name: '비공개' },
];

// 포인트 색: 기본은 초록·핑크
export const GREEN = '#16c47f';
export const PINK = '#ff4d9d';
export const ACCENTS = [
  { id: 'green', hex: GREEN },
  { id: 'pink', hex: PINK },
  { id: 'blue', hex: '#3d8bff' },
  { id: 'violet', hex: '#8f6bff' },
  { id: 'orange', hex: '#ff8a2b' },
  { id: 'yellow', hex: '#f0c000' },
];
/** 글에 색이 없으면 id 기준으로 초록/핑크 */
export function accentFor(post) {
  if (post?.accent && /^#[0-9a-f]{6}$/i.test(post.accent)) return post.accent;
  let x = 0;
  for (const c of String(post?.id || 'x')) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x % 2 ? PINK : GREEN;
}
