# LOOG

로그를 접고, 돌리고, 펼쳐서 보관하는 사이트. 빌드 도구 없이 **파일을 한 폴더에 그대로 올리면** 동작해요 (HTML + JS 모듈 + Firebase Auth/Firestore + imgbb 이미지).

## 파일 (폴더 없이 전부 같은 곳에)
```
index.html  style.css
main.js(라우터·상단바·푸터)  util.js  config.js(imgbb 키)  firebase.js  store.js
world.js(ASCII 셰이더 3D 월드 배경)  hero3d.js(홈 상단 실제 3D 오브젝트)  nav3d.js(홈 3D 둘러보기)
home.js(공용 타임라인)  post.js  comments.js  editor.js  auth.js  me.js  user.js  admin.js
skins.js  ascii-art.js(로고·글 모양 아이콘)  colorpicker.js
firestore.rules  firestore.indexes.json
```
- 공용 타임라인: 공개 글을 모두 한 피드에 실시간(onSnapshot)으로 보여줘요.
- 글마다 포인트 색(`accent`, 기본 초록 `#1fd17f` / 핑크 `#ff4f9a`)을 고를 수 있어요. **firestore.rules 를 다시 게시**해야 저장돼요.
- 폰트는 눈누(둥근모꼴 · 게마켓산스 · 프리텐다드) CDN을 style.css 상단 @font-face 로 불러와요.

## 3D 월드 배경 (world.js)
- 다이얼 · 슬롯머신 · 접힌 지도 · 메모 링 · 종이학이 떠 있는 장면 **전체**를 ASCII 셰이더로 그려요(윤곽선도 문자로 찍힘, 포인트 색은 글자 색이 됨).
- 화면마다 카메라가 날아가요: 홈은 멀리서 보는 와이드 샷, 글/글쓰기는 그 글 모양(스킨)의 오브젝트가 옆에, 도크 모달을 열면 해당 오브젝트로. `bg.focus('dial' | 'slot' | 'map' | 'ring' | 'home' | 'away', { side })`
- 터미널 스킨 글은 어두운 장면 + 밝은 글자로 바뀌어요 (`bg.setTheme('dark')`).
- 맨 아래 푸터의 `[ ASCII ]` / `[ 3D ]` 를 누르면 ASCII 셰이더와 일반 3D 렌더링을 바꿀 수 있고, 선택은 기억돼요.
- three.js 는 CDN 에서 불러오며 실패/WebGL 미지원이면 배경만 꺼지고 사이트는 그대로 동작해요.

## 처음 세팅
1. Firebase 콘솔 → Authentication → **이메일/비밀번호** 켜기, **Firestore Database** 만들기
2. `firestore.rules` 내용을 콘솔 Firestore → 규칙에 붙여 넣고 게시 (또는 `firebase deploy --only firestore`)
3. `firestore.indexes.json` 도 배포하면 목록이 빨라져요 (없으면 자동으로 클라이언트 정렬)
4. Authentication → Settings → **승인된 도메인**에 사이트 도메인 추가 (GitHub Pages면 `아이디.github.io`)

## 첫 관리자 만들기
가입에 추천인 코드가 필요해서 첫 사람은 수동으로 만들어요.
1. Authentication → Users → 사용자 추가 → UID 복사
2. Firestore `invites` 컬렉션에 문서 ID `LOOG2026` 추가: `ownerUid`(string), `ownerName`(string), `createdAt`(timestamp)
3. Firestore `users/<UID>` 문서: `displayName`(string), `role`=`admin`, `inviteCode`(string, 아무 값), `invitedByCode`=`LOOG2026`, `createdAt`(timestamp)
4. 사이트 로그인 → 상단 **관리**에서 추천인 코드 발급, 메인 OG 설정

## 이미지
imgbb API를 써요. 키는 `config.js` 한 곳. (정적 사이트라 키는 브라우저에 노출돼요. 남용되면 재발급 후 이 값만 교체)

## 메인 링크 미리보기(OG)
카톡·트위터 같은 미리보기는 `index.html` 안의 태그만 읽어요(정적 사이트라 Firestore 값은 못 읽음).
1. 관리자 로그인 → 상단 **관리** → **사이트 · 메인 OG**에서 제목·설명·이미지를 입력
2. 아래에 만들어진 태그를 **태그 복사**
3. `index.html` 의 `<!--OG-->` ~ `<!--/OG-->` 부분을 통째로 바꿔서 다시 올리기

글마다 다른 미리보기(글별 OG)는 지원하지 않아요. 모든 글 링크가 메인 OG로 보여요.

## 메모
- 로컬 확인: `npx serve .` (파일을 더블클릭하면 모듈이 막혀서 안 열려요)
- 글이 하나도 없으면 샘플 6개가 보여요.
- 새 글 디자인 추가: `skins.js`(world = 카메라가 향할 오브젝트) + `ascii-art.js`의 `ICON` + `style.css`(`.skin-<id>`) + `firestore.rules`의 skin 목록.
- 이미지는 업로드 전에 캔버스로 다시 그려서 EXIF/GPS 등 메타데이터가 전부 지워져요(회전은 픽셀에 먼저 반영, GIF 는 메타 블록만 제거).
