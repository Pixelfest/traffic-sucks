/**
 * Draws the top-down diagrams for docs/roundabouts/README.md from layout codes, so a drawing can
 * be fixed by changing a rule here and regenerating instead of editing SVG by hand.
 *
 *   npm run docs:roundabouts
 *
 * Right-hand traffic: Vehicles circulate anticlockwise. Angles are in degrees, anticlockwise from
 * east as seen on screen; arms sit at E 0, N 90, W 180, S 270.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Dir = 'N' | 'E' | 'S' | 'W';
type Ring = 'S' | 'D' | 'P' | 'T';
type Cycle = 'C0' | 'C1' | 'C2' | 'C3';
interface Arm {
  dir: Dir;
  angle: number;
  lanesIn: number;
  lanesOut: number;
}
interface Layout {
  code: string;
  arms: Arm[]; // anticlockwise from east
  ring: Ring;
  cycle: Cycle;
}
interface Diagram {
  file: string;
  code: string;
  pathsFrom?: Dir[];
  caption?: string;
}

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../docs/roundabouts/img');
const SIZE = 360;
const C = SIZE / 2;
const LANE = 14; // 3.5 m at 4 px per metre
const SPLIT = 8; // splitter island between entry and exit
const CYCLE_WIDTH = 8;
const SETBACK = 22; // about one car length between the ring and the cycle crossing
const ORDER: Dir[] = ['N', 'E', 'S', 'W'];
const ANGLE: Record<Dir, number> = { E: 0, N: 90, W: 180, S: 270 };

const COLOR = {
  grass: '#e4e9d8',
  asphalt: '#575a5f',
  island: '#9cc47c',
  kerb: '#f2f2ec',
  mark: '#ffffff',
  cycle: '#b4553e',
  tunnel: '#2b2b2b',
  divider: '#d4d4cc',
  conflict: '#e0242f',
  text: '#222222',
};
const MOVE_COLOR = ['#2e9e44', '#2f6fd6', '#e08a1e', '#8e44ad']; // X1, X2, X3, XU (by index)

// ---------------------------------------------------------------- parsing

export function parseCode(code: string): Layout {
  const match = /^R([34])-([SDPT])-([0-2]{2}\.[0-2]{2}\.[0-2]{2}\.[0-2]{2})-(C[0-3])$/.exec(code);
  if (!match) throw new Error(`Not a roundabout code: ${code}`);
  const slots = match[3].split('.');
  const arms: Arm[] = [];
  ORDER.forEach((dir, i) => {
    const slot = slots[i];
    if (slot === '00') return;
    arms.push({ dir, angle: ANGLE[dir], lanesIn: Number(slot[0]), lanesOut: Number(slot[1]) });
  });
  arms.sort((a, b) => a.angle - b.angle);
  const layout: Layout = { code, arms, ring: match[2] as Ring, cycle: match[4] as Cycle };
  const problems = validate(layout, Number(match[1]));
  if (problems.length) throw new Error(`${code}: ${problems.join('; ')}`);
  return layout;
}

/**
 * The validity rules V1–V7 of the catalogue, kept here so a drawing can be made of any code. The
 * game checks codes with `validate()` in src/sim/roundabout.ts, which also has V8.
 */
export function validate(layout: Layout, armCount: number): string[] {
  const p: string[] = [];
  const { arms, ring, cycle } = layout;
  if (arms.length !== armCount) p.push(`V1: R${armCount} needs ${armCount} arms, has ${arms.length}`);
  for (const a of arms) {
    if (a.lanesIn < 1 || a.lanesIn > 2 || a.lanesOut < 1 || a.lanesOut > 2) p.push(`V2: arm ${a.dir}`);
    if (ring === 'S' && (a.lanesIn > 1 || a.lanesOut > 1)) p.push(`V3: arm ${a.dir} has two lanes on S`);
    if (ring === 'T' && a.lanesIn !== 2) p.push(`V4: arm ${a.dir} needs a two-lane entry on T`);
  }
  if (ring === 'T' && !arms.some((a) => a.lanesOut === 2)) p.push('V5: T needs a two-lane exit');
  if (cycle === 'C1' && ring !== 'S') p.push('V6: C1 only on S');
  if (ring !== 'S' && cycle === 'C0') p.push('V7: multilane ring without cycle facility');
  return p.filter((x) => !x.startsWith('V7')); // V7 is a warning: still drawn
}

