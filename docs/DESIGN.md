# Design

How 3D Skate is put together, and why. The research behind the numbers is in
[RESEARCH.md](RESEARCH.md).

## What it is for

A person who wants to skate better should come away with two things: a feel for what the
body has to do, and an understanding of why that works. So the site is a game you play
with your hands, and every movement in it shows its own explanation: the forces, the
joints and muscles, the ice, and the marks the blades leave.

The four things the game always shows together:

| | Where you see it |
| --- | --- |
| **Physics** | Live panel (speed, lean, turn radius, g-force, friction and drag, spin rate, jump height and air time), force arrows on the skater, the science page |
| **Biomechanics** | A jointed skater whose pose comes from the same state as the physics, knee and balance gauges, a muscle map, pressure under each foot |
| **Environment** | Three rinks with different ice, an ice lab to change temperature, blade hollow, roughness and wind and feel the result |
| **Footwork and positioning** | Tracings cut into the ice, coloured by edge, the edge code used by coaches (for example LFO: left forward outside), a mini-map, a coach who skates each skill first |

## Which skating

Ice skating, with the lesson ladder of figure skating's "skating skills". The early
lessons are shared with hockey and speed skating. See RESEARCH.md for the reasoning.

## The game

- **Academy:** 14 lessons in order. Each has a briefing with five tabs (technique, physics,
  body, footwork, controls), a coach demonstration, goals to complete, and one to three
  stars. A lesson opens when the one before it has a star.
- **Free skate:** open ice with an ice lab side panel, five standing challenges, a score
  feed that names what you just did (for example "Waltz jump, 0.31 m high"), and three
  rinks: an indoor arena, a mountain lake and a pond under the aurora.
- **Science:** six short interactive sections that use the same formulas as the game.
- The title screen plays the coach's own program behind the menu.

### Lesson ladder

| # | Lesson | Level it matches | What it teaches |
| --- | --- | --- | --- |
| 1 | First glide | Basic 1 | Ready stance, first pushes, two-foot glide, dip |
| 2 | Stroking | Basic 2 | Pushing sideways off the inside edge, full extension, knee bend gives power |
| 3 | Glide: friction and drag | Physics lab | Coasting: what slows you, and how a crouch helps |
| 4 | Snowplow stop | Basic 1 to 2 | Stopping by scraping, weight over the middle of the blades |
| 5 | Edges and curves | Basic 3 to 5 | Lean makes the curve: tan(lean) = v² / (r g) |
| 6 | Slalom | Basic 3 | Changing edge in rhythm, knees as shock absorbers |
| 7 | Crossovers | Basic 4 to 5 | Pushing through a curve, outside leg over, inside leg under |
| 8 | Hockey stop | Basic 6 | Turning both blades across the travel, knees bent |
| 9 | Backward and turns | Basic 2 to 6 | Three-turn, backward C-cuts, mohawk |
| 10 | Spins | Basic 3 to Free Skate | Angular momentum: pull in to speed up |
| 11 | First jumps | Basic 6 to Free Skate 1 | Bunny hop and waltz jump, take-off and soft landing |
| 12 | The Axel and beyond | Free Skate | Rotation in the air, backward take-offs, landing on a whole count |
| 13 | Figure eight | School figures | Two matched circles, one clean change of edge |
| 14 | Free skate | Program | 75 seconds: put the skills together for a score |

### Controls

| Key | Action |
| --- | --- |
| A / D or arrows | Lean left and right |
| W | Push (stroke) |
| S | Bend the knees: hold for the ready stance, keep holding to sink deep |
| Space | Jump: hold to load, release to take off |
| Shift | Tuck: pull in for spins and in the air |
| R | Spin |
| Q, E | Three-turn, mohawk |
| F, X | Hockey stop, snowplow |
| Z, C | Glide on the left or right foot |
| V, B, P, T, L | Camera, muscles, force arrows, tracings, slow motion |
| I, N, M | Ice lab, fresh ice, mute |
| Esc, H | Pause, help |

Touch screens get a steering pad and buttons. A gamepad works too.

Three choices make the keyboard fair, because a key is only ever down or up:

1. **Lean is eased in** (about 0.3 s to a full lean), comes back upright faster, and rolls
   over to the opposite edge fastest of all, so a slalom stays snappy.
2. **One key, two knee depths.** Holding S settles at the ready stance. Keeping it held
   for a second and a half sinks into a deep bend.
