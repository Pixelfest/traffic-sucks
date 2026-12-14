/**
 * Roundabout layouts and their lane rules, as docs/roundabouts/README.md defines them. Pure, so the
 * network, the popup and the catalogue's drawings share one definition of every code and rule.
 *
 * Right-hand traffic: Vehicles circulate anticlockwise. Arms are listed anticlockwise. Lane 0 is the
 * inner one everywhere: the inner ring lane by the island, the left entry lane by the centre line,
 * and the exit lane by the splitter island.
 */

/** S single lane, D two lanes, P spiral, T turbo. */
export const RING_TYPES = ['S', 'D', 'P', 'T'] as const;
export type RingType = (typeof RING_TYPES)[number];
/** C0 none, C1 cycle track with priority, C2 cycle track giving way, C3 tunnel. */
export const CYCLE_FACILITIES = ['C0', 'C1', 'C2', 'C3'] as const;
export type CycleFacility = (typeof CYCLE_FACILITIES)[number];
export const COMPASS = ['N', 'E', 'S', 'W'] as const;
export type Compass = (typeof COMPASS)[number];

export interface RingArm {
  /** Entry lanes, 0 when traffic cannot enter here. */
  lanesIn: number;
  /** Exit lanes, 0 when traffic cannot leave here. */
  lanesOut: number;
}

export interface RoundaboutLayout {
  ring: RingType;
  cycle: CycleFacility;
  /** By compass point; a missing key means no arm there. */
  arms: Partial<Record<Compass, RingArm>>;
}

/** Ring lane count and sizes, metres. */
export function ringGeometry(ring: RingType): {
  lanes: number;
  island: number;
  laneWidth: number;
  outer: number;
} {
  const lanes = ring === 'S' ? 1 : 2;
  const island = ring === 'S' ? 11 : 15;
  const laneWidth = ring === 'S' ? 5 : 4.25;
  return { lanes, island, laneWidth, outer: island + lanes * laneWidth };
}
/** Metres beyond the ring's outer edge where the arms stop: drivers wait right at the shark teeth. */
export const ARM_GAP = 1;
/** The cycle track: its centre beyond the ring's outer edge (one car clear of the teeth), and width. */
export const CYCLE_TRACK = { offset: 8.5, width: 2.5 };

// ---------------------------------------------------------------- codes

/** `R4-T-22.21.22.21-C2`: arms, ring, entry and exit lanes per arm in the order N.E.S.W, cycles. */
export function formatCode(layout: RoundaboutLayout): string {
  const slots = COMPASS.map((c) => {
    const arm = layout.arms[c];
    return arm ? `${arm.lanesIn}${arm.lanesOut}` : '00';
  });
  const count = COMPASS.filter((c) => layout.arms[c]).length;
  return `R${count}-${layout.ring}-${slots.join('.')}-${layout.cycle}`;
}

export function parseCode(code: string): RoundaboutLayout {
  const match = /^R(\d)-([SDPT])-([0-2]{2})\.([0-2]{2})\.([0-2]{2})\.([0-2]{2})-(C[0-3])$/.exec(code);
  if (!match) throw new Error(`Not a roundabout code: ${code}`);
  const arms: RoundaboutLayout['arms'] = {};
  COMPASS.forEach((c, i) => {
    const slot = match[3 + i];
    if (slot !== '00') arms[c] = { lanesIn: Number(slot[0]), lanesOut: Number(slot[1]) };
  });
  const layout: RoundaboutLayout = { ring: match[2] as RingType, cycle: match[7] as CycleFacility, arms };
  if (Object.keys(arms).length !== Number(match[1]))
    throw new Error(`${code}: R${match[1]} does not match ${Object.keys(arms).length} arms (V1)`);
  return layout;
}

export interface Problem {
  /** The catalogue's validity rule, such as `V3`. */
  rule: string;
  /** The arm it is about, if any. */
  arm?: Compass;
  /** Only a warning: the layout still works. */
  warning?: boolean;
}

