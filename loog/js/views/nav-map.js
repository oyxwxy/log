// 지도 네비게이션 — 글 목록이 접힌 종이 지도 위의 경로가 됩니다. 핀을 누르면 글로 이동, ★은 아무 글이나 열기.
import { s, h, rng, hashStr, clip } from '../util.js';

const W = 600;

export default function mapNav(posts, { go, allPosts }) {
  const seed = hashStr(posts.map((p) => p.id).join('') || 'map');
  const r = rng(seed);
  const n = posts.length;
  const gap = 82;
  const top = 64;
  const H = top + Math.max(1, n) * gap + 120;

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map-svg', role: 'group', 'aria-label': '로그 지도' });
  svg.append(
    s('defs', {},
      s('linearGradient', { id: 'mp-fold', x1: '0', y1: '0', x2: '0', y2: '1' },
        s('stop', { offset: '0', 'stop-color': '#000', 'stop-opacity': 0 }),
        s('stop', { offset: '.5', 'stop-color': '#000', 'stop-opacity': 0.12 }),
        s('stop', { offset: '1', 'stop-color': '#000', 'stop-opacity': 0 })),
      s('radialGradient', { id: 'mp-pin', cx: '50%', cy: '50%', r: '50%' },
        s('stop', { offset: '0', 'stop-color': '#5fcbe0' }),
        s('stop', { offset: '1', 'stop-color': '#1f7f98' })),
      s('filter', { id: 'mp-shadow', x: '-10%', y: '-5%', width: '120%', height: '115%' },
        s('feDropShadow', { dx: 0, dy: 8, stdDeviation: 8, 'flood-color': '#000', 'flood-opacity': 0.35 })))
  );

  // 종이 + 길 (시드 기반 랜덤 도로망)
  svg.append(s('rect', { x: 0, y: 0, width: W, height: H, fill: '#ece8dc', filter: 'url(#mp-shadow)', rx: 3 }));
  const roads = s('g', { stroke: '#4a4a43', 'stroke-width': 0.9, fill: 'none', opacity: 0.55, 'stroke-linecap': 'round' });
  for (let i = 0; i < 34; i++) {
    const x0 = r() * W;
    const y0 = r() * H;
    const ang = (r() < 0.55 ? 0.35 : -0.5) + (r() - 0.5) * 0.5 + (r() < 0.3 ? Math.PI / 2 : 0);
    const len = 160 + r() * 380;
    roads.append(s('path', { d: `M${x0} ${y0} l${Math.cos(ang) * len} ${Math.sin(ang) * len}` }));
  }
  for (let i = 0; i < 26; i++) {
    const x0 = r() * W;
    const y0 = r() * H;
    const seg = [];
    let x = x0;
    let y = y0;
    for (let k = 0; k < 4; k++) {
      x += (r() - 0.5) * 120;
      y += (r() - 0.5) * 90;
      seg.push(`L${x.toFixed(0)} ${y.toFixed(0)}`);
    }
    roads.append(s('path', { d: `M${x0} ${y0} ${seg.join(' ')}`, 'stroke-width': 0.6, opacity: 0.8 }));
  }
  svg.append(roads);
  svg.append(s('rect', { x: 0, y: H / 2 - 30, width: W, height: 60, fill: 'url(#mp-fold)', 'pointer-events': 'none' }));

  // 핀 좌표(지그재그)
  const pins = posts.map((p, i) => {
    const x = 70 + r() * 280 + (i % 2 ? 90 : 0);
    return { p, x: Math.min(x, W - 200), y: top + i * gap };
  });

  // 직각 경로
  let d = '';
  pins.forEach((pin, i) => {
    if (i === 0) d += `M${pin.x} ${pin.y}`;
    else {
      const prev = pins[i - 1];
      const mid = prev.y + gap * (0.35 + r() * 0.3);
      d += ` V${mid.toFixed(0)} H${pin.x} V${pin.y}`;
    }
  });
  const endY = top + n * gap + 8;
  if (n) {
    const last = pins[n - 1];
    d += ` V${last.y + 34} H${86} V${endY}`;
  }
  svg.append(
    s('path', { d, fill: 'none', stroke: '#2aa4c0', 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'route' })
  );

  // 핀 + 라벨
  pins.forEach(({ p, x, y }, i) => {
    const right = x < W / 2 + 40;
    const g = s('g', { class: 'pin', tabindex: 0, role: 'link', 'aria-label': p.title, transform: `translate(${x} ${y})` });
    g.append(
      s('circle', { r: 17, fill: 'url(#mp-pin)', stroke: '#0e4a45', 'stroke-width': 3 }),
      s('path', {
        d: 'M0 0 m-1 0 a1 1 0 1 1 2 0 a3.4 3.4 0 1 1 -6.2 -.6 a6 6 0 1 1 9 4.6',
        fill: 'none', stroke: '#0e4a45', 'stroke-width': 2.4, 'stroke-linecap': 'round', class: 'pin-swirl',
      }),
      s('text', {
        x: right ? 28 : -28, y: 5, 'text-anchor': right ? 'start' : 'end', class: 'pin-label',
      }, clip(p.title.toUpperCase(), 20))
    );
    g.addEventListener('click', () => go(p));
    g.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go(p)));
    svg.append(g);
  });

  // Prize 줄 + 별
  const py = H - 52;
  svg.append(
    s('text', { x: 30, y: py, class: 'prize' }, 'Prize:'),
    s('line', { x1: 120, y1: py + 2, x2: W - 120, y2: py + 2, stroke: '#14201f', 'stroke-width': 1.4 })
  );
  svg.append(
    s('text', { x: 126, y: py - 4, class: 'prize-fill' }, n ? `${n} logs 발견` : '아직 비어 있어요')
  );
  const star = s('g', { class: 'lucky', tabindex: 0, role: 'button', 'aria-label': '아무 로그나 열기', transform: `translate(${W - 66} ${py - 8}) scale(2.3)` });
  star.append(
    s('path', { d: 'M0 -9 l2.6 5.4 5.9 .7 -4.3 4 1.1 5.8 -5.3 -2.8 -5.3 2.8 1.1 -5.8 -4.3 -4 5.9 -.7z', fill: '#3fb3cc', stroke: '#0e4a45', 'stroke-width': 0.6 })
  );
  const lucky = () => {
    const pool = allPosts?.length ? allPosts : posts;
    if (pool.length) go(pool[Math.floor(Math.random() * pool.length)]);
  };
  star.addEventListener('click', lucky);
  star.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), lucky()));
  svg.append(star);

  return h('div', { class: 'map-wrap' }, svg);
}
