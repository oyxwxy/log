# LOOG

로그를 접고, 돌리고, 펼쳐서 보관하는 사이트. Firebase(Auth · Firestore · Storage · Hosting · Functions) + three.js ASCII 셰이더.

- 홈: **다이얼 / 지도 / 슬롯머신 / 메모(종이학)** 4가지 방식으로 글 탐색
- 글마다 디자인 6종: 메모지 · 종이학 · 다이얼 · 지도 · 슬롯 · 터미널
- 글마다 공유 링크(`/p/<id>`), 링크 복사, 글별 **Open Graph** 설정
- 가입은 **추천인 코드** 필수 / 비회원은 열람 + 댓글·반응
- 관리자: 메인 OG·문구, 추천인 코드, 회원 권한, 전체 글 관리
- 에디터: 마크다운, 이미지 업로드, **이미지 → ASCII 변환**

## 폴더
```
index.html          앱 셸 + OG 마커(<!--OG-->)
css/                style · nav(4종 네비) · skins(글 스킨, 댓글)
js/main.js          라우터 / 상단바
js/firebase.js      Firebase 설정
js/config.js        imgbb API 키
js/store.js         Auth·Firestore·Storage 함수 모음
js/ascii-bg.js      three.js → 글리프 아틀라스 ASCII 셰이더
js/skins.js         글 디자인 목록
js/views/           home, nav-*, post, comments, editor, auth, me, admin
functions/index.js  글별/메인 OG 주입 Cloud Function
firestore.rules · firestore.indexes.json · firebase.json
```

## 처음 세팅 (한 번만)

1. Firebase 콘솔 → **Authentication → Sign-in method → 이메일/비밀번호** 켜기
2. **Firestore Database** 생성 (Storage는 쓰지 않아요 — 이미지는 imgbb)
3. 함수 배포(OG)는 **Blaze 요금제**가 필요합니다. (없으면 아래 "정적 배포" 참고)
4. 터미널:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use loog-d8cdd        # 또는 firebase use --add
   (cd functions && npm install)
   firebase deploy                # rules + indexes + functions + hosting
   ```
5. Authentication → Settings → **승인된 도메인**에 배포 도메인 추가

## 첫 관리자 만들기 (부트스트랩)

가입에 추천인 코드가 필요하므로 첫 사람은 수동으로 만듭니다.

1. Authentication → Users → **사용자 추가**(이메일/비번) → UID 복사
2. Firestore → `invites` 컬렉션에 문서 ID `LOOG2026`(원하는 코드) 추가, 필드 `ownerUid`(string), `ownerName`(string), `createdAt`(timestamp)
3. Firestore → `users/<UID>` 문서 추가:
   `displayName`(string), `role`(string) = `admin`, `inviteCode`(string) = 아무 코드, `invitedByCode`(string) = `LOOG2026`, `createdAt`(timestamp)
4. 사이트에서 로그인 → 상단 **관리** → 추천인 코드 생성 / 메인 OG 설정

이후 회원이 가입하면 각자 본인 추천인 코드가 자동 발급됩니다(내 페이지에서 복사).

## OG(링크 미리보기) 동작 방식
- `/p/<id>` 요청은 Hosting → Cloud Function(`og`)이 받아서 **글의 OG 제목/설명/이미지**를 `<head>`에 넣어 응답합니다. (비워두면 제목·본문 요약·메인 이미지로 자동 대체)
- 그 외 경로는 **관리자 페이지의 메인 OG**(`config/site`)를 사용합니다.
- "링크 공개"(unlisted) 글은 `noindex`, "나만 보기"(private)는 OG 노출 안 됨.
- 배포 전에 `index.html`이 `functions/template.html`로 자동 복사됩니다 (`firebase.json` predeploy).

## 정적 배포 (Functions 없이)
GitHub Pages / Firebase Hosting 정적 모드로도 동작하지만 **글별 OG는 크롤러에 반영되지 않습니다**(브라우저 탭 제목만 바뀜).
```bash
firebase deploy --only hosting --config firebase.static.json
```
GitHub Pages라면 저장소 루트를 그대로 올리면 되고, `404.html`이 SPA 경로를 복구합니다.

## 로컬 확인
ES 모듈이라 파일을 더블클릭하면 안 되고 서버가 필요합니다. SPA 폴백이 필요하므로
```bash
npx serve -s .        # 또는 firebase emulators:start --only hosting
```

## 메모
- `firebaseConfig`의 apiKey는 공개되어도 되는 값입니다. 보안은 `firestore.rules`가 담당하니 **반드시 배포**하세요.
- 이미지 업로드는 **imgbb API**입니다. 키는 `js/config.js` 한 곳에 있고, 정적 사이트라 브라우저에 노출돼요(남용 걱정되면 재발급 후 이 값만 교체).
- 서브폴더(GitHub Pages `/저장소명/`)에 올려도 경로를 자동 감지합니다. 빈 화면 대신 원인 메시지도 표시돼요.
- 글이 하나도 없으면 샘플 6개가 보입니다.
- 새 스킨 추가: `js/skins.js` 항목 + `css/skins.css` `.skin-<id>` + `firestore.rules`의 skin 목록.
- 슬롯머신은 스페이스바로도 레버를 당길 수 있어요.
