# Research notes

What skating research says, and how each finding is used in the game. Numbers in the game
are tuned to land inside the measured ranges below; where the model simplifies, that is
said plainly at the end.

## Which skating, and why

The game teaches **ice skating in the figure-skating sense of "skating skills"**: balance,
edges, turns, stops, spins and jumps. The first lessons (stance, stroking, stops, edges,
crossovers) are the same fundamentals hockey players and speed skaters learn, so they
transfer. Figure skating was chosen for the later lessons because it has the widest range
of technique and the best-measured physics: lean in curves, angular momentum in spins and
jumps, and landing loads.

The lesson order follows the Learn to Skate USA basic-skills curriculum (Basic 1 to 6,
then Free Skate), which most North American rinks teach from.

- Learn to Skate USA, Basic Skills curriculum: https://www.learntoskateusa.com/media/1087/curriculum_basicskills.pdf
- Skate Louisville, basic techniques handout: https://www.skatelouisville.org/assets/docs/programs/basic-techniques.pdf

## Why ice is slippery, and how slippery

- A blade glides on a film of melt water a fraction of a micrometre thick. The heat comes
  mostly from friction, not from pressure: pressure melting alone cannot explain skating
  on cold ice (van Leeuwen 2017, https://arxiv.org/pdf/1706.08278).
- Measured friction coefficients are tiny: 0.0046 ± 0.0004 on straights and 0.0059 ± 0.0004
  in curves for speed skates, with a minimum for ice at about −6 to −9 °C (de Koning et
  al. 1992); about 0.0071 for hockey blades at −5 °C (Federolf et al. 2008); 0.003 to
  0.010 across older experiments.
  Sources: https://www.cambridge.org/core/product/7B4FB50E1691357101D17ED0D1228AB1/core-reader ,
  https://hypertextbook.com/facts/2004/GennaAbleman.shtml
- Ice gets harder as it gets colder: hardness ≈ (14.7 − 0.6 T) MPa with T in °C (van
  Leeuwen 2017). Figure-skating ice is kept warmer and softer (about −5.5 to −3.5 °C) than
  hockey ice so that edges bite and landings are kinder.
  Sources: https://en.wikipedia.org/wiki/Figure_skating_rink ,
  https://annex.exploratorium.edu/hockey/ice1.html

**In the game:** the friction coefficient is a shallow U-shaped curve with its minimum
near −7 °C (0.006 for a standard hollow), rising on colder ice and on warm wet ice. The
steepest lean the edge will hold depends on the hardness of the ice, the hollow of the
blade and the roughness of the surface. The ice lab lets you move the temperature and feel
both change. The "Glide" lesson has you coast and watch the two slowing forces.

## Air drag

Air resistance is F = k·v². For a speed skater in a racing crouch, k ≈ 0.0205 · height ·
∛mass (van Ingen Schenau 1982, https://read.qxmd.com/read/7118959/the-influence-of-air-friction-in-speed-skating).
Above walking pace the air slows a skater more than the ice does.

**In the game:** the same formula, with a larger area when standing upright. Bending the
knees lowers drag, and a head wind on the lake adds to it.

## Leaning into a curve

A skater on a curve of radius r at speed v must lean in by an angle φ from upright where
tan φ = v² / (r·g). The ice pushes back along the leaning body, and the horizontal part of
that push is the centripetal force. Short-track racers hold about 11 m/s on an 8 m radius,
which is a lean of roughly 57°.

- https://plus.maths.org/leaning-2012
- https://real-world-physics-problems.com/physics-of-ice-skating.html
- https://scienceblogs.com/dotphysics/2010/02/17/apolo-ohno-physics

**In the game:** steering *is* leaning. The turn rate comes from the lean,
ω = g·tan φ / v, so the same lean gives a wide curve at speed and a tight one when slow.
If the lean asks for more grip than the ice has, the edge skids.

## Blades and edges

- A figure blade is about 4 mm wide and ground with a hollow, so it has two edges, inside
  and outside. Each foot can glide on either edge, forward or backward: eight edges in all.
- The blade is curved along its length (the rocker), so only a short part touches the ice.
  That is what lets a skater turn and spin on one spot.
- A deeper hollow bites more and glides less; a shallow one is faster and looser.

Sources: https://adultsskatetoo.com/blogs/guides/understanding-rockers-the-curve-that-changes-everything ,
https://ca.sparxhockey.com/blogs/feed/understanding-radius-of-hollow

**In the game:** tracings are coloured by edge (blue outside, orange inside), the panel
names the edge you are on ("left forward outside"), and the hollow is a setting in the lab.

## Stroking, crossovers and stops

- You cannot push straight back on ice: the blade would just slide. Skaters push sideways
  off an inside edge, with the knee bent, and finish with a full leg extension. A deeper
  knee bend makes a longer, stronger push.
  Laura Stamm, power skating: https://us.humankinetics.com/blogs/excerpt/proper-balance-aids-stability-and-speed-on-skates
- Hockey skating studies find the same: faster skaters use more knee flexion and a wider
  stride (Buckeridge et al. 2015, https://pmc.ncbi.nlm.nih.gov/articles/PMC4431820/).
- In a crossover the outside foot crosses over and the inside foot pushes under the body
  on its outside edge, so the skater gains speed in the curve
  (https://en.wikipedia.org/wiki/Crossover_(figure_skating)).
- A snowplow stop turns the toes in and scrapes the inside edges; a hockey stop turns both
  skates across the direction of travel and scrapes hard, with the knees bent and the
  weight over the balls of the feet (https://howtohockey.com/how-to-hockey-stop/).

**In the game:** each stroke is scored by how fully you finish it and how bent the knee
was. Crossovers only happen while you lean and push. Stops scrape snow, and the hockey
stop needs speed, a knee bend and commitment, or you slip.

## Turns

A three-turn changes direction on one foot and changes edge (outside to inside). A mohawk
changes foot and keeps the edge. Both take the skater from forward to backward
(https://en.wikipedia.org/wiki/List_of_figure_skating_turns).

## Spins

With no torque from the ice, angular momentum L = I·ω stays the same. Pulling the arms and
free leg in makes the moment of inertia I smaller, so the spin rate ω goes up. A textbook
example goes from I = 2.34 to 0.363 kg·m² and from 0.8 to 5.16 turns a second
(OpenStax College Physics, https://openbooks.lib.msu.edu/collegephysics1/chapter/angular-momentum-and-its-conservation-2).
The fastest recorded spin is 342 turns a minute. A spin of fewer than three turns does not
count as a spin in the rules (https://en.wikipedia.org/wiki/Figure_skating_spins).

**In the game:** entering a spin turns your speed along a curve into angular momentum.
After that only your shape changes the speed: upright, sit, camel, and the tuck.

## Jumps

- A jump is a projectile: height h = v²/(2g) and air time t = 2v/g from the vertical
  take-off speed v. Skaters leave the ice at about 2.8 to 3.6 m/s upward, which gives 0.4
  to 0.65 m of height and 0.55 to 0.75 s in the air (King et al., Axels,
  https://ojs.ub.uni-konstanz.de/cpa/article/view/1695/1597 ; triple Lutz,
  https://ojs.ub.uni-konstanz.de/cpa/article/view/3777/3497).
- More turns do not come from more height. They come from turning faster: about 2.9, 4.3
  and 4.9 turns a second for single, double and triple Axels, by pulling in tighter
  (moment of inertia from about 3.2 down to 2.0 kg·m² in a triple Lutz).
- Angular momentum is set at take-off and cannot change in the air.
- Landings load the leg with about five to six times body weight; a bending knee spreads
  the stop over a longer time.
  Sources: https://acsm.org/the-science-of-figure-skating-jumps/ ,
  https://www.scientificamerican.com/article/how-olympic-figure-skaters-break-records-with-physics/
- The six jumps differ only in the take-off: the edge, and whether the toe pick helps. The
  Axel is the only one that takes off forward, from a forward outside edge, so it has an
  extra half turn. (One popular explainer says the Axel leaves from an inside edge; the
  rulebooks and the biomechanics papers say forward outside, and the game follows them.)
  https://olympics.com/en/news/the-jumps-spins-and-turns-of-figure-skating

**In the game:** hold Space to sink into the knee, release to spring. The take-off edge
and the toe pick decide which jump it is. Turns in the air come from the angular momentum
you carried in and how tightly you tuck; open up before landing and bend the knee.

## Balance and the body

- The body is treated as linked segments with standard mass shares (Dempster; table at
  https://wiki.has-motion.com/Segment_Mass). The centre of mass is the weighted mean of
  the segments; the moment of inertia about the vertical is the sum of each segment's
  mass times its distance from the spin axis squared.
- A skater is in balance when the line of the total force (gravity plus the sideways
  force of turning or stopping) passes through the blades on the ice.

**In the game:** the body panel shows the knee angle, the lean, the balance point over the
blades and the pressure under each foot; the muscle view lights quadriceps, glutes,
abductors, adductors, hamstrings, calves and the core by how hard each works in the
current movement.

## The rink

An international rink is 60 m by 30 m with rounded corners (the arena in the game is this
size, with standard markings). Natural ice is colder, rougher and windy; the lake and the
pond in the game use that.

## What the model simplifies

- The skater is one point that leans, plus a posed skeleton for the picture and the body
  numbers. The legs do not drive the motion joint by joint.
- Muscle activity is estimated from the movement being made, not from a muscle model.
- Friction, grip and drag follow the measured ranges but the exact curves are tuned for
  play. Jump height and turns are in the range of single and double jumps from the papers;
  the game does not try to reproduce quad jumps.
- Landing assist (on by default) opens the arms at the right moment. Turn it off in
  Settings to time it yourself.
