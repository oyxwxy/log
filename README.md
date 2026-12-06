# LOOG

로그를 접고, 돌리고, 펼쳐서 보관하는 사이트. 빌드 도구 없이 **파일을 한 폴더에 그대로 올리면** 동작해요 (HTML + JS 모듈 + Firebase Auth/Firestore + imgbb 이미지).

## 파일 (폴더 없이 전부 같은 곳에)
```
index.html  style.css  nav.css  skins.css
main.js(라우터)  util.js  config.js(imgbb 키·공유 주소)  firebase.js  store.js
ascii-bg.js(ASCII 3D 배경)  skins.js
home.js  nav-dial.js  nav-map.js  nav-slot.js  nav-board.js
post.js  comments.js  editor.js  auth.js  me.js  admin.js
firestore.rules  firestore.indexes.json  firebase.json
functions/  ← 글별 OG용(선택). GitHub에 올릴 땐 이 폴더 하나만 따로 있어요.
```
- 주소는 이전 사이트처럼 `#/p/abc` **해시 방식**이라 어디에 올려도(GitHub Pages, 하위 폴더, iframe) 새로고침/직접 접속이 돼요.
- 모든 파일은 서로를 `./파일.js` 로 불러서, 같은 폴더에만 있으면 됩니다.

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

## 링크 미리보기(OG)
- **GitHub Pages 등 정적 호스팅**: 글 링크는 `사이트주소/#/p/abc`. 크롤러는 `#` 뒤를 못 읽어서 글별 OG는 안 붙어요. (탭 제목만 바뀜) 메인 OG는 `index.html`의 `<!--OG-->` 블록을 직접 고치면 돼요.
- **Firebase Hosting + Functions(Blaze 요금제)**: 글 공유 링크가 자동으로 `https://도메인/p/abc` 가 되고, 함수가 **글별 OG / 관리자가 정한 메인 OG**를 넣어 응답해요. 사람이 열면 곧바로 `#/p/abc` 로 이동합니다.
  ```bash
  npm i -g firebase-tools && firebase login && firebase use loog-d8cdd
  (cd functions && npm install)
  firebase deploy
  ```
- GitHub Pages로 서비스하면서 OG만 Firebase에서 받고 싶다면 `config.js`의 `SHARE_BASE`에 Firebase 주소를 적어요.

## 메모
- 로컬 확인: `npx serve .` (파일을 더블클릭하면 모듈이 막혀서 안 열려요)
- 글이 하나도 없으면 샘플 6개가 보여요.
- 새 글 디자인 추가: `skins.js` + `skins.css`(`.skin-<id>`) + `firestore.rules`의 skin 목록.
