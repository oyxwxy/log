import cfg from './config.js';
export const DEMO=cfg.apiKey.startsWith('YOUR'),S={user:null,onauth:null};
const rid=()=>Math.random().toString(36).slice(2,10),ls=(k,v)=>v===undefined?JSON.parse(localStorage.getItem(k)||'null'):localStorage.setItem(k,JSON.stringify(v));
export async function init(){return DEMO?demo():fb()}
function demo(){S.user=ls('u');if(!ls('logs'))ls('logs',[['전화를 끊지 말걸','dial'],['너는 내 버튼을 누를 줄 알았지','slot'],['오늘의 지도','map'],['소용돌이','paper']].map(([title,theme],i)=>({id:'d'+i,title,theme,body:'샘플 로그예요.',name:'demo',createdAt:Date.now()-i*1e5})));
 const login=e=>{S.user={uid:e,name:e.split('@')[0],email:e};ls('u',S.user)};
 return{logs:async()=>ls('logs').sort((a,b)=>b.createdAt-a.createdAt),log:async id=>ls('logs').find(l=>l.id==id),
  addLog:async l=>{const a=ls('logs'),id=rid();a.push({...l,id,createdAt:Date.now(),uid:S.user.uid,name:S.user.name});ls('logs',a);return id},
  comments:async id=>ls('c'+id)||[],addComment:async(id,c)=>ls('c'+id,[...(ls('c'+id)||[]),{...c,createdAt:Date.now()}]),
  signIn:async e=>login(e),signUp:async(e,p,c)=>{if(c!=='DEMO')throw Error('데모 모드 가입 코드는 DEMO예요.');login(e)},
  signOut:async()=>{S.user=null;localStorage.removeItem('u')},invite:async()=>'DEMO'}}
async function fb(){const B='https://www.gstatic.com/firebasejs/10.12.2/',[{initializeApp},au,fs]=await Promise.all([import(B+'firebase-app.js'),import(B+'firebase-auth.js'),import(B+'firebase-firestore.js')]);
 const A=au.getAuth(initializeApp(cfg)),F=fs.getFirestore(),col=(...p)=>fs.collection(F,...p);
 await new Promise(ok=>{let f=1;const done=()=>{if(f){f=0;ok()}};setTimeout(done,6000);
  au.onAuthStateChanged(A,u=>{if(!u){au.signInAnonymously(A).catch(e=>{S.err='익명 로그인이 꺼져 있거나 막혀 있어요 ('+e.code+'). 콘솔 > Authentication에서 익명을 켜주세요.';done()});return}
   S.user=u.isAnonymous?null:{uid:u.uid,name:u.email.split('@')[0],email:u.email};if(f)done();else S.onauth?.()})});
 return{logs:async()=>(await fs.getDocs(fs.query(col('logs'),fs.orderBy('createdAt','desc'),fs.limit(60)))).docs.map(d=>({id:d.id,...d.data()})),
  log:async id=>{const d=await fs.getDoc(fs.doc(F,'logs',id));return d.exists()?{id,...d.data()}:null},
  addLog:async l=>(await fs.addDoc(col('logs'),{...l,createdAt:Date.now(),uid:S.user.uid,name:S.user.name})).id,
  comments:async id=>(await fs.getDocs(fs.query(col('logs',id,'comments'),fs.orderBy('createdAt')))).docs.map(d=>d.data()),
  addComment:(id,c)=>fs.addDoc(col('logs',id,'comments'),{...c,createdAt:Date.now(),uid:A.currentUser.uid}),
  signIn:(e,p)=>au.signInWithEmailAndPassword(A,e,p),
  signUp:async(e,p,code)=>{const r=fs.doc(F,'invites',code||'-'),s=await fs.getDoc(r);if(!s.exists()||s.data().used)throw Error('추천인 코드가 올바르지 않거나 이미 사용됐어요.');
   const c=await au.createUserWithEmailAndPassword(A,e,p);await fs.updateDoc(r,{used:true,usedBy:c.user.uid});await fs.setDoc(fs.doc(F,'users',c.user.uid),{email:e,invite:code,createdAt:Date.now()})},
  signOut:()=>au.signOut(A),invite:async()=>{const c=rid().toUpperCase();await fs.setDoc(fs.doc(F,'invites',c),{used:false,by:S.user.uid,createdAt:Date.now()});return c}}}
