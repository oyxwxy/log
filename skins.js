// 글 디자인(스킨) 목록 — 에디터의 선택 카드, 글 화면의 클래스, 배경 3D 모양을 한 곳에서 관리합니다.
// 새 스킨을 추가하려면: 여기에 항목 추가 → style.css 에 .post.skin-<id> / .card.skin-<id> 스타일 → postlook.js decoFor(장식) → excerpt-card.js renderCard(발췌 이미지) → ascii-art.js ICON → firestore.rules 의 skin 목록에 id 추가.
export const SKINS = [
  { id: 'sticky',   name: '메모지',   desc: '노란 포스트잇 한 장',         shape: 'knot',   dark: false, glyph: '▭' },
  { id: 'paper',    name: '종이학',   desc: '접힌 종이가 펼쳐지며 열림',     shape: 'ico',    dark: false, glyph: '✦' },
  { id: 'dial',     name: '다이얼',   desc: '금속 다이얼 + 오려붙인 제목',   shape: 'rings',  dark: false, glyph: '◎' },
  { id: 'map',      name: '지도',     desc: '접힌 지도 위의 경로',          shape: 'spiral', dark: false, glyph: '⌖' },
  { id: 'slot',     name: '슬롯머신', desc: '레버 달린 기계 프레임',         shape: 'ico',    dark: false, glyph: '♥' },
  { id: 'terminal', name: '터미널',   desc: '검은 화면, 고정폭 글꼴',        shape: 'knot',   dark: true,  glyph: '>_' },
  // 5차: 레퍼런스 스킨 — 옛날 OS 창 · 색 견본 · 이름표 · 서류철 · 구멍 뚫린 인쇄물 · 채팅창
  { id: 'win95',     name: '윈도우',     desc: '회색 창 + 파란 제목줄',          shape: 'rings',  dark: false, glyph: '▣' },
  { id: 'pantone',   name: '팬톤',       desc: '포인트 색이 견본 카드로',        shape: 'knot',   dark: false, glyph: '■' },
  { id: 'idcard',    name: '멤버카드',   desc: '목걸이 달린 이름표',             shape: 'ico',    dark: false, glyph: '◫' },
  { id: 'folder',    name: '서류철',     desc: '클립 · 포스트잇 · 도장',         shape: 'spiral', dark: false, glyph: '▤' },
  { id: 'ticket',    name: '트랙리스트', desc: '구멍 뚫린 종이 + 바코드',        shape: 'ico',    dark: false, glyph: '▥' },
  { id: 'messenger', name: '메신저',     desc: '옛날 채팅창, 말풍선 대신 한 줄', shape: 'rings',  dark: false, glyph: '☺' },
  // 6차: 남은 레퍼런스 — 딸기 노트(DS) · SD카드 · 아이폰 메모 · 피처폰 문자 · 줄노트 + 클립
  { id: 'strawberry', name: '딸기노트',  desc: '분홍 스프링 노트, 딸기 메뉴',     shape: 'spiral', dark: false, glyph: '♡' },
  { id: 'sdcard',    name: 'SD카드',     desc: '금색 단자가 달린 메모리 카드',    shape: 'ico',    dark: false, glyph: '▰' },
  { id: 'iphone',    name: '아이폰 메모', desc: '둥근 베젤 + 노란 메모 앱',       shape: 'rings',  dark: false, glyph: '▯' },
  { id: 'phone',     name: '피처폰',     desc: '주황 제목줄 문자 화면',           shape: 'knot',   dark: false, glyph: '☎' },
  { id: 'lined',     name: '줄노트',     desc: '줄 노트 + 종이 클립 · 집게',      shape: 'spiral', dark: false, glyph: '≣' },
];

export const skinOf = (id) => SKINS.find((s) => s.id === id) || SKINS[0];

// 공개 범위 — 목록(메인)에 보이는지, 누가 열 수 있는지.
// 비밀번호(잠금)와 댓글 허용은 공개 범위와 별개의 토글이라 어떤 범위에도 같이 걸 수 있어요.
export const VISIBILITY = [
  { id: 'public',   name: '공개',      desc: '' },
  { id: 'members',  name: '회원 공개', desc: '로그인한 회원에게만 보이고 열려요' },
  { id: 'unlisted', name: '링크 공개', desc: '목록엔 안 보이고, 링크를 아는 사람만' },
  { id: 'private',  name: '나만 보기', desc: '나(작성자)와 관리자만' },
];
export const visOf = (id) => VISIBILITY.find((v) => v.id === id) || VISIBILITY[0];
