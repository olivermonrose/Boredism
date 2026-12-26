# Boredism

A home for quick games, grouped by genre. It opens on a launcher:

- **Geographism.** (geography): shown beside a round world map centred on the North Pole (an azimuthal equidistant projection, like the UN flag's, out to 60°S), drawn by `src/js/worldmap.js`.
  - **Globe**: name all 197 countries of the world.
  - **America**: name all 50 U.S. states, on the same globe with the rest of the world in flat grey.
- **Gameism.** (arcade): shown beside an arcade cabinet.
  - **Stack**: a falling-blocks puzzle (`src/js/tetrism.js`).
  - **Mines**: find 52 mines on an 18 by 14 board (`src/js/mineism.js`).
  - **Link**: join matching marks on a random grid (`src/js/linkism.js`).
  - **Blocks**: place pieces on an 8 by 8 board (`src/js/blockism.js`).
  - **Echo**: watch the lights, play them back (`src/js/echo.js`).
  - **Bricks**: paddle and ball against a random wall of bricks (`src/js/bricks.js`).
  - **Pegs**: aim, shoot and clear the solid pegs on random levels (`src/js/pegs.js`).
  - **Snake**: eat the rings, mind the walls (`src/js/snake.js`).
  - **Chess**: against the computer at five strengths (`src/js/chess.js`, `src/js/chess-core.js`).
  - **Pool**: 8-ball against the computer (`src/js/pool.js`).
- **Wordism.**: word games, fully offline (word lists bundled in `src/data/words.js`, built by `tools/build-words.mjs` from SCOWL).
  - **Guess**: find the five-letter word in six tries, a new word every game (`src/js/guessism.js`).
  - **Hunt**: trace words on a 4 by 4 letter grid in 3 minutes (`src/js/huntism.js`).
  - **Ladder**: turn one word into another, a letter at a time (`src/js/ladder.js`).
  - **Hangman**: guess the word before the drawing is finished (`src/js/hangman.js`).
- **Recallism.**: name everything in a list from memory (Presidents, Elements, Bible Books, FBS Teams, FBS Mascots, Pro Teams).
- **Logicism.**: puzzles worked out by logic.
  - **Sudoku**: random sudoku, Standard and Hard (`src/js/sudokism.js`).
  - **Picture**: picture logic, 5, 10 or 15 squares a side (`src/js/picture.js`).
  - **Flip**: clear a 5 by 5 board where each tap flips a plus shape (`src/js/flip.js`).
  - **Merge**: slide and join equal tiles on a 4 by 4 board (`src/js/merge.js`).

To add a genre or a game, add it to `SHELVES` / `GAMES` at the top of the launcher section in `src/js/game.js`. A game needs an `open` function that shows its screen. Globe and America are both entries in `QUIZZES` (their answers, globe data, wording, default times and where their globes face), so another name-them-all quiz on the globe is mostly a new entry there plus its data file.

Screens change with a quick, smooth fade, and the name you picked grows into the next heading. The circle in the Boredism mark grows into Geographism.'s map as the rest of the mark steps away, and the map curls up into Globe's globe (a blend of the two projections), turning with it as it spins up and settles. For America the map instead turns to face the U.S. while the rest of the world goes dark. Opening Default or Location, the menu's globe glides down into the game's globe, still facing the same way (America's zooms in to show all 50 states). For Gameism. the mark's square shrinks into the screen of an arcade cabinet that draws itself around it, and on its screen a T drops into the one gap, the full row blinks and clears, and it starts again; opening a game grows that screen into the game's board. Going back runs each one in reverse. With reduced motion turned on, screens just switch.

## Globe

Three ways to play:

1. **Classic**: type country names and watch them fill in on a high-detail 3D globe you can spin and zoom.
2. **Blind**: name every country from memory into six alphabetical columns of blank slots.
3. **Location**: name the highlighted country on the globe. It only counts for that country. The game starts on a random country, and after each answer it highlights a random country that borders the last one (or one of the nearest few if none of its neighbours are left). Click any country to pick it yourself; Esc skips. No borders are drawn between places you haven't found, so you can't hunt for a shape; each outline appears as you get it right.

## America

The same three modes for the 50 states, on the same globe with the same zoom and turning. Every other country is solid ink (light in the dark look), the Great Lakes stay water, and each state you name fills in. A fine line of paper runs around the U.S. so the named states never merge into the dark land next to them. Blind has five columns of ten and the review buttons are four regions: the South is the 11 states that seceded, and the rest follow the Census regions (Delaware and Maryland in the Northeast, Kentucky and West Virginia in the Midwest, Oklahoma in the West). Default times are 10:00, 10:00 and 12:00. Full names are the answers (plus "hawai'i" and "washington state"); postal codes aren't, since many are the start of other names. Records are kept apart from Globe's.

## Flags

A fourth row on both menus. Every flag (197 countries, or the 50 states) comes up in a random order that stays fixed for the game. Type the name of the one showing to move on to the next; Next or Esc skips, Previous goes back, and the numbered squares jump to any flag. The globe sits beside the flag and turns to each one you name, filling it in as in Classic. Flags are the published files, unaltered (svg-country-flags, region-flags, plus the current Utah, Minnesota and Mississippi flags from Wikimedia Commons in `tools/flags/`), shown slightly transparent. Where a state flag spells out the state's name (MONTANA, a seal's lettered rim), a box in the surrounding colour is laid over the words; the shapes are in `tools/flag-masks.json`. After the game, click a country or state on the globe to bring up its flag. Default times: 15:00 for countries, 8:00 for states.

## Capitals and Shapes

Two more rows under Flags on both Globe's and America's menus, dealt the same way as Flags (a random order fixed for the game, Previous/Next/Esc, numbered squares, the globe turning to each answer). **Capitals** shows a country's or state's name, lit up on the globe; type its capital. Where a country has more than one capital, or its government sits elsewhere, each is accepted (La Paz or Sucre, Pretoria, Cape Town or Bloemfontein, Kiev or Kyiv); the list is `src/data/capitals.js`. **Shapes** shows only the outline, solid ink, on an equal-area map centred on the place so it isn't stretched, scaled to fill the frame (islands too small to see get a dot); type its name. Default times: 15:00 for countries, 8:00 for states.

## Gameism.

Every game is black and white with the same e-paper look, and every screen, quizzes included, follows the same pattern (`src/js/arcade-kit.js` builds the shared parts):

- **The bar** above the board holds the choices (size, level, side), then the numbers, then one main button at the right. It takes the board's width. Long scores step down in size so they never run into the button. Tools you use while playing (Flag, Undo, Mark) sit under the board.
- **On a computer** (1180 px and wider) the name stands beside the board, so the board gets the full height. On a phone the board takes the full width.
- **No instructions on screen.** A "?" beside each name drops its rules, with the keys listed separately; tap it again, tap elsewhere or press Esc to close.
- **No boxes** before or after a game. A game starts with your first move (or straight away for Hunt and Bricks). At the end nothing covers the board: the numbers report the result, Best turns into "New best" when you set one, and the main button becomes a solid "Play again". "New game" and "Give up" ask "Sure?" once if there's something to lose.
- **Every win ends the same way**: the board's outline lifts off twice and fades, with one short sound. All sounds are one family of soft mallet notes made with Web Audio (no sound files), switched by the speaker in the header.
- **Your place is kept** in every game and quiz, per size or level where there are several. Action games and quizzes come back paused. Games stop when you switch apps or tabs.
- **Keyboard and screen readers**: Tab reaches one stop per board and the arrows move inside it. The puzzles read out the square you're on, and every game reads out its result. With reduced motion turned on, screens and finishes just switch.

Rows on the launcher stay blank unless they have a personal best to show. Every game fits a 1280 by 800 laptop screen without scrolling, and a phone without sideways scrolling.

**Stack.** Seven pieces of solid ink blocks, dealt from a shuffled bag of all seven. Pieces turn with the standard rotation system and its wall kicks and show a dashed outline where they will land, with the next piece shown beside the well. A new piece appears whole at the top of the well, unless the stack is in its way. A piece locks half a second after it lands, and moving or turning it resets that up to 15 times. Every seven lines is a level, and each level up to 5 moves a level and a half along the standard speed curve, then three quarters of a level from 6 on, so it gets fast quickly but stays playable. Scoring: 100, 300, 500 or 800 times the level for one to four lines, 50 times the combo times the level for clears in a row, half again for back-to-back fours, and 1 a row for soft drops and 2 a row for hard drops. There's no hold. Controls are the same everywhere: arrow keys laid out under the well like a keyboard's (left, down and right along the bottom, turn on the up key), which you can tap or click, and which light up as you press the real keys. Down drops faster; down twice quickly drops the piece (Space works too). P or Esc pauses.

**Mines.** 18 by 14 with 52 mines (about one square in five, as in expert games), laid after your first dig so that square and its neighbours are always clear. Covered squares are a solid two-tone checker and dug squares are plain paper, so they're easy to tell apart in both looks. Click to dig; right-click, long-press or switch on Flag to flag; click a number whose mines are flagged to open the squares around it. Arrows, Space and F work too. On a narrow screen the board stands on its side.

**Link.** Join each pair of matching marks with a line; lines can't cross and every square has to be used. Every level is random: a single path is laid through every square (a zigzag shuffled with "backbite" moves) and cut into pieces of at least three squares, whose ends become the pairs, so each level has a solution, and any full solution wins. Grids from 5 by 5 to 9 by 9. Each pair has its own black-and-white mark, and lines are solid, double or dotted. No timer or records, since random levels vary in difficulty.

**Blocks.** An 8 by 8 board and three random pieces at a time; drag one on (on touch screens it floats above your finger). Full rows and columns clear; the rows and columns a piece would clear are outlined before you drop it. 1 point per block, and 10 x (1 + 2 + ... + n) for n lines at once, times the streak of clears close together. The game ends when no piece fits; the best score is kept.

**Sudoku** (listed first in Logicism.). A new 9 by 9 sudoku every time, with exactly one answer. A random solved grid has clues taken away in mirrored pairs while the puzzle keeps one solution and stays in its difficulty. Difficulty is graded by the hardest technique needed when always using the easiest one that works: Standard needs locked candidates or naked/hidden pairs and triples (at least 3 such steps) but nothing harder; Hard needs an X-wing, swordfish, jellyfish, XY-wing, XYZ-wing or quad. Puzzles needing chains or guessing are thrown away. Notes, undo, erase, a clash underline, a best time per difficulty, and a half-done puzzle is saved.

**Echo.** The Boredism square cut corner to corner into four triangles. Each round lights one more, then you play the chain back by tap, click or arrow keys. 0.42 s per light for rounds 1 to 5, 0.32 s to 13, then 0.22 s, with 0.05 s between, 0.8 s before each round, 3 s for each press, tones of 415, 310, 252 and 209 Hz and a low buzz on a mistake. Best chain kept.

**Bricks.** A random wall each level (block, diamond, circle, ring, heart, pyramid, funnel, plus, hourglass, arch, stripes, wave, checker or a mirrored random blob); some bricks take two hits, more each level. The ball comes off the paddle at an angle set by where it hits. Mouse follows the pointer; a finger drags the paddle from anywhere on the board (so it never hides under the finger); arrow keys move it, Space launches, P pauses. 3 balls; the ball and paddle get a little faster and smaller each level. Best score kept.

**Pegs.** Random levels built from arcs, rings, waves, spirals, chevrons and staggered blocks, often mirrored. Clear all the solid pegs (about a quarter of them) with 10 balls to advance; the rest are plain (rings), and one plain peg a shot is a bonus peg (ring with a dot). Hit pegs light and clear when the ball leaves; a stuck ball clears what it rests on. Plain 10, target 100, bonus 500, times x2/x3/x5/x10 at 10/15/19/22 targets cleared. A moving cup catches a free ball (touching its outside walls counts), as do 25k/75k/125k points in one shot. The cup is a rimmed bucket that rides the floor and bobs when it catches a ball, which drops in behind its front. The last solid peg raises five bins (10k/50k/100k/50k/10k, the middle one solid) split by posts with round caps the ball bounces off; the bin it lands in fills in and the ball stays there. Each ball left is worth 10k. Aim with the mouse, a finger or arrow keys (Shift for fine aim), with a dotted guide to the first peg; click, tap, Shoot or Space shoots. Best score kept.

**Snake.** A 17 by 15 board, one square every 135 ms at a steady speed (it never speeds up), three squares long at the start with the first ring straight ahead, one square longer per ring, and up to two quick turns queued so a fast U-turn always counts. Walls and your own body end it. The snake is one thick rounded line with two eyes that glides between squares; an eaten ring bursts as the head reaches it and the next pops in; a crash bumps the head and blinks the snake (nothing covers the board). Arrows or WASD, a swipe on the board, or the large arrow pad under it; the first turn starts, Space or P pauses (the glide holds where it stopped). Best score kept ("best:snake").

**Chess.** Play the computer at five strengths, rated about 500, 1300, 1600, 1900 and 2200 (picking a strength or White/Black starts a new game; Black turns the board round). Tap a piece then a square, or drag it; the piece's squares are marked (dots, rings for captures) and the last move is outlined. To castle, put the king on the rook or the rook on the king, by tapping or dragging (moving the king two squares works too); when it's allowed, the other piece is ringed. Every rule counts: castling, en passant, promotion (you pick the piece in a row under the board, never over it), and draws by stalemate, threefold repetition, fifty moves and too little material. Undo takes back your move and the answer. Best is the strongest level beaten without Undo ("best:chess"); the game in progress is kept ("chess:game").

The computer is our own (`src/js/chess-core.js`, no outside engine): a 0x88 board checked against the standard perft counts, and an alpha-beta search (iterative deepening, quiescence, transposition table, null move, late move reductions, killers, history) over the published PeSTO piece-square tables. It runs in a Web Worker built from its own source, and on the page if workers aren't allowed. Levels: 500 looks one move ahead with heavy noise and sometimes moves at random; 1300 looks two moves ahead, often slips, and likes its queen out early and near your king; 1600 three moves with fewer slips; 1900 searches 0.7 s; 2200 searches 1.5 s at full strength (about 9-10 moves deep in the middlegame). In test matches each level beat the one below most of the time (1300 beat 500 10/10, 1600 beat 1300 9.5/10, 1900 beat 1600 6/6, 2200 beat 1900 3/4). The ratings are estimates, not measured against rated players.

**Pool.** 8-ball against the computer, Normal or Hard (the choice is kept, "pool:mode"; switching starts a new game). You break first, then the break alternates. Aim by dragging on the table: a finger turns the cue around the cue ball by as much as it turns around it (gently when close to the ball), so the cue never jumps to where you touch; a tap points the cue at that spot, and a mouse drag follows the pointer. The cue stays where you left it when your turn starts; it never locks onto a ball. A guide shows the ghost ball, where the object ball goes and where the cue ball heads (a cross means the wrong ball first). Grab the power slot anywhere, pull down and let go to shoot (back to the top cancels), or use the arrow keys and Space. The round pad sets spin: top follows, bottom draws, left and right bend off the cushions. The first legal pot after the break decides solids or stripes; the stat row shows each side's group, how many are left, and whose turn it is in bold. Fouls (scratching, hitting nothing, hitting the wrong ball first) give the other side ball in hand: drag the cue ball anywhere (behind the line on the break). Pot the 8 after your group to win, in the pocket you call: on the 8 the shot waits until you tap a pocket (keys 1 to 6 on a computer), which gets a solid ring; the 8 in any other pocket, too early or with a foul loses. The computer calls its pocket too. Streak and Best count wins in a row for each level ("pool:stats", "best:pool").

The table is our own simulation (`src/js/pool.js`): a 64 by 32 inch bed with 2.25 inch balls, corner pockets 4.6 inches across the mouth and side pockets 5.2, with angled facings (142 and 104 degrees) that balls rattle off; cushions and jaws are line segments, stepped at 480 Hz. After the first hit the cue ball's spin takes over: a centre hit rolls on a little, top follows, bottom draws, fading toward a natural roll the further the ball travels first. It is drawn on canvas: the table once to a layer (black rail with diamonds, cushions, pocket lips), each ball as a small sphere painted pixel by pixel from its own rotation, so it rolls as it moves, with its number in a disc on each side (the 8 also has a thin white ring so it reads from any side), soft shadows, and a tapered cue that reaches off the table and fades. Normal picks from its three best pots and aims with a degree or two of error (about 45% of shots in self-play); Hard plays its six best pots out at three speeds and three spins, picks the one that leaves the best next shot, and plays safe when nothing is on (about 70%). Hard beat Normal 14 of 16 test games.

**Wordism.** Its art: the mark's triangle shrinks to the size and place of the A in the last word, then becomes that letter, on a board of letter squares, which draws itself in; guesses fill in row by row.

**Guess.** Six tries at a five-letter word; letters are marked right (solid ink), in the word elsewhere (thick ink ring) or out (washed out, faint), with a key under the keyboard. Tap any square of your row to type there and leave gaps while you think. Repeated letters are marked only as often as they're in the word. Answers are 2,000-odd common words (no plurals or past tenses); about 6,400 words are accepted as guesses. No word of the day: Play again gives another straight away. Streak, best streak and solve rate are kept; a word left half-way is saved.

**Hunt.** A random 4 by 4 grid (letters weighted like English, Q comes as Qu) that hides at least 40 common words. Drag through touching letters (corners count) or type a word and press Enter. 3-4 letters 1 point, 5: 2, 6: 3, 7: 5, 8+: 11. Rarer words count but aren't listed as missed. After 3 minutes you see the common words you missed; tap one to see it on the grid. Best score kept.

**Ladder.** Turn the top 4-letter word into the bottom one, one letter at a time, every step a real word. Ladders are random (both ends everyday words, no plurals), with a par of 4 or 5: the fewest steps through everyday words. Any dictionary word counts as a step, so beating par is possible. Letters already where the bottom word has them turn solid. Backspace on an empty row takes back a step; Give up shows a shortest way down. Streak = ladders in a row finished in par ("best:ladder").

**Hangman.** Guess an everyday word of 6 to 9 letters (no plurals or -ed/-ing forms) one letter at a time; six misses draw the figure and end the round. Keys turn solid (in the word) or wash out (not in it). At the end the letters you didn't get show plain in their places. Streak of words in a row kept ("best:hangman").

## Recallism.

Name everything in a list from memory before the time runs out, typed like Geographism (no Enter, case, accents and punctuation don't matter). On the home screen the globe's two curved lines and its equator straighten into the rules of a numbered list, the circle and triangle step away, and names fill the list in.

**Presidents.** All 47 in order, in four columns of numbered slots, 8:00. Last names are enough, and a last name fills every president who had it (both Adamses, both Harrisons, both Johnsons, both Roosevelts, both Bushes); Cleveland and Trump fill two slots each. Full names and FDR, JFK, LBJ, Ike also count.

**Elements.** All 118 on the periodic table (the f-block set below), 15:00. Each name drops into its square as its symbol; aluminium, sulphur and caesium count too.

**Bible Books.** The 66 books of the Protestant Bible in order, under Old and New Testament, 8:00. Numbered books take a digit, a word or a Roman numeral (1 Samuel, First Samuel, I Samuel).

**FBS Teams.** All 138 FBS college football schools of the 2026 season, under their 11 conferences (Pac-12 and Mountain West as rebuilt for 2026, with Sacramento State and North Dakota State new to FBS), 15:00. Short names count (Ole Miss, UCF, LSU, BYU, Pitt, UConn); "Miami" is Miami (FL), "Miami Ohio" the other.

**FBS Mascots.** The same 138 schools listed by conference; you name each team's nickname, 12:00. A nickname fills every school that has it (Tigers fills five).

**Pro Teams.** All 124 NFL, NBA, NHL and MLB teams in four leagues, 12:00. The nickname is enough, and a shared nickname (Giants, Cardinals, Panthers, Jets, Kings, Rangers) fills both. City plus nickname counts too. These long lists scroll; the stat row and answer box stay pinned at the top.

Named slots turn solid; after the game the missed ones show plain and nothing covers the list (the score sits in the closed answer box). The best (most named, then fastest) is kept as "best:recall:<set>" and shown in the stat row and on the list. Data: `src/data/recall.js`; game: `src/js/recall.js`.

## Logicism.

Puzzles you work out rather than react to. On the home screen the mark's square shrinks into the frame of a 12 by 12 picture-logic grid as the triangle and circle step away; the numbers come up beside it and the mark's triangle fills in, row by row, as the answer.

**Picture.** Each row and column has numbers: the runs of filled squares in that line, in order. Fill squares until every line matches and a picture appears. Puzzles are random (noise smoothed into blobs) and kept only if line-by-line logic alone solves them, so there's one answer and no guessing. Tap or drag to fill, right-click or switch on Mark to mark a square empty; arrows, Space and X work too. A line whose numbers are met fades. No box covers the finished picture: the bar reports the time and any new best. Bests per size: "best:picture:<n>".

**Flip.** A 5 by 5 board; tapping a square flips it and its four neighbours. Clear every solid square. Par (the true fewest taps, worked out by elimination over GF(2)) is at least 6 on every board. Best time: "best:flip".

**Merge.** Slide all tiles with the arrows, WASD or a swipe; equal tiles that meet join and score their sum, and a 2 or 4 comes up. Tiles get heavier as they grow (outlined, thick outline, then solid from 128). The game in progress is kept ("merge:game"); best score "best:merge".

## Phones

While Classic or Location is running on a phone, the game fills the visible screen (the part above the keyboard when it's open): score, pause and timer in a slim row, the answer box under them, and the globe taking the rest. The desktop layout doesn't change. On phones and tablets a button at the end of the answer box hides the keyboard (handy in Blind) until you tap the box again, and the end screen is a single column that fits the width. Flags on a phone works the same way, with the flag right under the answer box, then Previous/Next, and the globe filling the rest at the bottom; the numbered squares come back after the game.

## Play

Open `dist/boredism.html` in any browser. It is one self-contained file and works offline.

## Put it online

Play it at **https://olivermonrose.github.io/Boredism/**. The capital B matters.

`docs/` is the same game as a web app, served by GitHub Pages (Settings > Pages > Deploy from a branch > `main` and `/docs`). Installed on a phone or computer, it runs full screen with its own icon, and `sw.js` keeps a copy so it works with no connection. The flags (the biggest part) load after the page, in `docs/data/flags.js`.

The home screen has an **Install the app** button there. Where the browser can install it in one press, it does; everywhere else the button opens the steps for that phone or computer (`src/js/install.js`), which also have their own link: https://olivermonrose.github.io/Boredism/#install. The button is hidden in the installed app and in the other builds.

`npm run build:icons` redraws the icon, the picture a shared link shows, and the pictures in Android's install box. Build first, then again after. If the site moves, change `SITE` in `tools/build-single.mjs`.

Every screen has its own address, like `#snake` or `#globe-flags`, so links and the Back button work. Records and unfinished games are kept in the browser they were played in.

## How answers work

- Answers count the instant they match. There is no Enter key.
- Case, accents, punctuation, `&` vs `and`, hyphens and a leading "the" don't matter.
- Shortcuts like `dprk`, `burma`, `drc`, `uae`, `usa`, `uk`, `holy see`, `swaziland` are accepted. The full list lives in `src/data/countries.js` (`alt`).
- When a name is also the start of a longer one (`uk` / `ukraine`, `niger` / `nigeria`), the game waits 600 ms so you can keep typing.

## Timer

Set any time limit before you start (default 15:00), or pick the stopwatch to count up. During a countdown, **+1:00** adds a minute (runs with added time don't count as a personal best). Personal bests are saved in your browser, with the date you set them.

## Look

An e-paper style: bold Helvetica (a bundled clone, TeX Gyre Heros), soft ink on plain off-white paper, in flat greys. There is no grain, no dot screens and nothing near black, to be easy on the eyes. Countries you name turn solid; ones you missed turn grey. The Light / Dark toggle in the top bar is remembered; until you use it the game follows your system setting.

## Countries

The 197 are the 193 UN member states plus Vatican City, Palestine, Kosovo and Taiwan. Territories such as Greenland and Western Sahara are drawn in a darker paper tone and aren't part of the quiz.

## Development

```sh
npm install
npm run build:map     # rebuild src/data/globe.js from Natural Earth (optional)
npm run build:states  # rebuild src/data/usgeo.js from the Census outlines (optional)
npm run build:flags   # rebuild src/data/flags.js, gzipped (optional)
npm run build:icons   # redraw src/icons/ from the mark (optional)
npm run build         # bundle src/ into dist/boredism.html, dist/page/ (page + flags) and docs/
npm test              # answer-matching, data and game-rule tests
npm run test:e2e      # browser tests of the built game, in seven parts side by side (headless Chrome)
npm run test:bot      # a bot plays every game over and over, looking for crashes and wrong scores
```

`src/index.html` also runs directly from the `src` folder without building.

The flag files are stored gzipped and base64-encoded in `src/data/flags.js` (about half the size of the raw SVG text) and unpacked in the browser with `DecompressionStream`; the files themselves are unchanged.

Map data: [Natural Earth](https://www.naturalearthdata.com/) 1:10m admin-0 countries (public domain), via [world-atlas](https://github.com/topojson/world-atlas). State outlines: U.S. Census Bureau cartographic boundaries, 2017 (public domain), via [us-atlas](https://github.com/topojson/us-atlas); the Great Lakes from Natural Earth 1:10m lakes. Flags (public domain, used as published): countries from [svg-country-flags](https://github.com/hampusborgos/country-flags), states from [region-flags](https://github.com/behdad/region-flags), Utah, Minnesota and Mississippi from Wikimedia Commons (flags are not redrawn or recoloured). The globe uses [d3-geo](https://github.com/d3/d3-geo), [d3-array](https://github.com/d3/d3-array) and [topojson-client](https://github.com/topojson/topojson-client) (ISC licence), copied into `src/js/vendor/`.

Font: Latin subsets of [TeX Gyre Heros](https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros) by the GUST e-foundry, renamed "Boredism Sans" as its licence requests for changed copies (GUST Font License, in `src/fonts/`).
