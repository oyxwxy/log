// ASCII 아트 모음 — 글 모양(스킨)별 아이콘. 에디터 모양 선택 · 타임라인 카드 · 글 화면 오른쪽 위에 같이 써요.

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
                 _
        /\      / o>
       /  \    / /
   /\ /    \  / /
  /  \/  /\  \/ /
 /____\ /  \___\/
       \    /
        \  /
         \/`),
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
  win95: art(String.raw`
 .---------------.
 |## loog.exe [x]|
 |---------------|
 | .-----------. |
 | | > _       | |
 | '-----------' |
 '---------------'`),
  pantone: art(String.raw`
 .-----------.
 | ######### |
 | ######### |
 | ######### |
 |-----------|
 | PANTONE   |
 | 19-3953   |
 '-----------'`),
  idcard: art(String.raw`
      .---.
     [  o  ]
 .-------------.
 | MEMBER      |
 | CARD   .-.  |
 | ____  ( o ) |
 | ____   '-'  |
 '-------------'`),
  folder: art(String.raw`
    ___
 __/ o \_______
|  .------.    |
|  |~note~|  * |
|  '------'    |
|   ( o )  [!] |
'--------------'`),
  ticket: art(String.raw`
 o .-------------.
 o |  TRACKLIST  |
 o |-------------|
 o | | || ||| |  |
 o | | || ||| |  |
 o '-------------'`),
  messenger: art(String.raw`
 .---------------.
 |(:) loog  _ x |
 |---------------|
 | me : hi       |
 | <3 : hello    |
 |---------------|
 | [___________] |
 '---------------'`),
  strawberry: art(String.raw`
   \ | /
  .-"""-.
 / o  o  \
|  o   o  |
 \  o  o /
  '-.__.-'`),
  sdcard: art(String.raw`
 .-.-.-.-.-.-.
 |_|_|_|_|_|_|
/             |
|   SD CARD   |
|    16 GB    |
'-------------'`),
  iphone: art(String.raw`
 .-----------.
 |   (___)   |
 | < Notes   |
 | Title     |
 | ____ ___  |
 | ____      |
 '---[___]---'`),
  phone: art(String.raw`
 .-----------.
 |<| SMS |>| |
 |-----------|
 | <3  *  <3 |
 | ### ###   |
 |SMS     [X]|
 '-----------'`),
  lined: art(String.raw`
    _
   / \  ______
  | O | ------
  | | | ------
  | | | ------
  '-' | ------`),
};

// 비밀번호 잠금 — 이모지 대신 ASCII. 인라인 표시는 LOCK_TAG, 잠금 화면은 LOCK_ART.
export const LOCK_TAG = '[#]';
export const LOCK_ART = String.raw`
   .---.
  /  _  \
  |  | |
 [=======]
 [   o   ]
 [   |   ]
 [=======]`.split('\n').slice(1);

export const rule = (n = 40, ch = '-') => ch.repeat(n);
