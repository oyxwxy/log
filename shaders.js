export const VS='varying vec2 vu;void main(){vu=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
export const BGV='varying vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,1.,1.);}';
const N=`float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`;
// 로그 스파이럴 + 도메인 워핑 소용돌이 배경 (마우스에 따라 중심이 이동)
export const BGF=`precision highp float;varying vec2 v;uniform float t;uniform vec2 m,r;${N}
void main(){vec2 u=v*vec2(r.x/r.y,1.)-m*.2;float d=length(u),a=atan(u.y,u.x),s=a+log(d+.05)*2.2-t*.15;
vec2 q=vec2(cos(s),sin(s))*d;float w=n(q*3.+t*.1)+.5*n(q*7.-t*.2);
float b=smoothstep(.35,.55,sin(s*3.+w*4.)*.5+.5);
vec3 c=mix(vec3(.86,.85,.80),mix(vec3(.23,.66,.79),vec3(.07,.35,.30),w),b*.6*smoothstep(1.6,.1,d));
c+=(h(gl_FragCoord.xy+t)-.5)*.05;gl_FragColor=vec4(c,1.);}`;
// 절차적 거리 지도 종이
export const MAPF=`precision highp float;varying vec2 vu;uniform float H;
float g(vec2 p,float a,float s){p=mat2(cos(a),-sin(a),sin(a),cos(a))*p*s;p+=.3*sin(p.yx*1.3);vec2 f=abs(fract(p)-.5);return smoothstep(.035,0.,min(f.x,f.y));}
void main(){vec2 p=vu*vec2(8.,H);float l=max(g(p,.3,.5),g(p,1.2,.8)*.7);vec3 c=vec3(.96,.94,.88)-l*vec3(.28,.3,.3);
c-=smoothstep(.01,0.,abs(vu.x-.5))*.1;c-=smoothstep(.02,0.,abs(fract(vu.y*H/5.)-.5)-.48)*.05;gl_FragColor=vec4(c,1.);}`;
// 회전하는 소용돌이 핀
export const PINF=`precision highp float;varying vec2 vu;uniform float t,hov;
void main(){vec2 p=vu-.5;float d=length(p)*2.;if(d>1.)discard;float a=atan(p.y,p.x)+t*(.5+hov*4.),s=sin(a*2.+d*14.)*.5+.5;
vec3 c=mix(vec3(.07,.35,.3),vec3(.23,.66,.79),smoothstep(.4,.6,s));if(d<.12)c=vec3(.96,.94,.88);if(d>.92)c=vec3(.06,.24,.2);gl_FragColor=vec4(c,1.);}`;