/** The catalogue's validity rules V1–V8 for a layout. */
export function validate(layout: RoundaboutLayout): Problem[] {
  const problems: Problem[] = [];
  const arms = COMPASS.filter((c) => layout.arms[c]);
  if (arms.length < 3 || arms.length > 4) problems.push({ rule: 'V1' });
  // A one-way street gives an arm with only an entry or only an exit: 0 lanes the other way.
  const lanes = (n: number) => n >= 0 && n <= 2;
  for (const c of arms) {
    const { lanesIn, lanesOut } = layout.arms[c]!;
    if (!lanes(lanesIn) || !lanes(lanesOut) || lanesIn + lanesOut === 0)
      problems.push({ rule: 'V2', arm: c });
    else if (layout.ring === 'S' && (lanesIn > 1 || lanesOut > 1)) problems.push({ rule: 'V3', arm: c });
    if (layout.ring === 'T' && lanesIn !== 2 && lanesIn !== 0) problems.push({ rule: 'V4', arm: c });
  }
  if (layout.ring === 'T' && !arms.some((c) => layout.arms[c]!.lanesOut === 2)) problems.push({ rule: 'V5' });
  if (layout.cycle === 'C1' && layout.ring !== 'S') problems.push({ rule: 'V6' });
  // V8: from every entry, every other arm with an exit can be reached (a U-turn may be impossible).
  const ordered = armsAnticlockwise(layout);
  if (ordered.length >= 2 && !problems.some((p) => p.rule === 'V2')) {
    const exits = reachableExits(
      layout.ring,
      ordered.map((a) => a.arm),
    );
    ordered.forEach(({ compass, arm }, i) => {
      if (arm.lanesIn === 0) return;
      for (let k = 1; k < ordered.length; k++)
        if (ordered[(i + k) % ordered.length].arm.lanesOut > 0 && !exits[i].includes(k)) {
          problems.push({ rule: 'V8', arm: compass });
          return;
        }
    });
  }
  if (layout.ring !== 'S' && layout.cycle === 'C0') problems.push({ rule: 'V7', warning: true });
  return problems;
}

/** A layout's arms anticlockwise from east: E, N, W, S, as far as present. */
export function armsAnticlockwise(layout: RoundaboutLayout): { compass: Compass; arm: RingArm }[] {
  return (['E', 'N', 'W', 'S'] as const)
    .filter((c) => layout.arms[c])
    .map((compass) => ({ compass, arm: layout.arms[compass]! }));
}

/** The compass point nearest to a direction on the map (north is -z). */
export function compassOf(dirX: number, dirZ: number): Compass {
  const bearing = (Math.atan2(dirX, -dirZ) * 180) / Math.PI;
  return COMPASS[((Math.round(bearing / 90) % 4) + 4) % 4];
}

// ---------------------------------------------------------------- lane plans

/**
 * How one Movement drives round: the entry lane it uses, the ring lane on each piece of ring it
 * drives along (one piece from each arm to the next), and the exit lane it leaves by.
 */
export interface RingPlan {
  entryLane: number;
  lanes: number[];
  exitLane: number;
}

/**
 * Every way the catalogue's rules allow to drive from arm `from` to the arm `k` arms further
 * anticlockwise (k = arms.length is the U-turn, XU). Empty when the Movement is not possible.
 *
 * - S-1: one ring lane for everything.
 * - D-1: two-lane entry, right lane for X1 (and X2 with four or more arms), left lane for X2 onwards.
 * - D-2: a one-lane entry joins the outer lane and moves in at the first arm it passes for X3 and XU
 *   (X2 and XU with three arms).
 * - D-4, P-2: before a one-lane exit the inner lane moves out at the arm before, right after the
 *   last exit before its own; nobody leaves a one-lane exit from inside.
 * - D-5: at a two-lane exit the inner lane leaves into the exit's inner lane, across the outer one.
 * - P-3/T-3: at a two-lane exit (a joint) the outer lane must leave; the inner lane carries on as the
 *   outer lane. On P it may keep to the new inner lane instead, or move in again at an arm, to pass
 *   the next joint (P-5); T never changes lane (T-1).
 * - T-2: right entry lane to the outer ring lane, left entry lane to the inner one.
 */