// ---------------------------------------------------------------- geometry

type Pt = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const polar = (r: number, deg: number): Pt => [C + r * Math.cos(rad(deg)), C - r * Math.sin(rad(deg))];
const outward = (deg: number): Pt => [Math.cos(rad(deg)), -Math.sin(rad(deg))];
/** u: sideways, positive to the right of a driver approaching the centre; v: distance from the centre. */
const armPt = (deg: number, u: number, v: number): Pt => {
  const [ox, oy] = outward(deg);
  return [C + v * ox + u * oy, C + v * oy - u * ox];
};
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const f1 = (n: number) => n.toFixed(1);
const pts = (list: Pt[]) => list.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ');

const entryU = (lane: number) => SPLIT / 2 + (lane + 0.5) * LANE; // lane 0 by the splitter
const exitU = (lane: number) => -(SPLIT / 2 + (lane + 0.5) * LANE);

function island(ring: Ring) {
  return ring === 'S' ? 38 : ring === 'T' ? 28 : 34;
}
function ringLanes(ring: Ring) {
  return ring === 'S' ? 1 : 2;
}
/** Angles where the outer ring lane ends in a two-lane exit and the inner lane carries on as the outer one. */
function joints(layout: Layout): number[] {
  if (layout.ring !== 'P' && layout.ring !== 'T') return [];
  return layout.arms.filter((a) => a.lanesOut === 2).map((a) => a.angle);
}
/** Turbo: how far (0..1 lane) the lanes have spiralled outward since the last joint. */
function spiral(layout: Layout, deg: number): number {
  if (layout.ring !== 'T') return 0;
  const js = joints(layout);
  const norm = (x: number) => ((x % 360) + 360) % 360;
  let since = 360;
  let span = 360;
  for (let i = 0; i < js.length; i++) {
    const d = norm(deg - js[i]);
    if (d < since) {
      since = d;
      const next = js.length > 1 ? norm(js[(i + 1) % js.length] - js[i]) : 360;
      span = next === 0 ? 360 : next;
    }
  }
  return since / span;
}
function outerMax(layout: Layout) {
  return island(layout.ring) + LANE * (ringLanes(layout.ring) + (layout.ring === 'T' ? 1 : 0));
}
function laneRadius(layout: Layout, lane: number, deg: number) {
  return island(layout.ring) + (lane + 0.5 + spiral(layout, deg)) * LANE;
}
const deltaFor = (u: number, r: number) => (Math.asin(Math.min(Math.abs(u) / r, 0.9)) * 180) / Math.PI + 18;

function intersect(p: Pt, d: Pt, q: Pt, e: Pt): Pt | null {
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
  return [p[0] + t * d[0], p[1] + t * d[1]];
}
function bezier(a: Pt, b: Pt, c: Pt, n = 14): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const k = 1 - t;
    out.push([
      k * k * a[0] + 2 * k * t * b[0] + t * t * c[0],
      k * k * a[1] + 2 * k * t * b[1] + t * t * c[1],
    ]);
  }
  return out;
}
const tangent = (deg: number): Pt => [-Math.sin(rad(deg)), -Math.cos(rad(deg))];

// ---------------------------------------------------------------- movements

interface Change {
  from: number;
  to: number;
  lane: number;
}
interface Movement {
  from: Arm;
  entryLane: number;
  to: Arm;
  exitIndex: number; // 1 = first exit; arms.length = back to the same arm (U)
  ringLane: number; // lane on joining the ring
  changes: Change[];
  exitLane: number;
  conflict: boolean;
}

