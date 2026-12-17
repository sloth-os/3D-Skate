/**
 * The Academy: fourteen lessons from the first glide to a free-skate program.
 *
 * The order follows the Learn to Skate USA Basic 1 to 6 curriculum (stance and glides,
 * stroking, stops, edges, crossovers, backward skating and turns, spins, first jumps),
 * then goes on to the Axel and a short program. Every lesson says what to do
 * (technique), why it works (physics), what the body does (biomechanics) and where the
 * feet go (footwork). Sources are listed in docs/RESEARCH.md.
 */
import { G } from '../sim/physics.js';
import { steerToHeading, steerCircle, steerOval, steerToPoint } from './autopilot.js';

const kmh = (v) => (v * 3.6).toFixed(0);
const E = Math.PI / 2; // heading "east": toward +x, down the long axis of the rink

/* Small builders for coach demos. */
const straight = (inp, sim, heading = E) => {
  inp.steer = steerToHeading(sim, heading);
};
const coast = (say, seconds, crouch = 0.4, heading = E) => ({ say, max: seconds, input: (sim, inp) => { straight(inp, sim, heading); inp.crouch = crouch; } });
const strokeTo = (say, speed, crouch = 0.7, steer = (sim, inp) => straight(inp, sim)) => ({
  say,
  max: 14,
  until: (sim) => sim.v >= speed,
  input: (sim, inp) => {
    steer(sim, inp);
    inp.push = true;
    inp.crouch = crouch;
  },
});
const lapSteer = (sim, inp) => {
  inp.steer = steerOval(sim);
};

