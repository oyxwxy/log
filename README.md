# LOOG

로그를 접고, 돌리고, 펼쳐서 보관하는 사이트. 빌드 도구 없이 **파일을 한 폴더에 그대로 올리면** 동작해요 (HTML + JS 모듈 + Firebase Auth/Firestore + imgbb 이미지).

## 파일 (폴더 없이 전부 같은 곳에)
```
index.html  style.css
main.js(라우터·상단바)  util.js  config.js(imgbb 키)  firebase.js  store.js
ascii-bg.js(ASCII 3D 월드 배경)  hero3d.js(홈 상단 실제 3D 오브젝트)
home.js(공용 타임라인)  post.js  comments.js  editor.js  auth.js  me.js  admin.js  skins.js
firestore.rules  firestore.indexes.json
```
- 공용 타임라인: 공개 글을 모두 한 피드에 실시간(onSnapshot)으로 보여줘요.
- 글마다 포인트 색(`accent`, 기본 초록 `#1fd17f` / 핑크 `#ff4f9a`)을 고를 수 있어요. **firestore.rules 를 다시 게시**해야 저장돼요.
- 폰트는 눈누(둥근모꼴 · 게마켓산스 · 프리텐다드) CDN을 style.css 상단 @font-face 로 불러와요.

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
- 새 글 디자인 추가: `skins.js` + `skins.css`(`.skin-<id>`) + `firestore.rules`의 skin 목록.
