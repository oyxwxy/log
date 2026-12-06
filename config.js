// 이미지 업로드는 imgbb API를 사용합니다. (https://api.imgbb.com/)
// 주의: 정적 사이트라서 이 키는 브라우저에 그대로 노출됩니다. 키가 유출되어도 "업로드"만 가능하지만,
// 남용이 걱정되면 imgbb에서 키를 재발급하고 이 값만 바꿔 주세요.
export const IMGBB_KEY = 'cd95c1a1e9387659cd79b2b33902dce1';

// 글 공유 링크 기준 주소. 비워두면 자동:
//  - Firebase Hosting(*.web.app / *.firebaseapp.com)에서 열면 → https://<도메인>/p/<id>  (카톡·트위터 미리보기(OG) 적용)
//  - 그 외(GitHub Pages 등) → 현재 주소#/p/<id>  (OG는 적용되지 않음)
// GitHub Pages에서 쓰면서 OG만 Firebase로 받고 싶다면 여기에 Firebase 주소를 적으세요. 예: 'https://loog-d8cdd.web.app'
export const SHARE_BASE = '';
