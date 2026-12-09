// 홈 히어로 옆에 떠다니는 두 개의 별 — 다이얼 · 슬롯머신의 3D 모델과, 호버하면 그 별만 아스키아트로 녹이는 합성 쉐이더.
// hero3d.js 가 가져다 써요. (모델은 로우폴리, 색은 사이트의 초록/핑크)
export const RAMP = ' .:-=+*#%@';
const GREEN = 0x1fd17f;
const PINK = 0xff4f9a;

export const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// 별(다이얼·슬롯)만 따로 그린 층(uStars)을 배경 층(uBase) 위에 얹고, 마우스를 올린 별의 원 안에서만 셀을 아스키 문자로 바꿔요.
// uC0 / uC1 / uC2 (다이얼 / 슬롯 / 행성) = (중심 uv.x, 중심 uv.y, 반지름(세로 uv 단위), 변환 정도 0→1)
export const FRAG = `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uBase; uniform sampler2D uStars; uniform sampler2D uSmall; uniform sampler2D uAtlas;
  uniform vec2 uGrid; uniform vec4 uC0; uniform vec4 uC1; uniform vec4 uC2; uniform float uN; uniform float uTime; uniform float uDark; uniform float uAspect;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 enc(vec3 c){ return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
  void main(){
    vec4 b = texture2D(uBase, vUv);
    vec4 st = texture2D(uStars, vUv);
    vec2 g = vUv * uGrid; vec2 cell = floor(g); vec2 f = fract(g);
    vec2 cuv = (cell + 0.5) / uGrid;
    vec2 d0 = vec2((cuv.x - uC0.x) * uAspect, cuv.y - uC0.y);
    vec2 d1 = vec2((cuv.x - uC1.x) * uAspect, cuv.y - uC1.y);
    vec2 d2 = vec2((cuv.x - uC2.x) * uAspect, cuv.y - uC2.y);
    float in0 = step(length(d0), uC0.z) * step(0.001, uC0.w);
    float in1 = step(length(d1), uC1.z) * step(0.001, uC1.w);
    float in2 = step(length(d2), uC2.z) * step(0.001, uC2.w);
    if (in0 + in1 + in2 > 0.5) {
      float m = in0 > 0.5 ? uC0.w : (in1 > 0.5 ? uC1.w : uC2.w);
      float dist = in0 > 0.5 ? length(d0) / uC0.z : (in1 > 0.5 ? length(d1) / uC1.z : length(d2) / uC2.z);
      float th = hash(cell) * 0.45 + dist * 0.85;
      float lim = m * 1.45;
      if (th < lim) {
        vec4 s = texture2D(uSmall, cuv);
        if (s.a < 0.12) { st = vec4(0.0); }
        else {
          vec3 c = s.rgb / s.a;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          float d = clamp(1.0 - l * 0.95, 0.0, 0.999);
          d = clamp(d * 0.65 + 0.35, 0.0, 0.999);
          float fresh = step(lim - th, 0.28) * step(m, 0.97);
          float rnd = hash(cell + floor(uTime * 14.0));
          float dd = mix(d, rnd, fresh);
          float idx = 1.0 + floor(dd * (uN - 1.0));
          float a = clamp(texture2D(uAtlas, vec2((idx + f.x) / uN, f.y)).r * 1.3, 0.0, 1.0) * s.a;
          vec3 ink = enc(c);
          ink = mix(ink * 0.55, ink, uDark);
          st = vec4(ink, a);          // 이미 인코딩된 색 — 아래에서 다시 인코딩하지 않게 표시
          st.rgb = pow(st.rgb, vec3(2.2)) * a;
        }
      }
    }
    vec4 o = st + b * (1.0 - st.a);   // 프리멀티플라이드 합성
    vec3 col = o.a > 0.001 ? o.rgb / o.a : vec3(0.0);
    gl_FragColor = vec4(enc(col), o.a);
  }`;

