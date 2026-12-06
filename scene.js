import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import * as S from './shaders.js';
const PI=Math.PI,$=s=>document.querySelector(s);
const r=new T.WebGLRenderer({canvas:$('#c'),antialias:true});r.setPixelRatio(Math.min(devicePixelRatio,2));r.toneMapping=T.ACESFilmicToneMapping;
const sc=new T.Scene(),cam=new T.PerspectiveCamera(40,1,.1,100);
sc.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture;
const key=new T.DirectionalLight(0xffffff,1.6);key.position.set(3,5,6);sc.add(key);
const U={t:{value:0},m:{value:new T.Vector2()},r:{value:new T.Vector2(1,1)}};
const bg=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({vertexShader:S.BGV,fragmentShader:S.BGF,uniforms:U,depthTest:false,depthWrite:false}));
bg.frustumCulled=false;bg.renderOrder=-1;sc.add(bg);
const metal=(o={})=>new T.MeshPhysicalMaterial({color:0xb9bdb5,metalness:1,roughness:.3,clearcoat:.4,...o});
const tex=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
const txt=(x,s,px,y,w,col='#0f3d35',al='center',ox=w/2)=>{x.fillStyle=col;x.textAlign=al;x.font=`italic ${px}px Georgia,serif`;x.fillText(s,ox,y)};
const rc=new T.Raycaster(),pl=new T.Plane(new T.Vector3(0,0,1),0),nd=new T.Vector2();
const ray=e=>{nd.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);rc.setFromCamera(nd,cam)};
const local=(e,o)=>{ray(e);const p=new T.Vector3();rc.ray.intersectPlane(pl,p);return o.worldToLocal(p)};
const pick=(e,objs)=>{ray(e);return rc.intersectObjects(objs,true)[0]?.object};
const mesh=(g,m,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);return o};

/* ---------- 다이얼: 구멍 뚫린 금속판을 직접 돌려 멈춤쇠에 닿으면 연결 ---------- */
function dial(logs,open){
 const g=new T.Group(),ring=new T.Group(),AN=i=>(-15+30*i)*PI/180,DL=i=>AN(i)+PI/3;
 g.add(mesh(new T.CircleGeometry(3.05,64),new T.MeshStandardMaterial({color:0xfffdf6}),0,0,-.3));
 const sh=new T.Shape();sh.absarc(0,0,3,0,2*PI);
 for(let i=0;i<10;i++){const c=[2.15*Math.cos(AN(i)),2.15*Math.sin(AN(i))],h=new T.Path();h.absarc(c[0],c[1],.5,0,2*PI,true);sh.holes.push(h);
  g.add(mesh(new T.CircleGeometry(.5,32),new T.MeshBasicMaterial({map:tex(128,128,(x,w)=>{x.fillStyle='#fffdf6';x.fillRect(0,0,w,w);txt(x,String((i+1)%10),96,98,w,logs[i]?'#0f3d35':'#0f3d3555')})}),c[0],c[1],-.28))}
 const c0=new T.Path();c0.absarc(0,0,1.4,0,2*PI,true);sh.holes.push(c0);
 ring.add(mesh(new T.ExtrudeGeometry(sh,{depth:.3,bevelSize:.05,bevelThickness:.05,bevelSegments:3,curveSegments:48}),metal()));g.add(ring);
 const coreTex=s=>tex(512,512,(x,w)=>{x.fillStyle='#2b9dbd';x.fillRect(0,0,w,w);x.strokeStyle='#0f5a4b';x.lineWidth=26;x.beginPath();for(let a=0;a<18;a+=.1){const q=(a*13+10)*.9;x.lineTo(256+Math.cos(a)*q,256+Math.sin(a)*q)}x.stroke();x.fillStyle='#f6f3ea';x.fillRect(40,206,432,100);txt(x,s.slice(0,16),44,276,w)});
 const lab=mesh(new T.CircleGeometry(1.3,48),new T.MeshStandardMaterial({map:coreTex('번호를 돌려보세요')}),0,0,.25);
 const rim=mesh(new T.TorusGeometry(1.4,.1,16,64),metal({roughness:.2}),0,0,.2);g.add(lab,rim);
 const stop=mesh(new T.BoxGeometry(.28,1,.25),metal(),3.15*Math.cos(-PI/3),3.15*Math.sin(-PI/3),.1);stop.rotation.z=-PI/3-.5;g.add(stop);
 let drag=null,tgt=0,go=null,rot=0;
 return{group:g,
  down(e){const p=local(e,g);const k=logs.findIndex((l,i)=>Math.hypot(p.x-2.15*Math.cos(AN(i)+rot),p.y-2.15*Math.sin(AN(i)+rot))<.6);if(k<0)return;drag={k,a:Math.atan2(p.y,p.x),x:e.clientX,y:e.clientY,d:0}},
  move(e){if(!drag)return;const p=local(e,g);let d=drag.a-Math.atan2(p.y,p.x);d=Math.atan2(Math.sin(d),Math.cos(d));drag.d=Math.min(Math.max(d,0),DL(drag.k));rot=-drag.d},
  up(e){if(!drag)return;const k=drag.k,mv=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6;
   if(!mv||drag.d>DL(k)-.1){tgt=-DL(k);go=k;lab.material.map=coreTex(logs[k].title)}else tgt=0;drag=null},
  tick(){if(!drag)rot+=(tgt-rot)*.14;ring.rotation.z=rot;if(!drag&&go!=null&&Math.abs(rot-tgt)<.02){const l=logs[go];go=null;tgt=0;open?.(l.id)}}};
}