/** Every movement the rules of the catalogue allow from one arm, with the lanes it uses. */
function movementsFrom(layout: Layout, from: Arm): Movement[] {
  const { arms, ring } = layout;
  const n = arms.length;
  const start = arms.indexOf(from);
  const out: Movement[] = [];
  const js = joints(layout);
  for (let entryLane = 0; entryLane < from.lanesIn; entryLane++) {
    // lane 0 is the left entry lane; with one entry lane it is the only one
    const twoIn = from.lanesIn === 2;
    const ringLane = ring === 'S' ? 0 : twoIn && entryLane === 0 ? 0 : 1;
    const uIn = entryU(entryLane);
    const thIn = from.angle + deltaFor(uIn, laneRadius(layout, ringLane, from.angle));
    for (let k = 1; k <= n; k++) {
      const to = arms[(start + k) % n];
      if (twoIn && ring !== 'T') {
        // lane use signs on D and P: right lane X1 (and X2 with four arms), left lane the rest
        const rightLane = entryLane === 1;
        const forRight = k === 1 || (n === 4 && k === 2);
        const forLeft = k >= 2;
        if (rightLane ? !forRight : !forLeft) continue;
      }
      let target = to.angle + (to.angle <= from.angle ? 360 : 0);
      if (k === n) target = from.angle + 360;
      const uOut = exitU(0);
      const thOutBase = target - deltaFor(uOut, laneRadius(layout, 1, to.angle));
      const changes: Change[] = [];
      let lane = ringLane;
      // a single entry lane joins the outer lane; on D and P it moves inwards for X3 and XU (D-2)
      if (ring !== 'S' && !twoIn && k >= (n === 4 ? 3 : 2)) {
        changes.push({ from: thIn + 8, to: thIn + 45, lane: 0 });
        lane = 0;
      }
      // pass the joints (P, T) before this exit: the inner lane becomes the outer lane
      let blocked = false;
      for (const j of js) {
        for (const jj of [j, j + 360, j + 720]) {
          if (jj > thIn && jj < thOutBase) {
            if (lane === 1) blocked = true; // the outer lane had to leave at that two-lane exit
            if (ring === 'P') changes.push({ from: jj + 4, to: jj + 50, lane: 1 });
            lane = 1;
          }
        }
      }
      if (blocked) continue;
      let exitLane = to.lanesOut - 1;
      let conflict = false;
      if (lane === 0) {
        if (to.lanesOut === 2) exitLane = 0;
        else if (ring === 'P' || ring === 'D') {
          changes.push({ from: thOutBase - 55, to: thOutBase - 15, lane: 1 });
          lane = 1;
        } else if (ring === 'T') continue;
        else exitLane = 0;
      }
      if (ring === 'D' && lane === 0) conflict = true; // D-5: crosses the outer lane, which may carry on
      out.push({ from, entryLane, to, exitIndex: k, ringLane, changes, exitLane, conflict });
    }
  }
  return out;
}

function movementPath(layout: Layout, m: Movement): Pt[] {
  const vEdge = outerMax(layout) + 12;
  const turbo = layout.ring === 'T';
  const js = joints(layout);
  const uIn = entryU(m.entryLane);
  const uOut = exitU(m.exitLane);
  const k = m.exitIndex;
  let target = m.to.angle + (m.to.angle <= m.from.angle ? 360 : 0);
  if (k === layout.arms.length) target = m.from.angle + 360;

  // lane as a continuous value along the ring, so changes and turbo joints draw smoothly
  const laneAt = (deg: number) => {
    let lane = m.ringLane;
    for (const c of m.changes) lane += (c.lane - lane) * smooth((deg - c.from) / (c.to - c.from));
    if (turbo)
      for (const j of js) for (const jj of [j, j + 360, j + 720]) if (deg > jj && thIn < jj) lane += 1;
    return lane;
  };
  const radiusAt = (deg: number) => laneRadius(layout, laneAt(deg), deg);
  const thIn = m.from.angle + deltaFor(uIn, laneRadius(layout, m.ringLane, m.from.angle));
  const exitRingLane = m.exitLane === 0 && m.to.lanesOut === 2 ? 0 : 1;
  const thOut = target - deltaFor(uOut, laneRadius(layout, exitRingLane, m.to.angle));

  const far = armPt(m.from.angle, uIn, 190);
  const a0 = armPt(m.from.angle, uIn, vEdge);
  const r0 = polar(radiusAt(thIn), thIn);
  const inward: Pt = outward(m.from.angle).map((x) => -x) as Pt;
  const c0 = intersect(a0, inward, r0, tangent(thIn)) ?? a0;
  const path: Pt[] = [far, ...bezier(a0, c0, r0)];
  for (let d = thIn; d <= thOut; d += 3) path.push(polar(radiusAt(d), d));
  const r1 = polar(radiusAt(thOut), thOut);
  const a1 = armPt(m.to.angle, uOut, vEdge);
  const c1 = intersect(r1, tangent(thOut), a1, outward(m.to.angle)) ?? a1;
  path.push(...bezier(r1, c1, a1), armPt(m.to.angle, uOut, 190));
  return path;
}