export function makeAtlas(T) {
  const gw = 48, gh = 96;
  const cv = document.createElement('canvas');
  cv.width = gw * RAMP.length; cv.height = gh;
  const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height);
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${Math.round(gh * 0.8)}px "DungGeunMo", "Malgun Gothic", sans-serif`;
  [...RAMP].forEach((ch, i) => x.fillText(ch, i * gw + gw / 2, gh / 2 + gh * 0.04));
  const t = new T.CanvasTexture(cv);
  t.minFilter = t.magFilter = T.LinearFilter; t.generateMipmaps = false;
  return t;
}

function canvasTex(T, w, hh, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  draw(cv.getContext('2d'), w, hh);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}


/** 다이얼: 원판 + 번호 구멍 10개 + 초록 캡 + 핑크 스토퍼. 지름 약 7. */
export function makeDial(T, gloss) {
  const dialG = new T.Group();
  const dialIn = new T.Group(); dialG.add(dialIn);
  const R_DISC = 3.0, R_HOLE = 0.46, R_RING = 2.15, STOP = -Math.PI / 3, STEP = Math.PI / 6;
  const holeAng = (k) => STOP + (k + 1) * STEP;
  const dBase = new T.Mesh(new T.CylinderGeometry(3.45, 3.45, 0.5, 30), gloss(0xf2f5f3));
  dBase.rotation.x = Math.PI / 2; dBase.position.z = -0.55; dialIn.add(dBase);
  const dBack = new T.Mesh(new T.CircleGeometry(R_DISC, 48), new T.MeshBasicMaterial({
    map: canvasTex(T, 512, 512, (g) => {
      g.fillStyle = '#eef3f0'; g.fillRect(0, 0, 512, 512);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '56px "DungGeunMo", "Malgun Gothic", sans-serif';
      for (let k = 0; k < 10; k++) {
        const a = holeAng(k);
        g.fillStyle = k % 2 ? '#d6246f' : '#0b8f55';
        g.fillText(String((k + 1) % 10), 256 + Math.cos(a) * (R_RING / R_DISC) * 256, 256 - Math.sin(a) * (R_RING / R_DISC) * 256 + 3);
      }
    }),
  }));
  dBack.position.z = -0.28; dialIn.add(dBack);
  const sh = new T.Shape(); sh.absarc(0, 0, R_DISC, 0, Math.PI * 2, false);
  for (let k = 0; k < 10; k++) {
    const hp = new T.Path();
    hp.absarc(Math.cos(holeAng(k)) * R_RING, Math.sin(holeAng(k)) * R_RING, R_HOLE, 0, Math.PI * 2, true);
    sh.holes.push(hp);
  }
  const disc = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 14 }), gloss(0xdfe8e3));
  disc.position.z = -0.1; dialIn.add(disc);
  const cap = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.2, 20), gloss(GREEN));
  cap.rotation.x = Math.PI / 2; cap.position.z = 0.24; dialIn.add(cap);
  const stopper = new T.Mesh(new T.BoxGeometry(0.55, 0.16, 0.4), gloss(PINK));
  stopper.position.set(Math.cos(STOP) * 3.1, Math.sin(STOP) * 3.1, 0.1); stopper.rotation.z = STOP; dialIn.add(stopper);
  const rim = new T.Mesh(new T.TorusGeometry(3.3, 0.04, 6, 40), new T.MeshBasicMaterial({ color: GREEN }));
  rim.position.z = 0.05; dialIn.add(rim);

  return { group: dialG, inner: dialIn, disc, rim };
}

/** 슬롯머신: 몸통 + 초록 돔 + 릴 3개 + 레버. 높이 약 8. */
export function makeSlot(T, gloss) {
  const slotG = new T.Group();
  const slotIn = new T.Group(); slotG.add(slotIn);
  const sw = 2.2, shh = 2.7, sr = 0.6;
  const ss = new T.Shape();
  ss.moveTo(-sw + sr, -shh); ss.lineTo(sw - sr, -shh); ss.quadraticCurveTo(sw, -shh, sw, -shh + sr); ss.lineTo(sw, shh - sr); ss.quadraticCurveTo(sw, shh, sw - sr, shh);
  ss.lineTo(-sw + sr, shh); ss.quadraticCurveTo(-sw, shh, -sw, shh - sr); ss.lineTo(-sw, -shh + sr); ss.quadraticCurveTo(-sw, -shh, -sw + sr, -shh);
  const bodyGeo = new T.ExtrudeGeometry(ss, { depth: 1.4, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 5 });
  bodyGeo.translate(0, 0, -0.7);
  const sBody = new T.Mesh(bodyGeo, gloss(0xf4f7f5)); sBody.position.y = -0.2; slotIn.add(sBody);
  const dome = new T.Mesh(new T.SphereGeometry(2.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), gloss(GREEN));
  dome.scale.z = 0.75; dome.position.y = 2.45; slotIn.add(dome);
  const bulbs = [];
  for (let i = 0; i < 9; i++) {
    const m = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), new T.MeshStandardMaterial({ color: 0xffffff, emissive: i % 2 ? PINK : GREEN, emissiveIntensity: 0.6 }));
    m.position.set(-1.6 + i * 0.4, 2.0, 0.9); slotIn.add(m); bulbs.push(m);
  }
  const win = new T.Mesh(new T.BoxGeometry(3.7, 1.75, 0.1), new T.MeshStandardMaterial({ color: 0x14201b, roughness: 0.6 }));
  win.position.set(0, 0.35, 0.85); slotIn.add(win);
  const frameM = gloss(PINK);
  [[0, 1.3, 3.95, 0.14], [0, -0.6, 3.95, 0.14]].forEach(([x, y, fw, fh]) => { const f = new T.Mesh(new T.BoxGeometry(fw, fh, 0.4), frameM); f.position.set(x, y, 1.0); slotIn.add(f); });
  [-1.92, 1.92].forEach((x) => { const f = new T.Mesh(new T.BoxGeometry(0.14, 1.9, 0.4), frameM); f.position.set(x, 0.35, 1.0); slotIn.add(f); });
  const GLYPHS = ['7', '♥', '★', '◆', '▲', '7', '♥', '★'];
  const reelTex = canvasTex(T, 512, 128, (g, W, Hh) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '72px "DungGeunMo", "Malgun Gothic", sans-serif';
    GLYPHS.forEach((ch, i) => { g.fillStyle = i % 2 ? '#d6246f' : '#0b8f55'; g.fillText(ch, i * 64 + 32, Hh / 2 + 4); });
  });
  const reels = [];
  for (let k = 0; k < 3; k++) {
    const r = new T.Mesh(new T.CylinderGeometry(0.82, 0.82, 1.05, 16), new T.MeshStandardMaterial({ map: reelTex, roughness: 0.5 }));
    r.rotation.z = Math.PI / 2; r.position.set((k - 1) * 1.15, 0.35, 0.55);
    slotIn.add(r); reels.push(r);
  }
  const lever = new T.Group(); lever.position.set(2.65, 0.4, 0.2); slotIn.add(lever);
  const arm = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 1.7, 8), new T.MeshStandardMaterial({ color: 0xcfd6d2, metalness: 0.2, roughness: 0.6, flatShading: true }));
  arm.position.y = 0.85; lever.add(arm);
  const ball = new T.Mesh(new T.SphereGeometry(0.3, 12, 8), gloss(PINK)); ball.position.y = 1.75; lever.add(ball);

  return { group: slotG, inner: slotIn, reels, lever, bulbs };
}
