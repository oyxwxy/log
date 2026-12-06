/**
 * LOOG — Open Graph 주입 함수
 *
 * Firebase Hosting의 모든 요청(**)이 이 함수로 들어옵니다.
 *  - /p/<id>  → 해당 글의 ogTitle / ogDesc / ogImage (비어 있으면 제목·본문 요약·메인 이미지로 대체)
 *  - 그 외    → config/site 문서의 메인 OG
 * 정적 파일(css/js)은 Hosting이 직접 서빙하므로 이 함수를 거치지 않습니다.
 *
 * template.html 은 배포 직전(firebase.json predeploy)에 루트 index.html 을 복사해 만듭니다.
 */
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

admin.initializeApp();
const db = admin.firestore();

let TEMPLATE = '';
try {
  TEMPLATE = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
} catch (e) {
  console.error('template.html 이 없습니다. `firebase deploy`로 배포하면 자동 복사됩니다.');
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function excerpt(body, n = 120) {
  return String(body || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
}

function buildTags(m) {
  const img = m.image
    ? `<meta property="og:image" content="${esc(m.image)}">\n<meta name="twitter:image" content="${esc(m.image)}">`
    : '';
  return `<!--OG-->
<title>${esc(m.title)}</title>
<meta name="description" content="${esc(m.desc)}">
<meta property="og:type" content="${m.type}">
<meta property="og:site_name" content="${esc(m.siteName)}">
<meta property="og:title" content="${esc(m.title)}">
<meta property="og:description" content="${esc(m.desc)}">
<meta property="og:url" content="${esc(m.url)}">
${img}
<meta name="twitter:card" content="${m.image ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(m.title)}">
<meta name="twitter:description" content="${esc(m.desc)}">
${m.noindex ? '<meta name="robots" content="noindex,nofollow">' : ''}
<!--/OG-->`;
}

exports.og = onRequest({ region: 'us-central1', memory: '256MiB', maxInstances: 10 }, async (req, res) => {
  if (!TEMPLATE) return res.status(500).send('template missing');

  const host = req.get('x-forwarded-host') || req.hostname;
  const origin = `https://${host}`;

  let site = {};
  try {
    const snap = await db.doc('config/site').get();
    if (snap.exists) site = snap.data();
  } catch (e) {
    console.warn('site config read failed', e.message);
  }

  const siteName = site.siteTitle || 'LOOG';
  const meta = {
    siteName,
    title: site.ogTitle || siteName,
    desc: site.ogDesc || site.tagline || '흩어진 로그를 접고, 돌리고, 펼쳐서 보관하는 곳.',
    image: site.ogImage || '',
    url: origin + req.path,
    type: 'website',
    noindex: false,
  };

  const m = req.path.match(/^\/p\/([\w-]+)\/?$/);
  if (m) {
    try {
      const snap = await db.doc(`posts/${m[1]}`).get();
      if (snap.exists) {
        const p = snap.data();
        if (p.visibility !== 'private') {
          meta.title = (p.ogTitle || p.title || meta.title) + (p.ogTitle ? '' : ` · ${siteName}`);
          meta.desc = p.ogDesc || excerpt(p.body) || meta.desc;
          meta.image = p.ogImage || meta.image;
          meta.type = 'article';
          meta.url = `${origin}/p/${m[1]}`;
          meta.noindex = p.visibility === 'unlisted';
        }
      }
    } catch (e) {
      console.warn('post read failed', e.message);
    }
  }

  const html = TEMPLATE.replace(/<!--OG-->[\s\S]*?<!--\/OG-->/, buildTags(meta));
  res.set('Cache-Control', 'public, max-age=60, s-maxage=300');
  res.status(200).type('html').send(html);
});