3. **Edge assist** (on by default, in Settings) stops the lean just inside what the ice
   can hold. On poor ice the same key press then draws a wider curve instead of a fall.
   Switch it off and a lean too far skids, then falls. **Landing assist** does the same
   job for jumps: it opens the arms in time to land on a whole rotation.

`tests/keyboard.test.js` plays the lessons with on/off keys only, so a change to the feel
that makes a lesson impossible on a keyboard fails the build.

## How it is built

```
index.html            page shell, loading screen
src/main.js           entry
src/app.js            screens, sessions, settings, the frame loop
src/input.js          keyboard, touch and gamepad into one input state
src/sim/              the skating model: no graphics, runs in Node for tests
  physics.js            friction, grip, drag, lean, spin and jump formulas
  skater.js             one skater: strokes, edges, stops, turns, spins, jumps, falls
  pose.js               joint positions for the current state, leg reach, centre of mass
  biomech.js            muscle effort, foot pressure, landing load
  bounds.js, naming.js  rink edges, names of edges and jumps
src/game/             lessons, goals and stars, the coach's scripts, scoring
src/gfx/              the picture: rinks, skater, tracings, particles, cameras, overlays
  soft.js               a small CPU renderer used when WebGL is not available
src/ui/               head-up display and menus (HTML over the canvas)
src/sw.js             service worker template
scripts/              build the service worker, verify the build offline, make icons
tests/                unit tests and a whole-game test
.github/workflows/    lint, test, build, verify, publish to GitHub Pages
```

- **No server and no outside requests.** Everything is static files. three.js is bundled.
  The skater, rinks, icons and sounds are generated in code, so there are no model,
  texture or audio files to fetch.
- **The model is separate from the picture.** `src/sim` knows nothing about graphics. The
  game steps it at a fixed 120 Hz and draws whatever state it is in, so the tests, the
  coach and the player all run exactly the same skating.
- **The coach is a script, not a recording.** Each lesson's demonstration is a short list
  of phases that feed the same inputs a player has. The tests run every script and
  require it to earn its stars, which keeps the lesson goals achievable.
- **One state, many views.** The pose, the force arrows, the gauges, the muscle map and
  the tracings all read the same simulation state on the same frame, so what the body
  shows always matches what the numbers say.
- **Graphics fall back.** If the browser has no WebGL, the same scene is drawn by a
  built-in software renderer at a lower resolution, and the title screen says so.
  Adding `?renderer=soft` to the address forces it.

## Offline and installing

- `public/manifest.webmanifest` makes the site installable. Paths are relative, so it
  works under `/3D-Skate/` on GitHub Pages or at the root of any host.
- After the build, `scripts/build-sw.mjs` lists every file in `dist`, hashes the list into
  a version and writes `dist/sw.js`. On first visit the service worker saves all of them.
  After that the game starts from the saved copy, with or without a network.
- A new version is fetched in the background. The page offers "Reload" when it is ready
  and never swaps files under a running game.
- Progress, stars and settings are kept in the browser's local storage on the device.

## Publishing

`.github/workflows/deploy.yml` runs on every push to `main`: lint, tests, build, an
offline check of the built site, then a GitHub Pages deployment. Pull requests run
everything except the deployment. The one setting it needs is Settings → Pages → Source:
"GitHub Actions".

## Testing

- `tests/physics.test.js`, `sim.test.js`, `pose.test.js`: the formulas against published
  numbers, and the skater's behaviour (lean and radius, stops, spins conserve angular
  momentum, jumps follow projectile motion, falls).
- `tests/lessons.test.js`: every lesson's coach script completes its goals.
- `tests/keyboard.test.js`: the lessons played with keys that are only down or up.
- `tests/app.test.js`: the whole game in a simulated browser: menus, a lesson from
  briefing to result, saved progress, free skate, the ice lab, science, settings.
- `tests/soft.test.js`, `storage.test.js`, `sw.test.js`: the fallback renderer, saved
  data, and the service worker's offline behaviour.
- `scripts/verify-dist.mjs`: loads the built site through its own service worker with the
  network cut off.

## Limits

- The skater is a point mass with a pose drawn over it, not a full rigid-body simulation.
  RESEARCH.md lists what the model simplifies.
- Scores follow the shape of real judging (harder is worth more, quality scales it,
  repeats count less, falls cost) but are not the official tables.
- It teaches understanding and timing. It does not replace a coach, a helmet or ice time.