/** Where an exit from the inner lane crosses the outer lane (D only). */
function conflictPoint(layout: Layout, path: Pt[]): Pt | null {
  const rOuter = island(layout.ring) + 1.5 * LANE;
  const r = (p: Pt) => Math.hypot(p[0] - C, p[1] - C);
  for (let i = path.length - 2; i > 0; i--) {
    if (r(path[i]) <= rOuter && r(path[i + 1]) > rOuter && r(path[i]) < rOuter + 1) return path[i];
    if (r(path[i]) < rOuter && r(path[i + 1]) >= rOuter) return path[i + 1];
  }
  return null;
}

// ---------------------------------------------------------------- drawing

function ringOutline(layout: Layout, extra: number): Pt[] {
  const list: Pt[] = [];
  for (let d = 0; d < 360; d += 2) {
    const r = island(layout.ring) + extra + (layout.ring === 'T' ? spiral(layout, d) * LANE : 0);
    list.push(polar(r, d));
  }
  return list;
}

function teeth(at: Pt, point: Pt, across: Pt, width: number): string {
  const count = Math.max(1, Math.floor(width / 5));
  const step = width / count;
  let s = '';
  for (let i = 0; i < count; i++) {
    const o = -width / 2 + (i + 0.5) * step;
    const base: Pt = [at[0] + across[0] * o, at[1] + across[1] * o];
    const b1: Pt = [base[0] - (across[0] * step) / 2.6, base[1] - (across[1] * step) / 2.6];
    const b2: Pt = [base[0] + (across[0] * step) / 2.6, base[1] + (across[1] * step) / 2.6];
    const tip: Pt = [base[0] + point[0] * 4.5, base[1] + point[1] * 4.5];
    s += `<polygon points="${pts([b1, b2, tip])}" fill="${COLOR.mark}"/>`;
  }
  return s;
}

function arcPts(r: number, from: number, to: number): Pt[] {
  const list: Pt[] = [];
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 2));
  for (let i = 0; i <= steps; i++) list.push(polar(r, from + ((to - from) * i) / steps));
  return list;
}
const armSpan = (a: Arm, r: number): [number, number] => [
  a.angle - (Math.asin((SPLIT / 2 + a.lanesOut * LANE) / r) * 180) / Math.PI,
  a.angle + (Math.asin((SPLIT / 2 + a.lanesIn * LANE) / r) * 180) / Math.PI,
];

function drawArm(layout: Layout, a: Arm): string {
  const ro = outerMax(layout);
  const left = -(SPLIT / 2 + a.lanesOut * LANE);
  const right = SPLIT / 2 + a.lanesIn * LANE;
  let s = `<polygon points="${pts([armPt(a.angle, left, 0), armPt(a.angle, right, 0), armPt(a.angle, right, 200), armPt(a.angle, left, 200)])}" fill="${COLOR.asphalt}"/>`;
  const dash = (u: number) =>
    `<polyline points="${pts([armPt(a.angle, u, ro + 4), armPt(a.angle, u, 200)])}" stroke="${COLOR.mark}" stroke-width="1.3" stroke-dasharray="6 5" fill="none"/>`;
  if (a.lanesIn === 2) s += dash(SPLIT / 2 + LANE);
  if (a.lanesOut === 2) s += dash(-(SPLIT / 2 + LANE));
  return s;
}

function drawArmTop(layout: Layout, a: Arm): string {
  const ro = outerMax(layout);
  const tipV = ro + 5;
  const endV = ro + 44;
  const h = SPLIT / 2;
  const splitter = [
    armPt(a.angle, 0, tipV),
    armPt(a.angle, h, tipV + 7),
    armPt(a.angle, h, endV),
    armPt(a.angle, -h, endV),
    armPt(a.angle, -h, tipV + 7),
  ];
  let s = `<polygon points="${pts(splitter)}" fill="${COLOR.kerb}" stroke="#bdbdb4" stroke-width="0.8"/>`;
  s += `<polyline points="${pts([armPt(a.angle, 0, endV), armPt(a.angle, 0, 200)])}" stroke="${COLOR.mark}" stroke-width="1.4" fill="none"/>`;
  // give way to the ring: shark teeth across the entry, pointing at the approaching driver
  const [ox, oy] = outward(a.angle);
  const across: Pt = [oy, -ox];
  const width = a.lanesIn * LANE;
  const ringEdge = layout.ring === 'T' ? island('T') + LANE * (2 + spiral(layout, a.angle + 12)) : ro;
  s += teeth(armPt(a.angle, h + width / 2, ringEdge + 3), [ox, oy], across, width - 2);
  return s;
}

