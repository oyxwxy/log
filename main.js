import {show} from './scene.js';
import {init,S,DEMO} from './data.js';
import cfg from './config.js';
const $=s=>document.querySelector(s),ui=h=>$('#ui').innerHTML=h,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TH={dial:'다이얼',slot:'슬롯머신',map:'지도',paper:'종이'},fmt=t=>new Date(t).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'});
const open=id=>location.hash='#/log/'+id,HINT={dial:'번호를 잡고 손가락 멈춤쇠까지 돌리세요 (탭해도 돼요)',map:'스크롤·드래그로 이동하고 핀을 눌러 로그를 여세요',slot:'슬롯머신을 눌러 레버를 당기세요'};
let D;const banner=()=>S.err?`<p class="msg">${esc(S.err)}</p>`:'';
function nav(){const p=location.hash.slice(2).split('/')[0]||'dial';
 $('#nav').innerHTML=['dial','map','slot'].map(k=>`<a href="#/${k}" class="${p==k?'on':''}">${TH[k]}</a>`).join('')+(S.user?`<a href="#/new" class="on">글쓰기</a><a href="#/login">${esc(S.user.name)}</a>`:`<a href="#/login">로그인</a>`)+`<a href="#" id="exp">백업</a>`;
 $('#exp').onclick=async e=>{e.preventDefault();const ls=await D.logs(),all=[];for(const l of ls)all.push({...l,comments:await D.comments(l.id)});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(all,null,2)],{type:'application/json'}));a.download='logs-backup.json';a.click()}}
async function route(){nav();const[p,a]=location.hash.slice(2).split('/');
 try{
  if(['','dial','map','slot'].includes(p)){const m=p||'dial',logs=await D.logs();show(m,logs,open);return ui(banner()+`<p class="hud">${HINT[m]}</p>${logs.length?'':'<p class="msg">아직 로그가 없어요. 로그인하고 첫 로그를 남겨보세요.</p>'}`)}
  if(p=='log')return await viewLog(a);
  show('dial',[],null,true);
  if(p=='new')return viewNew();
  if(p=='login')return viewLogin();
 }catch(e){ui(`<p class="msg">불러오지 못했어요: ${esc(e.message)}</p>`)}}
async function viewLog(id){const l=await D.log(id);
 if(!l){show('dial',[],null,true);return ui('<p class="msg">로그를 찾을 수 없어요. 링크를 확인해 주세요.</p>')}
 show(l.theme=='paper'||!TH[l.theme]?'dial':l.theme,[],null,true);document.title=(l.ogTitle||l.title)+' · 다이얼 로그';const cs=await D.comments(id),th=TH[l.theme]?l.theme:'paper';
 ui(`<div class="panel"><article class="card t-${th}"><h1>${esc(l.title)}</h1><div class="meta">${esc(l.name||'익명')} · ${fmt(l.createdAt)}</div><hr><div class="body">${esc(l.body)}</div>
 <div class="row"><button class="btn" id="cp">링크 복사</button><a class="btn g" href="#/">돌아가기</a></div></article>
 <section class="card"><b>반응 ${cs.length}</b>${cs.map(c=>`<div class="cm"><b>${esc(c.name||'익명')}</b> <small>${fmt(c.createdAt)}</small><div class="body">${esc(c.text)}</div></div>`).join('')}
 <form id="cf"><input id="nk" maxlength="20" placeholder="닉네임" value="${esc(S.user?.name||localStorage.getItem('nick')||'')}"><textarea id="tx" maxlength="500" style="min-height:70px" placeholder="로그인 없이 반응을 남길 수 있어요" required></textarea><button class="btn" style="justify-self:start">반응 남기기</button></form></section></div>`);
 $('#cp').onclick=async e=>{const b=location.origin+location.pathname.replace(/index\.html$/,''),u=cfg.ogBase?`${cfg.ogBase}?id=${id}&to=${encodeURIComponent(b)}`:b+'#/log/'+id;try{await navigator.clipboard.writeText(u);e.target.textContent='복사했어요'}catch{prompt('링크를 복사하세요',u)}};
 $('#cf').onsubmit=async e=>{e.preventDefault();const name=$('#nk').value.trim()||'익명';localStorage.setItem('nick',name);await D.addComment(id,{name,text:$('#tx').value.trim()});viewLog(id)}}
function viewNew(){if(!S.user)return location.hash='#/login';
 ui(`<div class="panel"><div class="card"><h1>새 로그</h1><form id="nf"><input id="ti" maxlength="80" placeholder="제목" required><textarea id="bd" placeholder="로그 내용" required></textarea><input id="ot" maxlength="80" placeholder="OG 제목 (비우면 로그 제목)"><input id="od" maxlength="160" placeholder="OG 설명 (비우면 본문 앞부분)"><input id="oi" type="url" placeholder="OG 이미지 URL (1200×630 권장)">
 <div class="th">${Object.entries(TH).map(([k,v],i)=>`<label><input type="radio" name="th" value="${k}" ${i?'':'checked'}>${v}</label>`).join('')}</div><button class="btn" style="justify-self:start">로그 올리기</button></form></div></div>`);
 $('#nf').onsubmit=async e=>{e.preventDefault();open(await D.addLog({title:$('#ti').value.trim(),body:$('#bd').value,ogTitle:$('#ot').value.trim(),ogDesc:$('#od').value.trim(),ogImage:$('#oi').value.trim(),theme:document.querySelector('[name=th]:checked').value}))}}
function viewLogin(mode='in',err=''){
 if(S.user){ui(`<div class="panel"><div class="card"><h1>${esc(S.user.name)}</h1><p class="meta">${esc(S.user.email)}</p><div class="row"><button class="btn" id="iv">추천인 코드 만들기</button><button class="btn g" id="so">로그아웃</button></div><p id="ivr"></p></div></div>`);
  $('#iv').onclick=async()=>$('#ivr').innerHTML=`코드: <b>${await D.invite()}</b> (한 번만 쓸 수 있어요)`;$('#so').onclick=async()=>{await D.signOut();nav();location.hash='#/'};return}
 ui(`<div class="panel"><div class="card"><h1>${mode=='in'?'로그인':'가입하기'}</h1>${DEMO?'<p class="meta">데모 모드: 아무 이메일, 가입 코드는 DEMO</p>':''}${err?`<p class="meta">${esc(err)}</p>`:''}
 <form id="lf"><input id="em" type="email" placeholder="이메일" required><input id="pw" type="password" minlength="6" placeholder="비밀번호 (6자 이상)" required>${mode=='up'?'<input id="cd" placeholder="추천인 코드" required>':''}<button class="btn" style="justify-self:start">${mode=='in'?'로그인':'가입하기'}</button></form>
 <p><a href="#" id="sw">${mode=='in'?'추천인 코드가 있나요? 가입하기':'이미 계정이 있나요? 로그인'}</a></p></div></div>`);
 $('#sw').onclick=e=>{e.preventDefault();viewLogin(mode=='in'?'up':'in')};
 $('#lf').onsubmit=async e=>{e.preventDefault();try{mode=='in'?await D.signIn($('#em').value,$('#pw').value):await D.signUp($('#em').value,$('#pw').value,$('#cd').value.trim());nav();location.hash='#/new'}catch(x){viewLogin(mode,x.message)}}}
addEventListener('hashchange',route);nav();
init().then(d=>{D=d;S.onauth=route;route()}).catch(e=>ui(`<p class="msg">Firebase 연결 실패: ${esc(e.message)}</p>`));