export function ringPlans(ring: RingType, arms: RingArm[], from: number, k: number): RingPlan[] {
  const n = arms.length;
  const entry = arms[from];
  const exitArm = arms[(from + k) % n];
  if (entry.lanesIn === 0 || exitArm.lanesOut === 0 || k < 1 || k > n) return [];
  const kerb = exitArm.lanesOut - 1;
  const armAfter = (p: number) => arms[(from + p) % n];
  /** At the end of piece p (1-based), passing (not leaving at) a joint. */
  const passesJoint = (p: number) => p < k && (ring === 'P' || ring === 'T') && armAfter(p).lanesOut === 2;
  const plans: RingPlan[] = [];

  if (ring === 'S') {
    for (let e = 0; e < entry.lanesIn; e++)
      plans.push({ entryLane: e, lanes: Array(k).fill(0), exitLane: kerb });
    return plans;
  }

  // Entry lanes and the ring lane each joins.
  const starts: { entryLane: number; lane: number }[] = [];
  if (ring === 'T') {
    if (entry.lanesIn >= 2) starts.push({ entryLane: 0, lane: 0 }, { entryLane: entry.lanesIn - 1, lane: 1 });
    else starts.push({ entryLane: 0, lane: 1 });
  } else if (entry.lanesIn >= 2) {
    if (k === 1 || (n >= 4 && k === 2)) starts.push({ entryLane: entry.lanesIn - 1, lane: 1 });
    if (k >= 2) starts.push({ entryLane: 0, lane: 0 });
  } else {
    starts.push({ entryLane: 0, lane: 1 });
  }
  const movesIn = entry.lanesIn === 1 && k >= (n >= 4 ? 3 : 2); // D-2

  for (const start of starts) {
    const lanes: number[] = [start.lane];
    let feasible = true;
    for (let p = 1; p < k && feasible; p++) {
      let lane = lanes[p - 1];
      if (passesJoint(p)) {
        if (lane === 1) feasible = false; // the outer lane had to leave here
        lane = 1;
        // P-3: on a painted spiral the inner lane may keep to the new inner lane, to pass the next joint too.
        if (ring === 'P' && passesJoint(p + 1)) lane = 0;
      } else if (ring === 'D' || ring === 'P') {
        if (movesIn && p === 1) lane = 0;
        if (ring === 'P' && passesJoint(p + 1)) lane = 0; // P-5: move in to carry on past the next joint
      }
      if (p + 1 === k && exitArm.lanesOut === 1) lane = 1; // D-4, P-2: out at the arm before
      lanes.push(lane);
    }
    // P and T cannot change lane on the first piece: it must already suit the first arm.
    if (ring !== 'D' && feasible) {
      if (passesJoint(1) && lanes[0] === 1) feasible = false;
      if (k === 1 && lanes[0] === 0 && exitArm.lanesOut === 1) feasible = false;
    }
    if (!feasible) continue;
    const last = lanes[k - 1];
    let exitLane = kerb;
    if (last === 0) {
      if (exitArm.lanesOut === 2) exitLane = 0;
      else continue; // D-4, P-2, T-4: only the outer lane leaves at a one-lane exit
    }
    plans.push({ entryLane: start.entryLane, lanes, exitLane });
  }
  return plans;
}

/** For each arm, the exits (1 = X1 … arms.length = XU) some lane can reach. */
export function reachableExits(ring: RingType, arms: RingArm[]): number[][] {
  return arms.map((_, from) => {
    const exits: number[] = [];
    for (let k = 1; k <= arms.length; k++) if (ringPlans(ring, arms, from, k).length > 0) exits.push(k);
    return exits;
  });
}
