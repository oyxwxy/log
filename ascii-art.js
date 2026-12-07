// ASCII 아트 모음 — 로고, 글 형태별 아이콘, 장식선

const L = String.raw`
 _       ___   ___   ____
| |     / _ \ / _ \ / ___|
| |    | | | | | | | |  _
| |___ | |_| | |_| | |_| |
|_____| \___/ \___/ \____|`.split('\n').slice(1);

export const LOGO = L;

const art = (s) => s.split('\n').slice(1).filter((l, i, a) => i < a.length - 1 || l.trim());

export const ICON = {
  sticky: art(String.raw`
 __________
|  ______  |
| |______| |
|  ____    |
| |____|   |
|__________|`),
  paper: art(String.raw`
     /\
    /  \     /
   / /\ \   /
  / /__\ \_/
 /_/    \_/
 \ \    / \
  \_\__/___\
`),
  dial: art(String.raw`
   .-"""""-.
  / 5  4  3 \
 | 6  ( )  2 |
 | 7   '   1 |
  \ 8  9  0 /
   '-.....-'`),
  map: art(String.raw`
 +-----+-----+-----+
 | .   | o   |   . |
 |   o | .   | o   |
 | .   |   . |   . |
 |   . | o   | .   |
 +-----+-----+-----+`),
  slot: art(String.raw`
  .----------.
  | <3 <3 <3 |
  |----------|=o
  | o  o  o  | |
  '----------' |`),
  terminal: art(String.raw`
 +------------+
 | $ ls       |
 | > ascii_   |
 | >          |
 |            |
 +------------+`),
};

export const rule = (n = 40, ch = '-') => ch.repeat(n);
