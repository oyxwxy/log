const {onRequest}=require('firebase-functions/v2/https');
const admin=require('firebase-admin');admin.initializeApp();
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// /l/<logId> : 크롤러에게는 글별 OG 메타를, 사람에게는 앱으로 리다이렉트
exports.og=onRequest(async(req,res)=>{
 const id=req.path.split('/').filter(Boolean).pop()||'';
 if(!/^[\w-]{1,40}$/.test(id))return res.status(404).send('not found');
 const s=await admin.firestore().doc('logs/'+id).get(),l=s.exists?s.data():{};
 const host=req.hostname,t=e(l.ogTitle||l.title||'다이얼 로그'),d=e((l.ogDesc||l.body||'').slice(0,140)),
  i=e(l.ogImage||`https://${host}/og-default.png`),u=`https://${host}/l/${id}`;
 res.set('Cache-Control','public,max-age=300,s-maxage=600').status(s.exists?200:404).send(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${t}</title>
<meta property="og:type" content="article"><meta property="og:site_name" content="다이얼 로그"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:image" content="${i}"><meta property="og:url" content="${u}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${i}">
<meta http-equiv="refresh" content="0;url=/#/log/${id}"></head><body><script>location.replace('/#/log/${id}')</script></body></html>`);
});
