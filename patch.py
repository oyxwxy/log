p='excerpt-card.js'; s=open(p).read()
def rep(a,b,n=1):
    global s
    assert s.count(a)==n,(a,s.count(a)); s=s.replace(a,b)
rep("import { colorPicker }","import { MOBILE_Q, isTouch, fitViewport, touchStage, saveSheet } from './xc-touch.js';\nimport { colorPicker }")
rep("openDialog?.close();\n  post = post || {};","openDialog?.close(true);\n  post = post || {};")
rep("if (!g || document.activeElement !== ta2) return;","if (!g || (document.activeElement !== ta2 && !(isTouch() && ta2.selectionStart !== ta2.selectionEnd))) return;")
# 선택 손잡이
rep("const li = lineOf(L, focus), pos","""if (s !== e && isTouch()) {
      const ends = [...selLayer.querySelectorAll('.xc-selr')];
      [['s', ends[0], 'left'], ['e', ends[ends.length - 1], 'right']].forEach(([end, r, side]) => r && selLayer.append(h('b', { class: 'xc-hd', 'data-end': end,
        style: { left: `${parseFloat(r.style.left) + (side === 'right' ? parseFloat(r.style.width) : 0)}px`, top: `${parseFloat(r.style.top) + parseFloat(r.style.height)}px` } })));
    }
    const li = lineOf(L, focus), pos""")
# 그리기: 겹치지 않게 한 번에 하나씩
rep("""  const paint = async () => {
    const my = ++token;""","""  let painting = false, again = false;
  const paint = async () => {
    if (painting) { again = true; return; }
    painting = true;
    try { await draw1(); } finally { painting = false; if (again && !closed) { again = false; paint(); } }
  };
  const draw1 = async () => {
    const my = ++token;""")
rep("photo, 1.5); } catch","photo, isTouch() ? 2 : 1.5); } catch")
rep("    place();\n  };\n  const change","    zoom?.apply(); place();\n  };\n  const change")
rep("let photo = null, token = 0,","let zoom = null, photo = null, token = 0,")
# 좌표: 확대 배율 반영
rep("return [((e.clientX - r.left - g.offX) / g.cs - g.X.tf[4]) / g.X.tf[0], ((e.clientY - r.top - g.offY) / g.cs - g.X.tf[5]) / g.X.tf[0]];",
"const z = zoom?.view.z || 1;\n    return [(((e.clientX - r.left) / z - g.offX) / g.cs - g.X.tf[4]) / g.X.tf[0], (((e.clientY - r.top) / z - g.offY) / g.cs - g.X.tf[5]) / g.X.tf[0]];")
rep("sc: 1 / g.cs, ow","sc: 1 / (g.cs * (zoom?.view.z || 1)), ow")
rep("  host.addEventListener('dblclick', (e) => { // 두 번 누르면 단어 선택","""  const wordAt = (x, y) => {
    const g = geom();
    if (!g) return null;
    const [cx, cy] = toCard(g, { clientX: x, clientY: y }), { p } = hit(g, cx, cy), ch = [...ta2.value];
    let a = p, b = p;
    while (a > 0 && !/\\s/.test(ch[a - 1])) a--;
    while (b < ch.length && !/\\s/.test(ch[b])) b++;
    return b > a ? [a, b] : null;
  };
  // 터치: 선택만 할 땐 키보드를 띄우지 않고, 탭하면 띄워요
  const keyboard = (on) => {
    const mode = on ? 'text' : 'none';
    if (ta2.inputMode !== mode) { ta2.blur(); ta2.inputMode = mode; }
    ta2.focus({ preventScroll: true });
  };
  zoom = touchStage(stage, host, {
    word: wordAt,
    pos(x, y) { const g = geom(); if (!g) return 0; const [cx, cy] = toCard(g, { clientX: x, clientY: y }), r = hit(g, cx, cy); hintLine = r.atEnd ? r.li : -1; goalX = null; return r.p; },
    select: (a, f) => setSel(a, f),
    otherEnd(end) { const { s: a, e: b } = getSel(); return end === 's' ? b : a; },
    finish(a, f, typing) { const keep = a == null ? getSel() : { anchor: a, focus: f }; keyboard(typing); setSel(keep.anchor, keep.focus); },
    photoDrag(x, y) {
      const g = geom();
      if (!g || !(o.backdrop === 'photo' && photo)) return false;
      const [cx, cy] = toCard(g, { clientX: x, clientY: y });
      if (inText(g, cx, cy)) return false;
      const w = g.cv.width, hh = g.cv.height, k = Math.max(w / photo.width, hh / photo.height) * (o.bgZoom / 100);
      drag = { x, y, bx: o.bgX, by: o.bgY, sc: 1 / (g.cs * zoom.view.z), ow: photo.width * k - w, oh: photo.height * k - hh };
      return true;
    },
    movePhoto(x, y) {
      if (!drag) return;
      const { sc, ow, oh } = drag;
      if (ow > 1) o.bgX = clamp(Math.round(drag.bx + (((x - drag.x) * sc) / (ow / 2)) * 100), -100, 100);
      if (oh > 1) o.bgY = clamp(Math.round(drag.by + (((y - drag.y) * sc) / (oh / 2)) * 100), -100, 100);
      change();
    },
    endDrag: () => { drag = null; },
  });
  host.addEventListener('dblclick', (e) => { // 두 번 누르면 단어 선택""")