/* ---------- 슬롯머신: 레버를 당기면 릴이 돌고 무작위 로그 당첨 ---------- */
function slot(logs,open){
 const g=new T.Group(),sh=new T.Shape();sh.moveTo(-1.6,-2.6);sh.lineTo(1.6,-2.6);sh.lineTo(1.6,.9);sh.absarc(0,.9,1.6,0,PI,false);sh.lineTo(-1.6,-2.6);
 g.add(mesh(new T.ExtrudeGeometry(sh,{depth:1,bevelSize:.08,bevelThickness:.08,curveSegments:48}),metal({roughness:.45})));
 g.add(mesh(new T.CircleGeometry(1.35,48,0,PI),new T.MeshBasicMaterial({map:tex(512,512,(x,w)=>{x.fillStyle='#2b9dbd';x.fillRect(0,0,w,w);x.strokeStyle='#0f5a4b';x.lineWidth=40;x.beginPath();for(let a=0;a<14;a+=.1){const q=a*17;x.lineTo(256+Math.cos(a)*q,256+Math.sin(a)*q)}x.stroke();txt(x,'You give me…',74,160,w,'#f6f3ea')})}),0,.9,1.1));
 g.add(mesh(new T.BoxGeometry(2.7,1.15,.3),metal({color:0x6c726b}),0,-.45,1.02));
 const rt=tex(1024,128,(x,w,h)=>{x.fillStyle='#fffdf6';x.fillRect(0,0,w,h);['❤ everything','nothing','❤ everything','nothing'].forEach((s,i)=>{x.save();x.translate(i*256,0);txt(x,s,34,78,256);x.restore()})});
 const reels=[-.9,0,.9].map(x=>{const gm=new T.CylinderGeometry(.56,.56,.84,40,1,true);gm.rotateZ(PI/2);const m=mesh(gm,new T.MeshStandardMaterial({map:rt,roughness:.4}),x,-.45,1.12);g.add(m);return m});
 g.add(mesh(new T.PlaneGeometry(2.6,.7),new T.MeshBasicMaterial({map:tex(512,140,(x,w,h)=>{x.fillStyle='#f6f3ea';x.beginPath();x.roundRect(0,0,w,h,60);x.fill();txt(x,'WARNING:',38,56,w);txt(x,'you always knew how to push my buttons',27,100,w)})}),0,-1.85,1.1));
 const lv=new T.Group();lv.position.set(1.85,-.9,.5);lv.add(mesh(new T.CylinderGeometry(.07,.07,1.4,12),metal(),0,.7,0),mesh(new T.SphereGeometry(.2,24,16),new T.MeshPhysicalMaterial({color:0x3aa9c9,clearcoat:1,roughness:.2}),0,1.45,0));g.add(lv);
 let t0=0,win=null;
 const pull=()=>{if(t0||!logs.length)return;t0=performance.now();win=logs[Math.random()*logs.length|0];reels.forEach((m,i)=>m.userData.k=2*PI*(5+i*2)+(Math.random()*4|0)*PI/2)};
 return{group:g,down(e){if(pick(e,g.children))pull()},
  tick(){if(!t0)return;const s=(performance.now()-t0)/1000;reels.forEach((m,i)=>{const p=Math.min(1,s/(1.4+i*.5));m.rotation.x=m.userData.k*(1-(1-p)**3)});
   lv.rotation.x=s<.3?s/.3*1.1:Math.max(0,1.1-(s-.3)*3);if(s>3.4){t0=0;open?.(win.id)}}};
}