function drawRingMarkings(layout: Layout): string {
  const ri = island(layout.ring);
  let s = '';
  if (layout.ring === 'D' || layout.ring === 'P') {
    if (layout.ring === 'D' || joints(layout).length === 0) {
      s += `<circle cx="${C}" cy="${C}" r="${ri + LANE}" stroke="${COLOR.mark}" stroke-width="1.3" stroke-dasharray="6 5" fill="none"/>`;
    } else {
      // divider runs out to the outer edge at each two-lane exit, a new inner lane opens after it
      const js = joints(layout).sort((a, b) => a - b);
      for (let i = 0; i < js.length; i++) {
        const j = js[i];
        const next = i + 1 < js.length ? js[i + 1] : js[0] + 360;
        const open: Pt[] = [];
        for (let d = j + 4; d <= j + 60; d += 2) open.push(polar(ri + LANE * smooth((d - j - 4) / 56), d));
        const mid = arcPts(ri + LANE, j + 60, next - 60);
        const taper: Pt[] = [];
        for (let d = next - 60; d <= next - 4; d += 2)
          taper.push(polar(ri + LANE * (1 + smooth((d - next + 60) / 56)), d));
        s += `<polyline points="${pts([...open, ...mid])}" stroke="${COLOR.mark}" stroke-width="1.3" stroke-dasharray="6 5" fill="none"/>`;
        s += `<polyline points="${pts(taper)}" stroke="${COLOR.mark}" stroke-width="1.5" fill="none"/>`;
      }
    }
  }
  if (layout.ring === 'P') {
    // guide arrows in the inner lane before each one-lane exit
    for (const a of layout.arms) {
      if (a.lanesOut !== 1) continue;
      for (const back of [62, 40]) {
        const d0 = a.angle - back;
        const line = [polar(ri + LANE * 0.35, d0 - 10), polar(ri + LANE * 0.95, d0)];
        s += `<polyline points="${pts(line)}" stroke="${COLOR.mark}" stroke-width="1.6" fill="none" marker-end="url(#guide)"/>`;
      }
    }
  }
  if (layout.ring === 'T') {
    let run: Pt[] = [];
    let prevS = -1;
    const lines: Pt[][] = [];
    for (let d = 0; d <= 360; d += 1) {
      const sp = spiral(layout, d % 360);
      if (sp < prevS) {
        lines.push(run);
        run = [];
      }
      prevS = sp;
      run.push(polar(ri + LANE * (1 + sp), d));
    }
    lines.push(run);
    for (const l of lines) {
      if (l.length < 2) continue;
      s += `<polyline points="${pts(l)}" stroke="${COLOR.divider}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
    }
  }
  return s;
}

function drawCycle(layout: Layout, under: boolean): string {
  if (layout.cycle === 'C0') return '';
  const rc = outerMax(layout) + SETBACK + CYCLE_WIDTH / 2;
  if (under) {
    if (layout.cycle === 'C1') return '';
    return `<circle cx="${C}" cy="${C}" r="${rc}" stroke="${COLOR.cycle}" stroke-width="${CYCLE_WIDTH}" fill="none"/>`;
  }
  let s = '';
  if (layout.cycle === 'C1') {
    s += `<circle cx="${C}" cy="${C}" r="${rc}" stroke="${COLOR.cycle}" stroke-width="${CYCLE_WIDTH}" fill="none"/>`;
  }
  for (const a of layout.arms) {
    const [d0, d1] = armSpan(a, rc);
    const [ox, oy] = outward(a.angle);
    const across: Pt = [oy, -ox];
    if (layout.cycle === 'C3') {
      for (const r of [rc - CYCLE_WIDTH / 2, rc + CYCLE_WIDTH / 2]) {
        s += `<polyline points="${pts(arcPts(r, d0 - 2, d1 + 2))}" stroke="${COLOR.tunnel}" stroke-width="1.2" stroke-dasharray="3 2" fill="none"/>`;
      }
      continue;
    }
    for (const r of [rc - CYCLE_WIDTH / 2 - 0.8, rc + CYCLE_WIDTH / 2 + 0.8]) {
      s += `<polyline points="${pts(arcPts(r, d0, d1))}" stroke="${COLOR.mark}" stroke-width="1.6" stroke-dasharray="2.5 2" fill="none"/>`;
    }
    if (layout.cycle === 'C1') {
      // cars give way to cyclists, on the way in and on the way out
      const inW = a.lanesIn * LANE;
      const outW = a.lanesOut * LANE;
      s += teeth(armPt(a.angle, SPLIT / 2 + inW / 2, rc + CYCLE_WIDTH / 2 + 4), [ox, oy], across, inW - 2);
      s += teeth(
        armPt(a.angle, -(SPLIT / 2 + outW / 2), rc - CYCLE_WIDTH / 2 - 4),
        [-ox, -oy],
        across,
        outW - 2,
      );
    } else {
      // cyclists give way: teeth on the cycle track before the crossing
      const at = polar(rc, d0 - 4);
      const t = tangent(d0 - 4);
      const radial: Pt = outward(d0 - 4);
      s += teeth(at, [-t[0], -t[1]], radial, CYCLE_WIDTH - 1);
    }
  }
  return s;
}

function drawLegend(layout: Layout, moves: Movement[], caption?: string): string {
  const n = layout.arms.length;
  const names =
    n === 4
      ? ['X1 right', 'X2 straight', 'X3 left', 'XU U-turn']
      : ['X1 first exit', 'X2 second exit', '', 'XU U-turn'];
  const used = new Set(moves.map((m) => (m.exitIndex === n ? 3 : m.exitIndex - 1)));
  let s = `<rect x="0" y="${SIZE}" width="${SIZE}" height="44" fill="#ffffff"/>`;
  let x = 8;
  for (let i = 0; i < 4; i++) {
    if (!used.has(i)) continue;
    s += `<line x1="${x}" y1="${SIZE + 14}" x2="${x + 16}" y2="${SIZE + 14}" stroke="${MOVE_COLOR[i]}" stroke-width="3"/>`;
    s += `<text x="${x + 20}" y="${SIZE + 18}" font-size="11" fill="${COLOR.text}">${names[i]}</text>`;
    x += 24 + names[i].length * 5.6;
  }
  if (moves.some((m) => m.conflict)) {
    s += `<circle cx="${x + 6}" cy="${SIZE + 14}" r="4.5" fill="none" stroke="${COLOR.conflict}" stroke-width="2"/>`;
    s += `<text x="${x + 15}" y="${SIZE + 18}" font-size="11" fill="${COLOR.text}">conflict</text>`;
  }
  if (caption) s += `<text x="8" y="${SIZE + 36}" font-size="11" fill="#555">${caption}</text>`;
  return s;
}

function render(d: Diagram): string {
  const layout = parseCode(d.code);
  const ro = outerMax(layout);
  const from = (d.pathsFrom ?? []).map((dir) => layout.arms.find((a) => a.dir === dir)!);
  const moves = from.flatMap((a) => movementsFrom(layout, a));
  const markers = MOVE_COLOR.map(
    (c, i) =>
      `<marker id="m${i}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`,
  ).join('');
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE + 44}" width="${SIZE}" height="${SIZE + 44}" font-family="Segoe UI, Helvetica, Arial, sans-serif">`;
  s += `<defs>${markers}<marker id="guide" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#fff"/></marker>`;
  s += `<clipPath id="map"><rect width="${SIZE}" height="${SIZE}"/></clipPath></defs>`;
  s += `<g clip-path="url(#map)"><rect width="${SIZE}" height="${SIZE}" fill="${COLOR.grass}"/>`;
  s += drawCycle(layout, true);
  for (const a of layout.arms) s += drawArm(layout, a);
  s += `<polygon points="${pts(ringOutline(layout, ringLanes(layout.ring) * LANE))}" fill="${COLOR.asphalt}"/>`;
  s += `<polygon points="${pts(ringOutline(layout, 0))}" fill="${COLOR.island}" stroke="${COLOR.kerb}" stroke-width="2"/>`;
  s += drawRingMarkings(layout);
  for (const a of layout.arms) s += drawArmTop(layout, a);
  s += drawCycle(layout, false);
  for (const m of moves) {
    const i = m.exitIndex === layout.arms.length ? 3 : m.exitIndex - 1;
    const path = movementPath(layout, m);
    s += `<polyline points="${pts(path)}" stroke="${MOVE_COLOR[i]}" stroke-width="2.4" fill="none" stroke-linejoin="round" opacity="0.92" marker-end="url(#m${i})"/>`;
    if (m.conflict) {
      const p = conflictPoint(layout, path);
      if (p)
        s += `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="4.5" fill="none" stroke="${COLOR.conflict}" stroke-width="2"/>`;
    }
  }
  for (const a of layout.arms) {
    const [x, y] = armPt(a.angle, a.lanesIn * LANE + 30, ro + 70);
    s += `<text x="${f1(x)}" y="${f1(y + 4)}" font-size="13" font-weight="600" text-anchor="middle" fill="${COLOR.text}">${a.dir} ${a.lanesIn}${a.lanesOut}</text>`;
  }
  s += `<rect x="6" y="6" width="${d.code.length * 7.9 + 10}" height="22" rx="4" fill="#ffffff" opacity="0.9"/>`;
  s += `<text x="11" y="22" font-size="13" font-family="Consolas, monospace" font-weight="700" fill="${COLOR.text}">${d.code}</text></g>`;
  s += drawLegend(layout, moves, d.caption);
  return `${s}</svg>\n`;
}

