# LOOG

Firebase(Auth + Firestore) + three.js ASCII 셰이더. 빌드 없음. 파일은 전부 한 폴더(평면).

## 구조
```
index.html  style.css  main.js  world.js  home.js  post.js  comments.js
editor.js  auth.js  me.js  admin.js  store.js  firebase.js  config.js
util.js  skins.js  ascii-art.js  firestore.rules  firestore.indexes.json
```
- 라우팅은 해시(`#/p/abc`). 서버 설정 불필요. GitHub Pages / Firebase Hosting 모두 동작.
- 글 접근: ☎ 다이얼 / ⌖ 지도 / ♥ 슬롯 / ✎ 메모. 목록 화면 없음. 공유는 링크.
- 폰트: 눈누 (Gmarket Sans, 아이디어회관, 네오둥근모).
- three.js 0.160 은 jsdelivr 에서 동적 로드.

## 시작
1. Firebase 콘솔 → Authentication → 이메일/비밀번호 사용
2. Firestore 생성 → `firestore.rules` 붙여넣기 → 게시. 인덱스는 `firestore.indexes.json`.
3. Authentication → 설정 → 승인된 도메인에 배포 도메인 추가.
4. 배포: 이 폴더를 그대로 GitHub Pages 에 올리거나 `firebase deploy --only hosting,firestore`.

## 첫 관리자
추천인 코드가 필요하므로 첫 계정만 수동.
1. Firestore → `invites` → 문서 ID `FIRST001`, 필드 `ownerUid`=`seed`, `ownerName`=`seed`, `createdAt`=timestamp.
2. 사이트에서 `FIRST001` 로 가입.
3. Firestore → `users/{uid}` → `role` 을 `admin` 으로 변경.
4. 이후 `ME` 화면의 추천인 코드/링크로 가입 초대.

## 이미지
- imgbb API. 키는 `config.js`.
- 업로드 전 캔버스 재인코딩(webp)으로 EXIF/GPS 등 메타데이터 전부 제거. GIF 는 확장 블록 제거. SVG 불가. 원본 파일명 미전송.
- 프로필 사진: 256px 정사각.

## 메인 OG
글별 OG 없음. 메인만.
1. `/#/admin` → SITE · MAIN OG 입력
2. 생성된 태그 복사
3. `index.html` 의 `<!--OG--> … <!--/OG-->` 교체 후 배포

## 글 옵션
- 형태: MEMO / PAPER / DIAL / MAP / SLOT / TERMINAL
- 포인트 색: 기본 초록·핑크(글 id 기준), 직접 지정 가능
- 공개: 공개 / 링크 공개 / 비공개
