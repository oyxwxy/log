// 글 디자인(스킨) 목록 — 에디터의 선택 카드, 글 화면의 클래스, 3D 월드에서 카메라가 향하는 오브젝트(world)를 한 곳에서 관리합니다.
// 새 스킨을 추가하려면: 여기에 항목 추가 → ascii-art.js 의 ICON 에 아이콘 → style.css 에 .skin-<id> 스타일 → firestore.rules 의 skin 목록에 id 추가.
export const SKINS = [
  { id: 'sticky',   name: '메모지',   desc: '노란 포스트잇 한 장',         world: 'ring',   dark: false, glyph: '▭' },
  { id: 'paper',    name: '종이학',   desc: '접힌 종이가 펼쳐지며 열림',     world: 'ring',    dark: false, glyph: '✦' },
  { id: 'dial',     name: '다이얼',   desc: '금속 다이얼 + 오려붙인 제목',   world: 'dial',  dark: false, glyph: '◎' },
  { id: 'map',      name: '지도',     desc: '접힌 지도 위의 경로',          world: 'map', dark: false, glyph: '⌖' },
  { id: 'slot',     name: '슬롯머신', desc: '레버 달린 기계 프레임',         world: 'slot',    dark: false, glyph: '♥' },
  { id: 'terminal', name: '터미널',   desc: '검은 화면, 고정폭 글꼴',        world: 'ring',   dark: true,  glyph: '>_' },
];

export const skinOf = (id) => SKINS.find((s) => s.id === id) || SKINS[0];

export const VISIBILITY = [
  { id: 'public',   name: '공개',      desc: '메인 목록에 보이고 링크로도 열림' },
  { id: 'unlisted', name: '링크 공개', desc: '목록엔 안 보이고, 링크를 아는 사람만' },
  { id: 'private',  name: '나만 보기', desc: '나(작성자)와 관리자만' },
];
