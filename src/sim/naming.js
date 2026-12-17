/**
 * Names for jumps and turns, following figure skating conventions.
 *
 * For a skater who rotates counter-clockwise the landing foot is the right foot.
 * Jumps are told apart by the take-off: direction of travel, edge, foot and whether
 * the free toe pick helps. The Axel is the only jump that takes off forward, which is
 * why it has an extra half revolution.
 */

const COUNT = ['', 'Single', 'Double', 'Triple', 'Quadruple'];
const PROPER = new Set(['Salchow', 'Lutz', 'Walley']);

export function jumpName({ fwd, target, toe, counter, foot, rot }) {
  if (target === 0) return fwd ? 'Bunny hop' : 'Backward hop';
  if (fwd) {
    if (target === 0.5) return 'Waltz jump';
    const n = Math.round(target - 0.5);
    return n === 1 ? 'Axel' : `${COUNT[n] || n + 'x'} Axel`;
  }
  const landFoot = rot > 0 ? 'R' : 'L';
  let base;
  if (counter) base = toe ? 'Lutz' : 'Walley';
  else if (toe) base = foot && foot !== landFoot ? 'Flip' : 'Toe loop';
  else base = foot === landFoot ? 'Loop' : 'Salchow';
  // Salchow, Lutz and Walley are people's names and keep their capital.
  const word = PROPER.has(base) ? base : base.toLowerCase();
  if (target === 0.5) return `Half ${word}`;
  return `${COUNT[target] || target + 'x'} ${word}`;
}

/** ISU-style abbreviation, for example 2A, 3Lz, 1S. */
export function jumpCode({ fwd, target, toe, counter, foot, rot }) {
  if (target < 1 && !(fwd && target === 0.5)) return target === 0 ? 'Hop' : '½';
  if (fwd) return target === 0.5 ? 'W' : `${Math.round(target - 0.5)}A`;
  const landFoot = rot > 0 ? 'R' : 'L';
  let c;
  if (counter) c = toe ? 'Lz' : 'Wly';
  else if (toe) c = foot && foot !== landFoot ? 'F' : 'T';
  else c = foot === landFoot ? 'Lo' : 'S';
  return `${target}${c}`;
}

export function turnName(kind, foot, onCurve, edgeIn) {
  if (kind === 'mohawk') return onCurve ? 'Mohawk' : 'Step turn';
  if (!foot || foot === 'both') return 'Two-foot turn';
  if (!onCurve) return 'One-foot turn';
  return `${edgeIn} three-turn`;
}

/** Plain-language reading of an edge code such as "RFI". */
export function describeEdge(code) {
  const m = /^([LR])([FB])([OI])?$/.exec(code);
  if (!m) return code;
  const foot = m[1] === 'L' ? 'Left' : 'Right';
  const dir = m[2] === 'F' ? 'forward' : 'backward';
  const edge = m[3] === 'O' ? 'outside edge' : m[3] === 'I' ? 'inside edge' : 'flat';
  return `${foot} ${dir} ${edge}`;
}
