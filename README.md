# LOOG

로그를 접고, 돌리고, 펼쳐서 보관하는 사이트. 빌드 도구 없이 **파일을 한 폴더에 그대로 올리면** 동작해요 (HTML + JS 모듈 + Firebase Auth/Firestore + imgbb 이미지).

## 파일 (폴더 없이 전부 같은 곳에)
```
index.html  style.css
main.js(라우터·상단바)  util.js  config.js(imgbb 키)  firebase.js  store.js
ascii-bg.js(ASCII 3D 월드 배경)  hero3d.js(홈 상단 실제 3D 오브젝트)
home.js(공용 타임라인)  post.js  comments.js  editor.js  auth.js  me.js  admin.js  invite-ui.js  skins.js  ascii-art.js(모양별 ASCII 아이콘)
firestore.rules  firestore.indexes.json
```
- 공용 타임라인: 공개 글을 모두 한 피드에 실시간(onSnapshot)으로 보여줘요.
- 글마다 포인트 색(`accent`, 기본 초록 `#1fd17f` / 핑크 `#ff4f9a`)을 고를 수 있어요. **firestore.rules 를 다시 게시**해야 저장돼요.
- 폰트는 눈누(둥근모꼴 · 게마켓산스 · 프리텐다드) CDN을 style.css 상단 @font-face 로 불러와요.

## 처음 세팅
1. Firebase 콘솔 → Authentication → **이메일/비밀번호** 켜기, **Firestore Database** 만들기
2. `firestore.rules` 내용을 콘솔 Firestore → 규칙에 붙여 넣고 게시 (또는 `firebase deploy --only firestore`) — **코드 횟수·코드 공유 기능은 이 규칙을 다시 게시해야 동작해요**
3. `firestore.indexes.json` 도 배포하면 목록이 빨라져요 (없으면 자동으로 클라이언트 정렬)
4. Authentication → Settings → **승인된 도메인**에 사이트 도메인 추가 (GitHub Pages면 `아이디.github.io`)

## 추천인 코드 · 코드 공유
- 추천인 코드는 **관리자만** 만들 수 있어요. 가입해도 회원에게 자동으로 코드가 생기지 않아요.
- 코드를 만들 때 **사용 횟수**를 정해요(관리자 1~1000회). 가입이 끝날 때마다 `uses`가 1씩 오르고, `maxUses`에 닿으면 그 코드로는 가입이 막혀요. 관리자 화면에서 횟수 변경·삭제도 가능해요.
- **회원 탭 → “코드 공유” 스위치**를 켜면 그 회원의 내 페이지에 추천인 코드 패널이 생겨요. 그 회원은 코드를 직접 만들 수 있고, 한 코드당 최대 10회까지예요. (10회를 바꾸려면 `store.js`의 `INVITE_MAX_MEMBER`와 `firestore.rules`의 `maxUses <= 10`을 같이 바꿔 주세요.)
- 스위치를 끄면 새 코드를 만들 수 없어요. 이미 만든 코드는 그대로 쓸 수 있으니 막고 싶으면 관리자 화면에서 삭제해 주세요.
- 예전 방식으로 만들어진 코드(횟수 필드가 없는 코드)는 “횟수 제한 없음(이전 코드)”으로 보여요. 필요 없으면 삭제하거나 “횟수 변경”으로 제한을 걸어 주세요.

## 첫 관리자 만들기
가입에 추천인 코드가 필요해서 첫 사람은 수동으로 만들어요.
1. Authentication → Users → 사용자 추가 → UID 복사
2. Firestore `invites` 컬렉션에 문서 ID `LOOG2026` 추가: `ownerUid`(string), `ownerName`(string), `createdAt`(timestamp), `maxUses`(number, 예: 1), `uses`(number, 0), `memo`(string, 빈 값 가능)
3. Firestore `users/<UID>` 문서: `displayName`(string), `role`=`admin`, `invitedByCode`=`LOOG2026`, `createdAt`(timestamp)
4. 사이트 로그인 → 상단 **관리**에서 추천인 코드 발급(횟수 지정), 회원별 코드 공유, 메인 OG 설정

## 화면
- **내 페이지(/me)**: 처음에는 프로필(사진·이름·소개)과 내가 쓴 글이 보여요. “프로필 수정”을 눌러야 수정 폼이 열려요.
- **관리자(/admin)**: 회원 · 추천인 코드 · 글 · 사이트 탭. 위에 회원 수 / 사용 가능한 코드 / 글 수 요약이 있어요.
- 글 모양(메모지·종이학·다이얼·지도·슬롯머신·터미널)마다 ASCII 아이콘이 있어요. 글쓰기의 모양 선택, 타임라인 카드와 글 화면 오른쪽 위에 같은 아이콘이 나와요. 새 모양을 추가하면 `ascii-art.js`의 `ICON`에도 같은 id로 하나 넣어 주세요.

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