rep("document.addEventListener('selectionchange', () => { if (document.activeElement === ta2) queueSel(); });",
"const onSel = () => { if (document.activeElement === ta2) queueSel(); };\n  document.addEventListener('selectionchange', onSel);")
# 닫기 · 뒤로가기 · 저장
rep("""  function close() {
    if (closed) return;
    closed = true; token++;""","""  let unfit = null, sheet = null;
  const onPop = () => close(true);
  function close(keepHistory) {
    if (closed) return;
    closed = true; token++;
    unfit?.(); sheet?.close(); sizeRO.disconnect();
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('selectionchange', onSel);
    if (keepHistory !== true && history.state?.xc) history.back(); // 버튼으로 닫으면 쌓은 기록도 지워요""")
rep("'aria-label': '닫기', onClick: close }, '✕'));","""'aria-label': '닫기', onClick: () => close() }, '✕'));
  const headSave = h('button', { type: 'button', class: 'btn xc-headsave', onClick() {
    ta2.blur();
    sheet?.close();
    sheet = saveSheet(modal, { make: exportBlob, name: fileName, sizes: [720, 1080, 1440, 2160], size: () => o.outW, setSize(v) { o.outW = v; redraws.outW?.(); change(); } });
  } }, '저장');
  head.insertBefore(headSave, head.lastChild);""")
rep("  openDialog = { close };\n  paint();","""  openDialog = { close };
  const sizeRO = new ResizeObserver(() => { zoom.apply(); place(); });
  sizeRO.observe(stage);
  if (window.matchMedia?.(MOBILE_Q).matches) { // 휴대폰: 뒤로가기 = 편집기 닫기
    if (!history.state?.xc) history.pushState({ ...history.state, xc: true }, '');
    window.addEventListener('popstate', onPop);
  }
  unfit = fitViewport(modal, () => requestAnimationFrame(place));
  paint();""")
# 떠오르는 버튼: 터치에선 아래 고정(기본 선택 메뉴와 안 겹치게)
rep("""    let top = coarse ? rect.bottom + 12 : rect.top - 46;""","""    btn.classList.toggle('docked', !!coarse);
    if (coarse) { btn.style.top = btn.style.left = ''; return; }
    let top = rect.top - 46;""")
open(p,'w').write(s)

p='colorpicker.js'; s=open(p).read()
rep("window.addEventListener('resize', close);\n","window.addEventListener('resize', onResize);\n")
rep("window.removeEventListener('resize', close);","window.removeEventListener('resize', onResize);")
rep("  const onScroll = (e) => { if (!pop.contains(e.target)) close(); };","""  let openW = window.innerWidth;
  const onResize = () => { if (window.innerWidth !== openW) close(); }; // 키보드가 올라와도 닫히지 않게
  const onScroll = (e) => { if (window.innerWidth > 560 && !pop.contains(e.target)) close(); };""")
rep("    hsv = hexToHsv(cur);\n    api = build();","    hsv = hexToHsv(cur);\n    openW = window.innerWidth;\n    api = build();")
open(p,'w').write(s)

p='README.md'; s=open(p).read()
rep("excerpt-card.js(발췌 이미지)","excerpt-card.js(발췌 이미지)  xc-touch.js(발췌 에디터 터치·키보드·저장 시트)")
open(p,'w').write(s)