// ---------------------------------------------------------------- the catalogue's drawings

const diagrams: Diagram[] = [
  {
    file: 'ring-s.svg',
    code: 'R4-S-11.11.11.11-C0',
    pathsFrom: ['S'],
    caption: 'All movements from S share the one lane.',
  },
  {
    file: 'ring-d.svg',
    code: 'R4-D-22.22.22.22-C2',
    pathsFrom: ['S'],
    caption: 'Inner-lane exits cross the outer lane.',
  },
  {
    file: 'ring-d-single-exits.svg',
    code: 'R4-D-21.21.21.21-C2',
    pathsFrom: ['S'],
    caption: 'One-lane exits: the inner lane moves out at the arm before.',
  },
  {
    file: 'ring-p.svg',
    code: 'R4-P-21.21.21.21-C2',
    pathsFrom: ['S'],
    caption: 'Inner lane is guided to the outer lane before its exit.',
  },
  {
    file: 'ring-p-two-lane-exits.svg',
    code: 'R4-P-22.21.22.21-C2',
    pathsFrom: ['S'],
    caption: 'At N and S the outer lane ends in the exit.',
  },
  {
    file: 'ring-t.svg',
    code: 'R4-T-22.21.22.21-C2',
    pathsFrom: ['S'],
    caption: 'Raised dividers: the lane is chosen before entering.',
  },
  {
    file: 'ring-t-side.svg',
    code: 'R4-T-22.21.22.21-C2',
    pathsFrom: ['E'],
    caption: 'From a side arm fewer movements are possible.',
  },
  {
    file: 'arms.svg',
    code: 'R4-D-11.12.21.22-C2',
    pathsFrom: ['N'],
    caption: 'Each arm: entry lanes, then exit lanes. Paths from the one-lane N entry.',
  },
  { file: 'r3-s.svg', code: 'R3-S-00.11.11.11-C0', pathsFrom: ['S'], caption: 'Three arms: N is missing.' },
  { file: 'r3-d.svg', code: 'R3-D-00.21.22.21-C2', pathsFrom: ['S'] },
  {
    file: 'r3-t.svg',
    code: 'R3-T-00.21.22.22-C2',
    pathsFrom: ['S'],
    caption: 'Three-arm turbo with two-lane exits at S and W.',
  },
  {
    file: 'cycle-c1.svg',
    code: 'R4-S-11.11.11.11-C1',
    caption: 'Cycle track around; cyclists have priority.',
  },
  { file: 'cycle-c2.svg', code: 'R4-S-11.11.11.11-C2', caption: 'Cycle track around; cyclists give way.' },
  { file: 'cycle-c3.svg', code: 'R4-D-22.22.22.22-C3', caption: 'Cycle track passes under the arms.' },
];

mkdirSync(OUT, { recursive: true });
for (const d of diagrams) {
  writeFileSync(join(OUT, d.file), render(d));
  const layout = parseCode(d.code);
  const moves = (d.pathsFrom ?? []).flatMap((dir) =>
    movementsFrom(
      layout,
      layout.arms.find((a) => a.dir === dir)!,
    ),
  );
  const summary = moves.map(
    (m) =>
      `${m.from.dir}${m.from.lanesIn === 2 ? (m.entryLane ? 'r' : 'l') : ''}→X${m.exitIndex === layout.arms.length ? 'U' : m.exitIndex}`,
  );
  console.log(`${d.file.padEnd(28)} ${d.code}  ${summary.join(' ')}`);
}
