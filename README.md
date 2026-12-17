# 3D Skate

An ice skating academy you can play in the browser. You skate a real-size rink in 3D, and
the game shows what makes each skill work: the forces on the skater, the balance point,
the muscles doing the work, and the tracing your blades leave on the ice.

**Play it:** https://sloth-os.github.io/3D-Skate/

It installs as an app and works with no network after the first visit.

## What is in it

- **14 lessons**, in the order skaters really learn them: stance and first glide, stroking,
  a glide lab (friction and air drag), snowplow stop, edges, slalom, crossovers, hockey stop,
  backward skating with three-turns and mohawks, spins, first jumps, the Axel and toe jumps,
  a school figure eight, and a 75-second free program that is scored.
- **Each lesson has a briefing** in four parts (technique, physics, body, footwork), a
  **coach who demonstrates it** on the ice, goals with live progress, coaching tips that
  react to what you do, and one to three stars.
- **Free skate and the ice lab.** Three places to skate (an indoor arena, a mountain lake in
  wind, a small pond under the northern lights). Change the ice temperature, the blade
  hollow, the roughness and the wind while you skate and feel the glide and grip change.
- **See the science as you skate:** force arrows (velocity, gravity, ground reaction,
  centripetal force, push, resistance), centre of mass and balance point, the predicted
  curve from your lean, jump arcs, muscles lit by how hard they work, joint angles, blade
  pressure under each foot, and tracings coloured by edge (blue outside, orange inside).
- **A science page** with six small experiments: lean angle, spin speed, jump height and
  air time, ice temperature, stopping distance and air drag.

The numbers come from skating research. See [docs/RESEARCH.md](docs/RESEARCH.md) for the
sources and [docs/DESIGN.md](docs/DESIGN.md) for how the model and the game are built.

## Controls

| Key | What it does |
| --- | --- |
| `A` `D` or `←` `→` | Lean left or right. The lean is the turn. |
| `W` or `↑` (hold) | Push: strokes forward, C-cuts backward, crossovers while leaning. |
| `S` or `↓` (hold) | Bend your knees to the ready stance. Keep holding to sink into a deep bend. |
| `Space` (hold, release) | Jump. Hold `W` at take-off for a toe-pick jump. |
| `Shift` (hold) | Tuck in: faster rotation in the air and in spins. |
| `R` | Start or leave a spin. In a spin, `S` sits and `W` makes a camel. |
| `Q` `E` | Three-turn, mohawk: change between forward and backward. |
| `F` `X` | Hockey stop, snowplow stop. |
| `Z` `C` | Glide on the left or the right foot alone. |
| `V` | Change camera (follow, side-on, front, orbit, overhead). |
| `P` `B` `T` | Force arrows, muscles, blade tracings. |
| `L` `M` `N` | Slow motion, sound, fresh ice. |
| `I` | Ice lab (in free skate). |
| `Esc` `H` | Pause, help. |

On a phone or tablet there is a lean pad and buttons on the screen. A gamepad works too.

Two helpers are on by default and can be switched off in Settings. **Edge assist** stops
your lean just inside what the ice can hold, so a held key never throws you off the edge.
**Landing assist** opens the arms at the right moment so a jump lands on a whole rotation.

## Run it yourself

You need Node 22 or newer.

```sh
npm install
npm run dev        # play at the address it prints
npm test           # physics, skating model, lessons, keyboard play, pose, renderer, offline, the whole game
npm run lint
npm run build      # writes dist/ with the service worker and its file list
npm run check      # lint + test + build + a check that dist/ works offline
npm run preview    # serve dist/ the way GitHub Pages will
```

`node tools/render.mjs --lesson axel --t 9 --cam side --vectors --out axel.png` draws a
frame of the real scene to a PNG file without a browser. It is how the look of the game was
checked while it was built.

## Publishing

`.github/workflows/deploy.yml` runs on every push to `main`: it lints, tests, builds,
checks that the build works offline, and publishes `dist/` to GitHub Pages. In the
repository settings, **Pages → Build and deployment → Source** must be **GitHub Actions**.

The site uses only relative links, so it works under `/3D-Skate/` or any other path.

## Offline and installing

`src/sw.js` is a small hand-written service worker. At build time
`scripts/build-sw.mjs` fills in the list of every built file and a version made from their
contents. On the first visit the worker saves all of them (about 1 MB); after that the game
starts from the saved copy, with or without a network. A new version downloads in the
background and the game offers a Reload button when it is ready.

Use your browser's "Install app" or "Add to Home Screen" to install it. Progress, stars
and settings are kept in the browser on your device only.

## Graphics

The game draws with WebGL through three.js. Everything in the scene is built from code:
there are no image or model files, and nothing is loaded from other sites.

If WebGL is not available, the game switches by itself to a small software renderer
(`src/gfx/soft.js`) that draws the same scene on the CPU at a lower resolution. Add
`?renderer=soft` to the address to try it on any machine.

## Layout

```
src/sim/      skating model: physics, skater, pose, biomechanics (no graphics, fully tested)
src/game/     lessons, goals, scoring, the coach's scripts
src/gfx/      rinks, skater figure, camera, overlays, tracings, both renderers
src/ui/       on-screen panels and menus
src/app.js    the game loop that joins it all
src/sw.js     offline service worker
tests/        vitest suites
scripts/      build steps and the offline check
tools/        render frames to PNG without a browser
docs/         research notes and design
```