/* ---------- 지도: 절차적 셰이더 종이 + 경로 튜브 + 회전 핀. 스크롤/드래그로 이동 ---------- */
function map(logs,open){
 const g=new T.Group(),n=Math.max(logs.length,1),G=1.7,xs=[-2,.8,-1.1,1.9,-2.3,.4],P=logs.map((l,i)=>new T.Vector3(xs[i%6],-i*G,.05)),Hh=n*G+5;
 g.add(mesh(new T.PlaneGeometry(8,Hh),new T.ShaderMaterial({vertexShader:S.VS,fragmentShader:S.MAPF,uniforms:{H:{value:Hh}}}),0,-(n-1)*G/2-.8,0));
 if(P.length>1){const el=[P[0]];P.forEach((p,i)=>{if(i){el.push(new T.Vector3(p.x,P[i-1].y,.05),p)}});
  g.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(el,false,'centripetal'),300,.07,8),new T.MeshStandardMaterial({color:0x3aa9c9,roughness:.4})))}
 const label=(s,x,y,left)=>{const sp=new T.Sprite(new T.SpriteMaterial({map:tex(512,64,(c,w)=>txt(c,s.slice(0,22),38,46,w,'#0f3d35',left?'right':'left',left?w-8:8)),transparent:true}));sp.scale.set(3.2,.4,1);sp.position.set(x+(left?-.5-1.6:.5+1.6),y,.1);g.add(sp)};
 const pins=P.map((p,i)=>{const m=mesh(new T.CircleGeometry(.34,40),new T.ShaderMaterial({vertexShader:S.VS,fragmentShader:S.PINF,uniforms:{t:U.t,hov:{value:0}}}),p.x,p.y,.12);m.userData.id=logs[i].id;g.add(m);label(logs[i].title,p.x,p.y,p.x>0);return m});
 label('Prize: ______',-1.8,-n*G+.3,false);
 g.rotation.x=-.45;let sy=0,ty=0,d=null,hv=null;const mx=(n-1)*G;
 return{group:g,keep:1,wheel(e){ty=Math.min(Math.max(ty+e.deltaY*.004,0),mx)},
  down(e){d={y:e.clientY,m:0}},
  move(e){if(d){const dy=e.clientY-d.y;d.y=e.clientY;d.m+=Math.abs(dy);ty=Math.min(Math.max(ty-dy*.014,0),mx)}else hv=pick(e,pins)||null;$('#c').style.cursor=hv?'pointer':''},
  up(e){if(d&&d.m<6){const p=pick(e,pins);if(p)open?.(p.userData.id)}d=null},
  tick(){sy+=(ty-sy)*.1;g.position.y=sy+1.5;pins.forEach(p=>{const u=p.material.uniforms.hov;u.value+=((p===hv?1:0)-u.value)*.15;p.scale.setScalar(1+u.value*.35)})}};
}

let cur=null,mx=0,my=0;const M={dial,slot,map};
export function show(name,logs,open,idle){if(cur)sc.remove(cur.group);cur=M[name](logs,open);cur.idle=idle;if(idle){cur.group.scale.setScalar(.8);cur.group.position.z=-2}sc.add(cur.group)}
const cv=$('#c'),H=(k)=>e=>{if(!cur||cur.idle)return;cur[k]?.(e)};
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);H('down')(e)});
cv.addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5;U.m.value.set(mx,-my);H('move')(e)});
cv.addEventListener('pointerup',H('up'));cv.addEventListener('wheel',H('wheel'),{passive:true});
function size(){const w=innerWidth,h=innerHeight;r.setSize(w,h);cam.aspect=w/h;cam.position.z=Math.max(9,3.7/(.364*cam.aspect));cam.updateProjectionMatrix();U.r.value.set(w,h)}
addEventListener('resize',size);size();
r.setAnimationLoop(t=>{U.t.value=t/1000;if(cur){const g=cur.group;g.rotation.y+=((cur.idle?Math.sin(t/2000)*.5:mx*.3)-g.rotation.y)*.06;if(!cur.keep)g.rotation.x+=(-my*.25-g.rotation.x)*.06;cur.tick?.()}r.render(sc,cam)});