export const LESSONS = [
  /* ------------------------------------------------------------------ 1 --- */
  {
    id: 'stance',
    title: 'First glide',
    level: 'Basic 1',
    tagline: 'Find the skating stance, push off and glide.',
    start: { x: -22, z: 0, dir: E },
    keys: [['S', 'Bend knees'], ['W', 'Push (hold)'], ['A / D', 'Lean']],
    brief: {
      technique: [
        'Stand with your feet under your hips, knees soft, arms out in front and to the side at about hip height.',
        'Hold S to bend your knees: the knee meter rises into the green "ready" zone. Keep S held and you sink further into a deep bend. Then hold W to push: each stroke is one leg pushing sideways while you glide on the other.',
        'Let go of everything and glide on two feet. Finish with a dip: keep S held until you sink all the way down, back straight, arms forward.',
      ],
      physics: [
        'Ice is slippery along the blade and grippy across it. A blade glides forward almost freely, with a friction coefficient near 0.005, and refuses to slide sideways because its edge bites into the ice.',
        'That is why you cannot walk forward on skates: you push sideways against the edge, and the angle of the blade turns part of that push into forward motion.',
      ],
      body: [
        'Bent knees lower your centre of mass and let your legs work as springs. Weight sits from the middle of the blade toward the heel when you skate forward; reaching for the toes brings you onto the toe pick.',
        'Keep the upper body quiet. Balance corrections come from the ankles and knees, not from waving the arms.',
      ],
      footwork: [
        'Two-foot glide: blades parallel, hip-width apart, on the flats.',
        'Watch the tracings behind you. A push leaves a short diagonal line where the blade pressed out to the side.',
      ],
    },
    goals: (g) => [
      g.hold('Bend your knees into the ready zone and hold it', (c) => c.sim.knee >= 0.5 && c.sim.knee <= 0.86, 1),
      g.count('Push off with four strokes', 'stroke', (e) => e.completion >= 0.6, 4),
      g.travel('Glide 8 m on two feet without pushing', (c) => !c.input.push && c.sim.glideFoot === 'both' && c.sim.v > 0.8 && c.sim.mode === 'skate', 8),
      g.hold('Dip: glide in a deep knee bend', (c) => c.sim.knee > 0.88 && c.sim.v > 0.8, 1.2),
    ],
    tips: [
      { when: (c) => c.t > 6 && c.sim.v < 0.3 && c.sim.stats.strokes === 0, text: 'Hold W to push. Each stroke is one leg pressing out to the side.' },
      { on: 'stroke', when: (e) => e.knee < 0.4, text: 'Bend deeper before you push: a longer leg extension means a longer, stronger stroke.' },
    ],
    stars: (c) => {
      const s = c.m.falls === 0 && c.t < 40 ? 3 : c.m.falls <= 1 ? 2 : 1;
      return { stars: s, lines: [`Top speed ${kmh(c.m.topSpeed)} km/h`, `Falls ${c.m.falls}`] };
    },
    demo: () => [
      { say: 'Knees soft, weight over the middle of the blades.', max: 2.2, input: (sim, inp) => { inp.crouch = 0.6; } },
      { say: 'Push to the side: right, left, right, left.', max: 8, until: (sim) => sim.stats.strokes >= 4 && sim.stroke.phase === 'ready', input: (sim, inp) => { inp.push = true; inp.crouch = 0.6; straight(inp, sim); } },
      coast('Now nothing: just glide. Ice gives almost no resistance.', 4.2, 0.3),
      coast('Dip: sink low, arms forward, back straight.', 2.2, 1),
      coast('And up again.', 1, 0.2),
    ],
  },

  /* ------------------------------------------------------------------ 2 --- */
  {
    id: 'stroking',
    title: 'Stroking',
    level: 'Basic 2',
    tagline: 'Long, full pushes from bent knees build speed.',
    start: { x: -24, z: 8.5, dir: E },
    keys: [['W', 'Push (hold for rhythm)'], ['S', 'Bend knees'], ['A / D', 'Lean to steer']],
    brief: {
      technique: [
        'Hold S for a good knee bend and hold W to stroke in rhythm. Finish each push completely: the leg goes all the way out before it comes back.',
        'Recover the free foot close under your hip, then push with the other leg. Steer round the ends of the rink by leaning with A or D.',
      ],
      physics: [
        'The push is always square to the blade. With the blade turned out by an angle a, the forward share of the push is sin(a). The faster you go, the less you can turn the blade out, so each push adds less: top speed is where push power meets air drag.',
        'Skating speed measurements in ice hockey show the pattern: faster skaters use more hip abduction and a longer knee extension in each stride.',
      ],
      body: [
        'The push comes from the big extensors: gluteals at the hip, quadriceps at the knee, and the calf to finish through the front of the blade. The hip abductors drive the leg sideways.',
        'A deeper knee bend gives a longer push. Compare the speed you gain per stroke with stiff legs and with bent knees.',
      ],
      footwork: [
        'Glide on one foot while the other pushes: weight transfers fully onto the gliding foot.',
        'Tracings show a herringbone pattern of long diagonal lines. Short stubby lines mean short pushes.',
      ],
    },
    goals: (g) => [
      g.count('Make six full strokes with your knees bent', 'stroke', (e) => e.completion >= 0.9 && e.knee >= 0.5, 6, { parallel: true }),
      g.reach('Reach 22 km/h', (c) => c.sim.v, 6.1, { parallel: true }),
    ],
    tips: [
      { on: 'stroke', when: (e) => e.completion < 0.8, text: 'Hold W through the whole push. Cutting it short throws away the strongest part.' },
      { on: 'stroke', when: (e) => e.knee < 0.45, text: 'Sink lower (hold S). Knee bend is where the power comes from.' },
    ],
    stars: (c) => {
      const n = c.m.strokes;
      const s = n <= 10 ? 3 : n <= 14 ? 2 : 1;
      return { stars: s, lines: [`${n} strokes to reach 22 km/h (10 or fewer for 3 stars)`, `Top speed ${kmh(c.m.topSpeed)} km/h`] };
    },
    demo: () => [
      { say: 'Sink into the knees first.', max: 1, input: (sim, inp) => { inp.crouch = 0.85; } },
      strokeTo('Full extension on every push. Each one adds a little less as the speed climbs.', 6.2, 0.85, lapSteer),
      { say: 'Lean to follow the end of the rink.', max: 3, input: (sim, inp) => { lapSteer(sim, inp); inp.crouch = 0.5; } },
    ],
  },

  /* ------------------------------------------------------------------ 3 --- */
  {
    id: 'glide',
    title: 'Glide: friction and drag',
    level: 'Physics lab',
    tagline: 'See how little ice slows you, and how much the air does.',
    start: { x: -24, z: 8.5, dir: E },
    keys: [['W', 'Push'], ['S', 'Crouch (cuts air drag)'], ['P', 'Show forces']],
    brief: {
      technique: [
        'Build up to 22 km/h, then stop pushing and coast for 25 m. Watch the speed: it barely drops.',
        'Now coast in a deep crouch. You keep even more speed, because you present less area to the air.',
      ],
      physics: [
        'Friction of a steel blade on ice is tiny: measured values run from about 0.004 to 0.007. For a 60 kg skater that is a braking force of only 2 to 4 newtons.',
        'A thin film of meltwater, a fraction of a micrometre thick, lubricates the blade. It is made mostly by frictional heating, not by pressure. Friction is lowest near -7 °C: colder ice makes less water, warmer ice is soft and the blade ploughs in.',
        'Air drag grows with the square of speed: F = k v². At 22 km/h it is already several times the ice friction. Press P to see both arrows.',
      ],
      body: [
        'The speed-skating crouch (knees near 110°, trunk close to horizontal) roughly halves the drag of standing tall. The price is paid by the quadriceps, which hold the position isometrically.',
      ],
      footwork: [
        'A long two-foot glide draws two clean parallel lines. Any wobble in the tracing is speed scrubbed off sideways.',
      ],
    },
    goals: (g) => [
      g.reach('Build up to 22 km/h', (c) => c.sim.v, 6.1),
      g.travel('Stop pushing and coast for 25 m', (c) => !c.input.push && c.sim.mode === 'skate' && c.sim.v > 1, 25, {
        onStart: (c) => { c.m.coastV0 = c.sim.v; },
        onEnd: (c) => { c.m.coastV1 = c.sim.v; },
      }),
      g.travel('Coast another 15 m in a deep crouch', (c) => !c.input.push && c.sim.knee > 0.85 && c.sim.v > 1, 15),
    ],
    tips: [
      { when: (c) => c.m.coastV0 && !c.m.coastV1 && c.sim.knee < 0.5, text: 'Try the same coast in a crouch (hold S) and compare the drag arrow.', cooldown: 30 },
    ],
    stars: (c) => {
      const loss = (c.m.coastV0 || 0) - (c.m.coastV1 || 0);
      const s = loss <= 0.85 ? 3 : loss <= 1.2 ? 2 : 1;
      return { stars: s, lines: [`Speed lost over the 25 m coast: ${(loss * 3.6).toFixed(1)} km/h`, 'Coast it in a crouch to lose less than 3 km/h for 3 stars'] };
    },
    demo: () => [
      strokeTo('Build speed.', 6.4, 0.8, lapSteer),
      { say: 'Stop pushing. Crouch low: less air to push aside.', max: 9, until: (sim, ph) => (ph.d = (ph.d || 0) + sim.v / 120) > 27, input: (sim, inp) => { lapSteer(sim, inp); inp.crouch = 1; } },
      { say: 'Still gliding. Ice friction alone would take a very long time to stop you.', max: 6, until: (sim, ph) => (ph.d = (ph.d || 0) + sim.v / 120) > 17, input: (sim, inp) => { lapSteer(sim, inp); inp.crouch = 1; } },
    ],
  },

  /* ------------------------------------------------------------------ 4 --- */
  {
    id: 'snowplow',
    title: 'Snowplow stop',
    level: 'Basic 1 to 2',
    tagline: 'Glide, bend, slide: the first stop every skater learns.',
    start: { x: -22, z: 0, dir: E },
    keys: [['W', 'Push'], ['X', 'Snowplow (hold)'], ['S', 'Bend knees']],
    brief: {
      technique: [
        'Get up to a jogging speed, then hold X. The skater turns the toes in, pushes the heels out and scrapes the inside edges across the ice.',
        'Bend your knees while you stop (hold S). Pressing down into the ice is what makes the blades bite.',
      ],
      physics: [
        'Stopping means turning motion into heat and ice shavings. Turn a blade across the direction of travel and it no longer glides: it scrapes, and friction jumps by a factor of fifty or more.',
        'Stopping distance is d = v² / (2a). Double the speed and you need four times the distance.',
      ],
      body: [
        'The legs rotate inward from the hips (internal rotation) and the adductors hold the wedge. Knees bend and stay over the toes; the trunk stays upright so the weight does not tip forward.',
      ],
      footwork: [
        'Both blades on inside edges, toes together, heels apart: an upside-down V.',
        'The tracing is two wide white scrapes that fan out, then end.',
      ],
    },
    props: [{ type: 'zone', x: 4, z: 0, w: 14, d: 8, label: 'Stop zone' }],
    goals: (g) => [
      g.reach('Skate up to 14 km/h', (c) => c.sim.v, 3.9),
      g.event('Snowplow to a complete stop (hold X)', 'stop', (e) => e.kind === 'snowplow' && e.v0 >= 3, {
        onDone: (e, c) => { c.m.stopD = e.distance; c.m.stopV0 = e.v0; },
        onMiss: (e, c) => { if (e.kind === 'snowplow') c.tip('Start the stop from a little more speed.'); },
      }),
    ],
    stars: (c) => {
      const a = (c.m.stopV0 * c.m.stopV0) / (2 * c.m.stopD);
      const s = a >= 2.15 ? 3 : a >= 1.7 ? 2 : 1;
      return {
        stars: s,
        lines: [`Stopped from ${kmh(c.m.stopV0)} km/h in ${c.m.stopD.toFixed(1)} m`, `Average braking ${a.toFixed(1)} m/s² (bend your knees more to brake harder)`],
      };
    },
    demo: () => [
      strokeTo('A few strokes to get moving.', 4.3, 0.6),
      coast('Glide on two feet.', 0.8, 0.5),
      { say: 'Toes in, heels out, knees bent: press the inside edges into the ice.', max: 7, until: (sim) => sim.v === 0, input: (sim, inp) => { inp.plow = true; inp.crouch = 0.95; } },
      { say: 'Stopped.', max: 1.2 },
    ],
  },

  /* ------------------------------------------------------------------ 5 --- */
  {
    id: 'edges',
    title: 'Edges and curves',
    level: 'Basic 3 to 5',
    tagline: 'Lean onto an edge and the blade carves a circle.',
    start: { x: 0, z: 7, dir: E },
    camera: 'chase',
    keys: [['A / D', 'Lean left / right'], ['W', 'Push'], ['S', 'Bend knees'], ['Z / C', 'Glide on left / right foot']],
    props: [{ type: 'circle', x: 0, z: 0, r: 7, band: 1.5 }],
    brief: {
      technique: [
        'Follow the blue circle to the left for three quarters of a lap, then turn round and follow it to the right.',
        'Steer by leaning, not by twisting your feet. Lean the whole body as one line from blade to head, and bend your knees to hold a deeper edge.',
      ],
      physics: [
        'A curve needs a force toward its centre. Leaning puts your centre of mass inside the circle, and the edge pushes back along the line of your body.',
        'Balance fixes the lean: tan(lean) = v² / (r g). At the same speed a tighter circle needs more lean; at the same lean more speed gives a wider circle. The panel shows your radius next to the one this formula predicts.',
        'Short-track racers take 8 m corners at 11 m/s, which needs a lean of nearly 60°.',
      ],
      body: [
        'On a curve the two blades sit on different edges: the foot nearer the centre is on its outside edge, the other on its inside edge.',
        'The ankle, knee and hip stay stacked along the lean line. Breaking at the hip (leaning the shoulders only) drops the edge.',
      ],
      footwork: [
        'Edge names read foot, direction, edge: LFO is left forward outside. Circling left you are on LFO and RFI.',
        'Hold Z or C to lift one foot and feel a single edge carry the curve.',
      ],
    },
    goals: (g) => [
      g.lap('Circle to the left: stay in the lane for three quarters of a lap', { cx: 0, cz: 0, r: 7, ccw: true, turns: 0.75, key: 'left' }),
      g.lap('Now circle to the right for three quarters of a lap', { cx: 0, cz: 0, r: 7, ccw: false, turns: 0.75, key: 'right' }),
    ],
    tips: [
      { when: (c) => c.sim.v < 2 && c.t > 4, text: 'Keep some speed with W. A curve at walking pace needs almost no lean.', cooldown: 20 },
      { on: 'slip', when: () => true, text: 'The edge slipped: that lean was more than the ice could hold.' },
    ],
    stars: (c) => {
      const err = (c.m.leftErr + c.m.rightErr) / 2;
      const s = err <= 0.45 ? 3 : err <= 0.8 ? 2 : 1;
      return { stars: s, lines: [`Average distance from the line: ${(err * 100).toFixed(0)} cm`, 'Under 45 cm for 3 stars'] };
    },
    demo: () => [
      { say: 'Lean left: left foot on its outside edge, right foot on its inside edge.', max: 16, until: (sim, ph) => (ph.a = (ph.a || 0) + Math.abs(sim.yawRate) / 120) > 1.5 * Math.PI + 0.25, input: (sim, inp) => { inp.steer = steerCircle(sim, 0, 0, 7, true); inp.push = sim.v < 4.6; inp.crouch = 0.5; } },
      { say: 'Turn round to circle the other way.', max: 9, until: (sim) => Math.abs(Math.hypot(sim.x, sim.z) - 7) < 0.8 && Math.abs(steerCircle(sim, 0, 0, 7, false)) < 0.75, input: (sim, inp) => { inp.steer = steerCircle(sim, 0, 0, 7, false); inp.crouch = 0.6; inp.push = sim.v < 3; } },
      { say: 'Lean right: now the right foot has the outside edge.', max: 26, until: (sim, ph) => (ph.a = (ph.a || 0) + Math.abs(sim.yawRate) / 120) > 3 * Math.PI, input: (sim, inp) => { inp.steer = steerCircle(sim, 0, 0, 7, false); inp.push = sim.v < 4.6; inp.crouch = 0.5; } },
    ],
  },

  /* ------------------------------------------------------------------ 6 --- */
  {
    id: 'slalom',
    title: 'Slalom',
    level: 'Basic 3',
    tagline: 'Change from edge to edge through the cones.',
    start: { x: -25, z: 0, dir: E },
    keys: [['A / D', 'Lean'], ['W', 'Push'], ['S', 'Bend knees']],
    props: [-15, -9, -3, 3, 9, 15].map((x, i) => ({ type: 'cone', x, z: 0, side: i % 2 === 0 ? 1 : -1 })),
    brief: {
      technique: [
        'Weave through the six cones. Pass each one on the side shown by the green arrow on the ice: right of the first, left of the second, and so on.',
        'Change edge early. Start leaning toward the next cone while you are still passing the last one. Rise a little between turns and sink into each new edge.',
        'On a keyboard, tap rather than hold, and swap keys as you draw level with each cone. An easy jogging pace is plenty to start with.',
      ],
      physics: [
        'Each curve needs its own lean, so a slalom is a rhythm of falling from one side to the other. Your centre of mass travels a much straighter path than your skates.',
        'Tighter weaving or more speed both demand more lean: sideways force is m v² / r.',
      ],
      body: [
        'The knees act like shock absorbers: bend into the edge, extend through the change. This down-up-down rhythm unweights the blades just when they roll from one edge to the other.',
        'Keep hips and shoulders facing down the line. The legs swing under a quiet upper body.',
      ],
      footwork: [
        'Two-foot slalom: both blades roll together, left outside with right inside, then right outside with left inside.',
        'The tracing is a pair of matching S-curves.',
      ],
    },
    goals: (g) => [g.gates('Weave through all six cones', [-15, -9, -3, 3, 9, 15].map((x, i) => ({ x, z: 0, side: i % 2 === 0 ? 1 : -1 })))],
    tips: [{ when: (c) => c.sim.v < 2.2 && c.t > 3 && c.sim.x < 15, text: 'Carry more speed in. Push on the way to the first cone.', cooldown: 20 }],
    stars: (c) => {
      const t = (c.m.gateT1 || 0) - (c.m.gateT0 || 0);
      const s = t <= 7.5 ? 3 : t <= 10 ? 2 : 1;
      return { stars: s, lines: [`First to last cone in ${t.toFixed(1)} s`, 'Under 7.5 s for 3 stars'] };
    },
    demo: () => {
      const pts = [-15, -9, -3, 3, 9, 15].map((x, i) => [x, i % 2 === 0 ? 1.1 : -1.1]);
      const phases = [{
        say: 'Build speed before the first cone.',
        max: 8,
        until: (sim) => sim.x > -18.5,
        input: (sim, inp) => { inp.steer = steerToPoint(sim, -15, 1.1); inp.push = sim.v < 5.4; inp.crouch = 0.75; },
      }];
      pts.forEach(([x, z], i) => {
        phases.push({
          say: i % 2 === 0 ? 'Left edge...' : '...and over to the right edge.',
          max: 4,
          until: (sim) => sim.x >= x - 1.3,
          input: (sim, inp) => { inp.steer = steerToPoint(sim, x + 0.4, z, 3); inp.crouch = 0.65; inp.push = sim.v < 5; },
        });
      });
      phases.push({ say: 'Through.', max: 3, input: (sim, inp) => { inp.steer = steerToPoint(sim, 24, 4); inp.crouch = 0.4; } });
      return phases;
    },
  },

  /* ------------------------------------------------------------------ 7 --- */
  {
    id: 'crossovers',
    title: 'Crossovers',
    level: 'Basic 4 to 5',
    tagline: 'Keep pushing through the corner.',
    start: { x: 0, z: 7, dir: E },
    keys: [['A', 'Hold the lean'], ['W', 'Stroke: outside leg, then under-push'], ['S', 'Bend knees']],
    props: [{ type: 'circle', x: 0, z: 0, r: 7, band: 2 }],
    brief: {
      technique: [
        'Hold a steady lean to the left round the circle and keep stroking with W. Leaning past about 10° turns ordinary strokes into crossovers.',
        'The outside foot crosses over in front of the inside foot; then the inside leg pushes under and behind. Two pushes per cycle, and no moment where you are only coasting.',
      ],
      physics: [
        'On a circle the ice pushes you toward the centre with a force of m v² / r. At 20 km/h on this 7 m circle that is about 45% of your body weight, sideways.',
        'Crossovers let you keep adding energy while the edges are busy turning you. Both pushes press outward, against the curve, so the reaction drives you along the circle.',
      ],
      body: [
        'The first push is the usual one: hip abductors and extensors of the outside leg. The under-push is unusual: the adductors of the inside leg pull it across under the body.',
        'Hips and shoulders stay level and turned slightly into the circle. A deep knee bend on the inside leg keeps you low enough for the legs to cross.',
      ],
      footwork: [
        'Circling left: right foot strokes (RFI), crosses over and lands in front; left foot pushes under on its outside edge (LFO) and returns to the inside.',
        'From above the tracings show two interlaced arcs with short push-off tails to the outside.',
      ],
    },
    goals: (g) => [
      g.count('Six crossover strokes on the circle', 'stroke', (e) => e.cross, 6, { parallel: true }),
      g.lap('A full lap in the lane', { cx: 0, cz: 0, r: 7, ccw: true, turns: 1, band: 2, key: 'lap' }, { parallel: true }),
    ],
    tips: [
      { on: 'stroke', when: (e, c) => !e.cross && c.t > 3, text: 'Lean further into the circle while you push: the strokes only cross over once you are on a real edge.' },
    ],
    stars: (c) => {
      const t = c.m.lapTime;
      const s = t <= 8.3 ? 3 : t <= 10.5 ? 2 : 1;
      return { stars: s, lines: [`Lap time ${t.toFixed(1)} s (average ${kmh(44 / t)} km/h)`, 'Under 8.3 s for 3 stars'] };
    },
    demo: () => [
      {
        say: 'Lean in and keep stroking: outside leg over, inside leg under.',
        max: 22,
        until: (sim, ph) => (ph.a = (ph.a || 0) + Math.abs(sim.yawRate) / 120) > 2 * Math.PI + 0.5,
        input: (sim, inp) => { inp.steer = steerCircle(sim, 0, 0, 7, true); inp.push = sim.v < 6.3; inp.crouch = 0.75; },
      },
    ],
  },

  /* ------------------------------------------------------------------ 8 --- */
  {
    id: 'hockey-stop',
    title: 'Hockey stop',
    level: 'Basic 6',
    tagline: 'Turn both skates sideways and stop in a shower of ice.',
    start: { x: -24, z: 0, dir: E },
    keys: [['W', 'Push'], ['F', 'Hockey stop (hold)'], ['S', 'Bend knees: essential']],
    brief: {
      technique: [
        'Build up to 22 km/h. Sink into your knees with S, then hold F: hips and skates snap a quarter turn and both blades scrape side-on.',
        'Lean back, away from the direction you were travelling, and keep the knees bent until you have stopped.',
      ],
      physics: [
        'Both blades are now fully across the motion, shaving the ice. The braking force can exceed half your body weight, so you stop in a few metres instead of the fifteen a snowplow needs.',
        'That force acts at the ice, below your centre of mass, and tries to pitch you over the blades. You balance it by leaning back, just as you lean into a curve.',
      ],
      body: [
        'The front skate scrapes on its inside edge and the back skate on its outside edge. Hips and shoulders turn together.',
        'Stiff legs cannot follow the chatter of the blades. The knee bend absorbs it; without it the skates catch and you go over. Try it once with straight legs to see why.',
      ],
      footwork: [
        'Feet parallel, about shoulder-width apart, both side-on to the old direction of travel.',
        'The tracing is two broad parallel scrapes with a pile of snow at the end.',
      ],
    },
    goals: (g) => [
      g.reach('Build up to 22 km/h', (c) => c.sim.v, 6.1),
      g.event('Hockey stop with your knees bent (hold S, then F)', 'stop', (e) => e.kind === 'hockey' && e.v0 >= 5, {
        onDone: (e, c) => { c.m.stopD = e.distance; c.m.stopV0 = e.v0; },
        onMiss: (e, c) => { if (e.kind === 'hockey') c.tip('Start the stop from more speed: at least 18 km/h.'); },
      }),
    ],
    stars: (c) => {
      const a = (c.m.stopV0 * c.m.stopV0) / (2 * c.m.stopD);
      let s = a >= 5.6 ? 3 : a >= 4.7 ? 2 : 1;
      if (c.m.falls > 0) s = Math.max(1, s - 1);
      return {
        stars: s,
        lines: [`Stopped from ${kmh(c.m.stopV0)} km/h in ${c.m.stopD.toFixed(1)} m`, `Average braking ${a.toFixed(1)} m/s², ${((a / G) * 100).toFixed(0)}% of body weight`],
      };
    },
    demo: () => [
      strokeTo('Build speed.', 6.4, 0.8),
      coast('Sink into the knees first...', 0.5, 0.95),
      { say: '...then turn the hips and both skates side-on. Lean back.', max: 5, until: (sim) => sim.v === 0, input: (sim, inp) => { inp.hockey = true; inp.crouch = 0.95; } },
      { say: 'Stopped in about four metres.', max: 1.2, input: (sim, inp) => { inp.crouch = 0.4; } },
    ],
  },

  /* ------------------------------------------------------------------ 9 --- */
  {
    id: 'turns',
    title: 'Backward and turns',
    level: 'Basic 2 to 6',
    tagline: 'Three-turns, mohawks and skating backward.',
    start: { x: -22, z: -3, dir: E },
    keys: [['Q', 'Three-turn'], ['E', 'Mohawk'], ['W', 'Push (C-cuts when backward)'], ['A / D', 'Lean']],
    brief: {
      technique: [
        'Skate forward, lean onto a gentle curve with A, and press Q for a three-turn: you turn from forward to backward on one foot.',
        'Skating backward, hold W for C-cuts: each foot in turn carves a letter C out to the side. Look over your shoulder. Then press E for a mohawk, which steps from one foot to the other and brings you forward again.',
      ],
      physics: [
        'A turn does not change where you are going, only which way you face. Momentum carries on along the same curve while the body rotates half a turn above the blade.',
        'To let the blade pivot you rise slightly, taking weight off it at the instant of the turn, and turn on the front part of the blade where the rocker curve gives least resistance.',
      ],
      body: [
        'Rotation starts in the shoulders: they turn into the circle first, the hips follow, and the shoulders then check (counter-rotate) to stop the turn. Without the check you keep spinning.',
        'Skating backward the weight moves from mid-blade toward the ball of the foot, knees stay bent and the hips sit back as if on a chair.',
      ],
      footwork: [
        'Three-turn: same foot, the edge changes (LFO becomes LBI), and the tracing draws a "3" with its point toward the centre of the circle.',
        'Mohawk: the feet change, the edge keeps its name (inside to inside). Heel comes to instep as the new foot takes the ice.',
      ],
    },
    goals: (g) => [
      g.event('Three-turn from forward to backward on a curve (lean, then Q)', 'turn', (e) => e.kind === 'three' && e.to === 'backward' && e.onCurve, {
        onDone: (e, c) => { c.m.turnSpeed = e.speed; },
        onMiss: (e, c) => { if (e.kind === 'three' && !e.onCurve) c.tip('Lean onto an edge first: a three-turn is done on a curve.'); },
      }),
      g.travel('Skate backward for 15 m (hold W for C-cuts)', (c) => c.sim.facing < 0 && c.sim.v > 1 && c.sim.mode === 'skate', 15),
      g.event('Mohawk back to forward (E)', 'turn', (e) => e.kind === 'mohawk' && e.to === 'forward'),
    ],
    stars: (c) => {
      const s = c.m.falls === 0 && c.m.turnSpeed >= 3 ? 3 : c.m.falls === 0 ? 2 : 1;
      return { stars: s, lines: [`Three-turn at ${kmh(c.m.turnSpeed || 0)} km/h (11 km/h or more, with no falls, for 3 stars)`, `Lowest balance ${(Math.max(0, c.m.minBalance) * 100).toFixed(0)}%`] };
    },
    demo: () => [
      strokeTo('Forward strokes.', 4.2, 0.6),
      { say: 'Lean onto a left outside edge, shoulders turning in...', max: 1.1, input: (sim, inp) => { inp.steer = 0.45; inp.crouch = 0.65; inp.footL = true; } },
      { say: 'Three-turn: same foot, now on its back inside edge.', max: 0.8, input: (sim, inp, ph) => { inp.steer = 0.45; inp.crouch = 0.65; inp.footL = true; inp.three = ph.t < 0.1; } },
      { say: 'Backward C-cuts. Look where you are going.', max: 9, until: (sim, ph) => (ph.d = (ph.d || 0) + sim.v / 120) > 17, input: (sim, inp) => { inp.steer = steerToHeading(sim, 0.9); inp.push = true; inp.crouch = 0.6; } },
      { say: 'Mohawk: step to the other foot and you are forward again.', max: 1, input: (sim, inp, ph) => { inp.crouch = 0.6; inp.mohawk = ph.t < 0.1; } },
      coast('Glide out.', 1.5, 0.4, 0.9),
    ],
  },

  /* ----------------------------------------------------------------- 10 --- */
  {
    id: 'spin',
    title: 'Spins',
    level: 'Basic 3 to Free Skate',
    tagline: 'Pull in and spin faster: angular momentum at work.',
    start: { x: -14, z: 0, dir: E },
    keys: [['R', 'Enter / leave a spin'], ['Shift', 'Pull arms in'], ['S', 'Sit spin'], ['W', 'Camel spin']],
    brief: {
      technique: [
        'Skate at a gentle pace, 10 to 14 km/h, and press R. The skater hooks a tight edge, steps onto the spinning foot and turns the glide into rotation.',
        'Once the spin is centred, hold Shift to draw the arms and free leg in. Hold S for a sit spin or W for a camel. Press R again to step out backward.',
      ],
      physics: [
        'Angular momentum L = I ω stays nearly constant once the spin is going: only friction at the blade takes a little away. I is the moment of inertia, which depends on how far your mass is from the axis.',
        'Pull the arms in and I drops, so ω must rise. A textbook skater goes from 0.8 to over 5 revolutions per second this way. The rotational energy rises too: the extra comes from the work your muscles do pulling inward.',
        'Enter too fast and the spin travels across the ice instead of staying on one spot.',
      ],
      body: [
        'You spin on the "sweet spot" just behind the toe pick, on a back inside edge, with the axis running up through the skating hip and the head.',
        'The pull-in is hard work for the shoulders and the adductors: at 5 rev/s your hands want to fly outward with several times their own weight.',
      ],
      footwork: [
        'The entry is a forward outside edge that tightens into a three-turn. A good spin draws tiny overlapping loops on one spot.',
        'Fewer than three revolutions does not count as a spin.',
      ],
    },
    goals: (g) => [
      g.event('Enter a spin at 9 to 15 km/h (R)', 'spin-start', (e) => e.entrySpeed >= 2.4 && e.entrySpeed <= 4.2, {
        onMiss: (e, c) => c.tip(e.entrySpeed > 4.2 ? 'Too fast: the spin will travel. Glide down to about 12 km/h first.' : 'A little more speed gives the spin more to work with.'),
      }),
      g.reach('Pull in (hold Shift) to reach 2.5 revolutions per second', (c) => (c.sim.mode === 'spin' ? c.sim.spin.omega / (2 * Math.PI) : 0), 2.5),
      g.event('Hold the spin for six revolutions, then let it finish', 'spin', (e) => e.revs >= 6, {
        onDone: (e, c) => { c.m.spin = e; },
        onMiss: (e, c) => c.tip(`That spin was ${e.revs.toFixed(1)} revolutions. Stay in for six.`),
      }),
    ],
    tips: [
      { when: (c) => c.sim.mode === 'spin' && c.sim.spin.time > 1.2 && c.sim.armExt > 0.9, text: 'Hold Shift to pull your arms in and watch the rev counter.', cooldown: 12 },
    ],
    stars: (c) => {
      const e = c.m.spin;
      const s = e.maxRps >= 3.3 && e.revs >= 10 && e.travel < 0.15 ? 3 : e.maxRps >= 2.8 && e.revs >= 8 ? 2 : 1;
      return {
        stars: s,
        lines: [`${e.revs.toFixed(1)} revolutions, peak ${e.maxRps.toFixed(1)} rev/s`, `Entry ${kmh(e.entrySpeed)} km/h, travelled ${(e.travel * 100).toFixed(0)} cm`, '3 stars: 10 revolutions, 3.3 rev/s, centred'],
      };
    },
    demo: () => [
      strokeTo('A few easy strokes.', 3.9, 0.6),
      { say: 'Glide down to about 13 km/h.', max: 4, until: (sim) => sim.v <= 3.75, input: (sim, inp) => { straight(inp, sim); inp.crouch = 0.7; } },
      { say: 'Hook the edge and step into the spin. Arms wide: slow.', max: 1.5, until: (sim) => sim.mode === 'spin' && sim.spin.time > 1.1, input: (sim, inp, ph) => { inp.spin = ph.t < 0.1; inp.crouch = 0.7; } },
      { say: 'Arms and free leg in: same angular momentum, smaller I, faster spin.', max: 5.2, until: (sim) => sim.mode !== 'spin', input: (sim, inp) => { inp.tuck = true; } },
      { say: 'Open out to slow down, and step out backward.', max: 4, until: (sim) => sim.mode !== 'spin', input: (sim, inp, ph) => { inp.spin = ph.t > 1.2 && ph.t < 1.3; } },
      { say: 'Exit on a back outside edge.', max: 1.5, input: (sim, inp) => { inp.crouch = 0.5; } },
    ],
  },

  /* ----------------------------------------------------------------- 11 --- */
  {
    id: 'waltz',
    title: 'First jumps',
    level: 'Basic 6 to Free Skate 1',
    tagline: 'Bunny hop, then the waltz jump: half a turn in the air.',
    start: { x: -22, z: -2, dir: E },
    keys: [['Space', 'Hold to load, release to jump'], ['A', 'Lean for the take-off edge'], ['S', 'Bend knees to land softly']],
    brief: {
      technique: [
        'Bunny hop: glide straight and tap Space. A small hop, landing forward.',
        'Waltz jump: lean left onto a curve with A, hold Space for about half a second to sink into the knee, and release. You take off forward, turn half a revolution and land backward. Hold S as you come down so the knee bends on landing.',
      ],
      physics: [
        'In the air you are a projectile. Height depends only on your upward speed at take-off: h = v² / (2g). Leaving the ice at 3 m/s gives 46 cm and 0.6 s of flight, about what elite skaters get.',
        'Rotation has to be made on the ice. The curve of the take-off edge, plus the swing of the arms and free leg, gives you angular momentum. Once the blade leaves the ice it cannot change. A straight take-off has almost none: that is why the bunny hop does not turn.',
      ],
      body: [
        'Loading: ankle, knee and hip flex together, arms swing back. Take-off: everything extends, arms and free leg swing forward and up.',
        'Landing: toe pick first, then roll onto the blade as the knee bends. A stiff landing can put five to eight times body weight through the leg in a few hundredths of a second; a deep bend spreads it out.',
      ],
      footwork: [
        'Waltz jump for an anticlockwise skater: take off from the left forward outside edge (LFO), land on the right back outside edge (RBO).',
        'The landing position: free leg stretched behind, arms out to the sides, back straight. It is the same for every jump from here to the quadruples.',
      ],
    },
    goals: (g) => [
      g.event('Bunny hop: glide straight and tap Space', 'jump', (e) => e.target === 0 && e.landing !== 'fall' && e.height > 0.12),
      g.event('Waltz jump: lean left, hold Space half a second, release', 'jump', (e) => e.name === 'Waltz jump' && (e.landing === 'clean' || e.landing === 'stiff'), {
        onDone: (e, c) => { c.m.jump = e; },
        onMiss: (e, c) => {
          if (e.target === 0) c.tip('No rotation: lean onto the curve before you load the jump. The edge is what turns you.');
          else if (e.landing !== 'fall') c.tip(`That was ${e.landing}. Aim for exactly half a turn.`);
        },
      }),
    ],
    stars: (c) => {
      const e = c.m.jump;
      const s = e.landing === 'clean' && e.height >= 0.3 && c.m.falls === 0 ? 3 : e.landing === 'clean' ? 2 : 1;
      return {
        stars: s,
        lines: [`Waltz jump: ${(e.height * 100).toFixed(0)} cm high, ${e.airTime.toFixed(2)} s in the air`, `Landing ${e.landing}, about ${e.load.toFixed(1)} times body weight`, '3 stars: 30 cm, knee bent on landing, no falls'],
      };
    },
    demo: () => [
      strokeTo('Build a comfortable speed.', 4.6, 0.6),
      coast('Bunny hop: a quick spring off one foot.', 0.6, 0.5),
      { say: 'Bunny hop: a quick spring off one foot.', max: 0.12, input: (sim, inp) => { inp.jump = true; inp.crouch = 0.5; } },
      { say: 'Soft knees on landing.', max: 1.6, input: (sim, inp) => { inp.crouch = 0.8; straight(inp, sim); } },
      { say: 'Now a curve to the left: the edge will give the rotation.', max: 1.0, input: (sim, inp) => { inp.steer = 0.6; inp.crouch = 0.5; inp.push = sim.v < 4.2; } },
      { say: 'Sink into the knee, arms back...', max: 0.31, input: (sim, inp) => { inp.steer = 0.6; inp.jump = true; inp.crouch = 0.5; } },
      { say: 'Up! Half a turn, land backward on the other foot.', max: 2.2, until: (sim, ph) => sim.mode === 'skate' && ph.t > 0.3 && sim.landHold <= 0.2, input: (sim, inp) => { inp.crouch = 0.85; } },
    ],
  },

  /* ----------------------------------------------------------------- 12 --- */
  {
    id: 'axel',
    title: 'The Axel and beyond',
    level: 'Free Skate',
    tagline: 'One and a half turns forward, then jumps from a backward take-off.',
    start: { x: -24, z: -2, dir: E },
    keys: [['Space', 'Load and jump'], ['Shift', 'Tuck in the air'], ['A / D', 'Take-off edge'], ['Q', 'Turn backward'], ['W', 'Toe pick (held at take-off)']],
    brief: {
      technique: [
        'Axel: skate a firm left curve, hold Space until the load ring is nearly full, release, and tap Shift in the air to pull in. It is the only jump that takes off forward, so it has an extra half turn.',
        'Then turn backward with Q. Jumps from a backward edge are the Salchow and loop; hold W as you release and the free toe plants in the ice for a toe loop, flip or Lutz. Hold Shift longer for doubles.',
        'With the landing assist on (see Settings) the skater opens out at the right moment. Turn it off to time the check-out yourself.',
      ],
      physics: [
        'Height sets the time you have; angular momentum and body position set how fast you turn in it. Measurements of Axels show that doubles and triples are barely higher than singles. Skaters get the extra turns by spinning faster: about 2.9, 4.3 and 4.9 rev/s for single, double and triple.',
        'They do that with a tighter position (smaller I) and by leaving the ice with more angular momentum, even giving up some speed across the ice to get it.',
        'Toe jumps use the planted toe pick like a pole vault: some of the glide speed is redirected upward.',
      ],
      body: [
        'The air position: ankles crossed, arms folded tight to the chest, head neutral. It is the same idea as the scratch spin, held for half a second.',
        'To land you must stop the rotation: arms and free leg open out ("checking"), which raises I and slows the spin just as the blade touches.',
      ],
      footwork: [
        'Six jumps by take-off: Axel (forward outside edge), Salchow (back inside edge), toe loop (back outside edge + toe), loop (back outside edge), flip (back inside edge + toe), Lutz (back outside edge + toe, rotating against the curve of the edge).',
        'In this game: backward, leaning left or right picks the edge; holding W adds the toe pick. Every jump lands on the same back outside edge.',
      ],
    },
    goals: (g) => [
      g.event('Land an Axel: left curve, full load, tuck in the air', 'jump', (e) => e.target === 1.5 && (e.landing === 'clean' || e.landing === 'stiff'), {
        onDone: (e, c) => { c.m.axel = e; c.m.best = Math.max(c.m.best || 0, e.target); },
        onMiss: (e, c) => {
          if (e.target < 1.5 && e.landing !== 'fall') c.tip('More rotation: a deeper lean and a fuller load at take-off, then tuck at once.');
          if (e.target > 1.5 && e.landing !== 'fall') { c.m.best = Math.max(c.m.best || 0, e.target); c.tip(`That was a ${e.name}! For the single Axel, tuck for a shorter time.`); }
        },
      }),
      g.event('Turn backward (Q) and land a jump from a backward take-off', 'jump', (e) => e.target >= 1 && e.v0 > 0 && /Salchow|loop|Flip|Lutz|Walley/i.test(e.name) && (e.landing === 'clean' || e.landing === 'stiff'), {
        onDone: (e, c) => { c.m.back = e; c.m.best = Math.max(c.m.best || 0, e.target); },
        onMiss: (e, c) => { if (e.target < 1 && e.landing !== 'fall') c.tip('Lean onto an edge and load fully so there is rotation to work with.'); },
      }),
    ],
    stars: (c) => {
      const s = c.m.falls === 0 && (c.m.best || 0) >= 2 ? 3 : c.m.falls <= 2 ? 2 : 1;
      const a = c.m.axel;
      const b = c.m.back;
      return {
        stars: s,
        lines: [`Axel: ${(a.height * 100).toFixed(0)} cm, peak ${a.maxRps.toFixed(1)} rev/s`, `${b.name}: ${(b.height * 100).toFixed(0)} cm, from ${b.edge}`, '3 stars: land a double with no falls'],
      };
    },
    demo: () => [
      strokeTo('Speed for the Axel.', 5.2, 0.7),
      { say: 'Step onto the left forward outside edge.', max: 0.9, input: (sim, inp) => { inp.steer = 0.6; inp.crouch = 0.6; } },
      { say: 'Load deep...', max: 0.44, input: (sim, inp) => { inp.steer = 0.6; inp.jump = true; inp.crouch = 0.6; } },
      { say: 'Axel: one and a half turns, tight in the air, open to land.', max: 2.4, until: (sim, ph) => sim.mode === 'skate' && ph.t > 0.3 && sim.landHold <= 0.3, input: (sim, inp, ph) => { inp.tuck = ph.t < 0.06; inp.crouch = 0.85; } },
      { say: 'Landed backward. Push to keep the speed.', max: 2.6, input: (sim, inp) => { inp.steer = steerToHeading(sim, 0.4); inp.push = true; inp.crouch = 0.6; } },
      { say: 'Back outside edge, reach back with the free toe...', max: 0.9, input: (sim, inp) => { inp.steer = -0.5; inp.crouch = 0.6; } },
      { say: 'Back outside edge, reach back with the free toe...', max: 0.5, input: (sim, inp, ph) => { inp.steer = -0.5; inp.jump = true; inp.crouch = 0.6; inp.push = ph.t > 0.3; } },
      { say: 'Toe loop: the toe pick vaults you up.', max: 2.4, until: (sim, ph) => sim.mode === 'skate' && ph.t > 0.3 && sim.landHold <= 0.3, input: (sim, inp, ph) => { inp.push = ph.t < 0.05; inp.tuck = ph.t < 0.08; inp.crouch = 0.85; } },
    ],
  },

  /* ----------------------------------------------------------------- 13 --- */
  {
    id: 'figure-eight',
    title: 'Figure eight',
    level: 'School figures',
    tagline: 'Two perfect circles: the test that gave figure skating its name.',
    start: { x: 0, z: 0, dir: 0 },
    camera: 'top',
    keys: [['A / D', 'Lean'], ['W', 'Push'], ['V', 'Change camera'], ['T', 'Tracings on / off']],
    props: [
      { type: 'circle', x: 5, z: 0, r: 5, band: 1.2 },
      { type: 'circle', x: -5, z: 0, r: 5, band: 1.2 },
    ],
    brief: {
      technique: [
        'Skate the right-hand circle anticlockwise (leaning left), come back to the centre, and go straight into the left-hand circle clockwise (leaning right).',
        'Keep the speed low and even, and the lean constant. The top-down camera shows your tracing against the painted circles.',
      ],
      physics: [
        'A circle is constant radius, and radius is v² / (g tan(lean)). As friction slows you, the same lean gives a tighter circle, so you must ease the lean off gradually to stay on the line.',
        'At the centre you change from one lean to its mirror image in a single step: the hardest moment to keep the tracing clean.',
      ],
      body: [
        'Compulsory figures were skated on one foot, with a single push per circle, and judged on the tracing left in the ice. They trained exactly the control this lesson asks for: a still body over a steady edge.',
        'Shoulders and hips turn slowly through the circle, leading into the curve.',
      ],
      footwork: [
        'Left circle then right circle with a change of foot at the centre: LFO for one, RFO for the other.',
        'Try it on one foot (Z or C) once you can hold the line on two.',
      ],
    },
    goals: (g) => [
      g.lap('First circle: lean left, all the way round', { cx: 5, cz: 0, r: 5, ccw: true, turns: 0.97, band: 1.2, key: 'c1', minSpeed: 0.8 }),
      g.lap('Second circle: lean right, all the way round', { cx: -5, cz: 0, r: 5, ccw: false, turns: 0.97, band: 1.2, key: 'c2', minSpeed: 0.8 }),
    ],
    stars: (c) => {
      const err = (c.m.c1Err + c.m.c2Err) / 2;
      const s = err <= 0.3 ? 3 : err <= 0.6 ? 2 : 1;
      return { stars: s, lines: [`Average distance from the line: ${(err * 100).toFixed(0)} cm`, 'Under 30 cm for 3 stars'] };
    },
    demo: () => [
      { say: 'Push off onto the first circle.', max: 2, until: (sim) => sim.v > 3.2, input: (sim, inp) => { inp.steer = steerCircle(sim, 5, 0, 5, true); inp.push = true; inp.crouch = 0.6; } },
      { say: 'Constant lean, constant speed: the blade draws the circle.', max: 14, until: (sim, ph) => (ph.a = (ph.a || 0) + Math.abs(sim.yawRate) / 120) > 2 * Math.PI - 0.62, input: (sim, inp) => { inp.steer = steerCircle(sim, 5, 0, 5, true); inp.push = sim.v < 3.4; inp.crouch = 0.55; } },
      { say: 'At the centre, roll over to the other edge.', max: 14, until: (sim, ph) => (ph.a = (ph.a || 0) + Math.abs(sim.yawRate) / 120) > 2 * Math.PI + 0.3, input: (sim, inp) => { inp.steer = steerCircle(sim, -5, 0, 5, false); inp.push = sim.v < 3.4; inp.crouch = 0.55; } },
    ],
  },

  /* ----------------------------------------------------------------- 14 --- */
  {
    id: 'program',
    title: 'Free skate',
    level: 'Program',
    tagline: 'Seventy-five seconds. Put it all together.',
    start: { x: -20, z: 8.5, dir: E },
    program: true,
    timeLimit: 75,
    keys: [['Space', 'Jump'], ['Shift', 'Tuck'], ['R', 'Spin'], ['Q / E', 'Turns'], ['F', 'Hockey stop']],
    brief: {
      technique: [
        'You have 75 seconds on clean ice. Every element scores: jumps by their rotations and landing, spins by revolutions and positions, turns, a hockey stop, and flow across the ice.',
        'Variety pays. A second attempt at the same jump is worth half, a third nothing. A fall costs 1.5 points.',
      ],
      physics: [
        'Programs are an energy budget. Speed is height and distance for the jumps, but a spin wants a slow entry. Plan where you build speed and where you spend it.',
        'Use the whole rink: the long straights for jumps, the ends for crossovers, the middle for the spin.',
      ],
      body: [
        'Fatigue is real in a real program: by the last minute the legs bend less and jumps get lower. Here your skater does not tire, but the ice does get cut up.',
      ],
      footwork: [
        'Link elements with turns: a three-turn sets up a backward take-off; a spin exit leaves you gliding backward, ready for a toe loop.',
        'Points: 10 for one star, 18 for two, 28 for three.',
      ],
    },
    goals: (g) => [
      g.custom('Score as many points as you can', (c) => Math.min(0.999, c.sheet.total / 28)),
    ],
    stars: (c) => {
      const p = c.sheet.total;
      const s = p >= 28 ? 3 : p >= 18 ? 2 : p >= 10 ? 1 : 0;
      return { stars: s, lines: [`Total ${p.toFixed(1)} points from ${c.sheet.items.length} elements`, 'Stars at 10, 18 and 28 points'] };
    },
    demo: () => {
      const lap = (sim, inp, speed, crouch = 0.7) => { inp.steer = steerOval(sim); inp.push = sim.v < speed; inp.crouch = crouch; };
      const onStraight = (sim, top) => Math.abs(sim.x) < 6 && (top ? sim.z > 0 : sim.z < 0) && Math.abs(Math.abs(sim.z) - 8.5) < 1.2;
      const jumpPhases = (say, lean, load, tuck, toe = false) => [
        { say, max: 0.9, input: (sim, inp) => { inp.steer = lean; inp.crouch = 0.6; } },
        { say, max: load * 0.5 + 0.02, input: (sim, inp, ph) => { inp.steer = lean; inp.jump = true; inp.crouch = 0.6; inp.push = toe && ph.t > load * 0.5 - 0.15; } },
        { say, max: 2.6, until: (sim, ph) => sim.mode === 'skate' && ph.t > 0.3 && sim.landHold <= 0.3, input: (sim, inp, ph) => { inp.push = toe && ph.t < 0.05; inp.tuck = ph.t < tuck; inp.crouch = 0.85; } },
      ];
      return [
        { say: 'Opening strokes and crossovers round the end.', max: 14, until: (sim) => sim.v > 6.2 && onStraight(sim, false), input: (sim, inp) => lap(sim, inp, 7.2) },
        ...jumpPhases('Waltz jump.', 0.6, 0.6, 0),
        { say: 'Mohawk forward, build again.', max: 0.9, input: (sim, inp, ph) => { inp.mohawk = ph.t < 0.1; inp.crouch = 0.6; } },
        { say: 'Crossovers.', max: 16, until: (sim, ph) => ph.t > 3 && sim.v > 5.6 && onStraight(sim, true), input: (sim, inp) => lap(sim, inp, 6.6) },
        ...jumpPhases('Axel.', 0.6, 0.85, 0.06),
        { say: 'Backward crossovers round the end.', max: 12, until: (sim, ph) => ph.t > 1.5 && onStraight(sim, false), input: (sim, inp) => lap(sim, inp, 6) },
        ...jumpPhases('Toe loop.', 0.5, 1, 0.08, true),
        { say: 'Mohawk forward.', max: 0.9, input: (sim, inp, ph) => { inp.mohawk = ph.t < 0.1; inp.crouch = 0.6; } },
        { say: 'Round the end, slowing for the spin.', max: 14, until: (sim, ph) => ph.t > 4 && Math.abs(sim.x) < 5 && sim.v <= 3.8 && sim.v > 3, input: (sim, inp, ph) => { inp.steer = ph.t < 3.5 ? steerOval(sim) : steerToPoint(sim, 0, 0); inp.push = sim.v < 3.3; inp.plow = sim.v > 4.4; inp.crouch = 0.7; } },
        { say: 'Spin: upright...', max: 2.2, until: (sim) => sim.mode === 'spin' && sim.spin.time > 1.4, input: (sim, inp, ph) => { inp.spin = ph.t < 0.1; inp.crouch = 0.7; } },
        { say: '...sit...', max: 2.6, until: (sim) => sim.mode !== 'spin', input: (sim, inp) => { inp.crouch = 1; } },
        { say: '...and a fast scratch spin to finish.', max: 4.5, until: (sim) => sim.mode !== 'spin', input: (sim, inp) => { inp.tuck = true; } },
        { say: 'Step out.', max: 1.2, until: (sim) => sim.mode !== 'spin', input: (sim, inp, ph) => { inp.spin = ph.t > 0.3 && ph.t < 0.4; } },
        { say: 'The spin exits backward: backward crossovers build speed again.', max: 14, until: (sim, ph) => ph.t > 3 && sim.v > 5.2 && (onStraight(sim, false) || onStraight(sim, true)), input: (sim, inp) => lap(sim, inp, 6) },
        ...jumpPhases('Salchow, from a back inside edge with no toe pick.', 0.5, 0.9, 0.08),
        { say: 'Three-turn forward and one more lap.', max: 0.8, input: (sim, inp, ph) => { inp.steer = 0.4; inp.three = ph.t < 0.1; inp.crouch = 0.6; } },
        { say: 'Speed for the finish.', max: 12, until: (sim, ph) => ph.t > 3 && sim.v > 6.4 && Math.abs(sim.x) < 6, input: (sim, inp) => lap(sim, inp, 7.4) },
        { say: 'Hockey stop!', max: 4, until: (sim) => sim.v === 0, input: (sim, inp) => { inp.hockey = true; inp.crouch = 0.95; } },
        { say: 'And bow.', max: 60, input: (sim, inp) => { inp.crouch = 0.3; } },
      ];
    },
  },
];

export const LESSON_BY_ID = Object.fromEntries(LESSONS.map((l) => [l.id, l]));

