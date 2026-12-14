import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import {
  classifyTurn,
  TAPER_LENGTH,
  type NetNode,
  type NetRoad,
  type Network,
  type Turn,
} from '../sim/network';
import { CYCLE_TRACK, ringGeometry } from '../sim/roundabout';

/**
 * Where road markings go. Pure maths on the network (no WebGL), so placement and direction are
 * checked by unit tests instead of by eye.
 */

/** The tip of a shark tooth in its own frame: +x is the driving direction of the Road. */
export const SHARK_TOOTH_TIP = new Vector3(-0.75, 0, 0);
const MARKING_HEIGHT = 0.11;
/** Tooth centre behind the Road end, which is the crossing road's edge: the base sits on that edge. */
const TOOTH_BACK = 0.45;
/** Metres before an Intersection where a solid centre line turns dashed, so drivers may turn left. */
export const LEFT_TURN_APPROACH = 30;

export interface RoadMarkings {
  /** Dashed lines between the Lanes of one direction. */
  dashes: Matrix4[];
  /**
   * The centre line between the two directions of a street: dashed on residential streets, solid
   * on arterials, where overtaking across it is not allowed. On a priority crossing
   * (voorrangskruising) the Priority road's centre line runs on across the Intersection.
   * Where crossing it is allowed the solid line turns dashed: across an Intersection, and on the
   * approach to one where a left turn is allowed, along the whole turn lane where there is one.
   */
  centre: Matrix4[];
  /** Shark teeth (haaientanden) where a Road gives way to the Priority road, or to a roundabout's ring. */
  teeth: Matrix4[];
  /** The square blocks (blokmarkering) along both edges of a cycle crossing. */
  blocks: Matrix4[];
}

export function roadMarkings(network: Network): RoadMarkings {
  const dashes: Matrix4[] = [];
  const centre: Matrix4[] = [];
  const teeth: Matrix4[] = [];
  const blocks: Matrix4[] = [];
  for (const node of network.nodes) {
    if (node.control.type === 'roundabout') ringMarkings(network, node, dashes, teeth, blocks);
  }
  for (const road of network.roads) {
    // A ring's pieces are curved: their markings follow the ring (ringMarkings).
    if (road.roundabout !== -1) continue;
    const heading = Math.atan2(-road.dirZ, road.dirX);
    const solid = road.data.type !== 'residential';
    const line = (x: number, z: number, length: number, crossing: boolean) => {
      const spacing = solid ? 3 : 9;
      for (let along = 1.5, k = 0; along <= length - 1.5; along += spacing, k++) {
        const px = x + road.dirX * along;
        const pz = z + road.dirZ * along;
        // A solid line goes dashed by leaving out every other mark: three metres on, three off.
        if (solid && k % 2 === 1 && (crossing || mayTurnLeftAcross(network, px, pz))) continue;
        centre.push(new Matrix4().makeRotationY(heading).setPosition(px, MARKING_HEIGHT, pz));
      }
    };
    // One centre line per street, drawn along the Roads of one direction only.
    if (drawsCentre(network, road)) {
      line(road.startX, road.startZ, road.length, false);
      // It runs on across a taper, and across an Intersection where the street is the Priority road.
      const end = network.nodes[road.to];
      const major = end.incoming.some((r) => {
        const other = network.roads[r];
        return other.majorAtEnd && Math.abs(other.dirX * road.dirX + other.dirZ * road.dirZ) > 0.999;
      });
      if (network.isTaper(end.index) || major) {
        const ahead = end.outgoing
          .map((r) => network.roads[r])
          .find(
            (next) =>
              classifyTurn(road.dirX, road.dirZ, next.dirX, next.dirZ) === 'straight' &&
              drawsCentre(network, next),
          );
        if (ahead) {
          line(
            road.endX - road.dirX * 1.5,
            road.endZ - road.dirZ * 1.5,
            Math.hypot(ahead.startX - road.endX, ahead.startZ - road.endZ) + 3,
            // Across an Intersection the line may always be crossed; across a taper it is dashed
            // only where it leads up to a left turn.
            !network.isTaper(end.index),
          );
        }
      }
    }
    for (let lane = 1; lane < road.lanes; lane++) {
      for (let along = 2; along < road.length - 2; along += 9) {
        dashes.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(
              road.startX + road.dirX * along + road.rightX * lane * road.laneWidth,
              MARKING_HEIGHT,
              road.startZ + road.dirZ * along + road.rightZ * lane * road.laneWidth,
            ),
        );
      }
    }

    const endControl = network.nodes[road.to].control;
    if (endControl.type === 'ring') {
      ringEntryTeeth(road, network.nodes[endControl.centre], ringGeometry(endControl.ring).outer, teeth);
      continue;
    }
    const end = endControl.type;
    if (end === 'priority' && !road.majorAtEnd) {
      const width = road.lanes * road.laneWidth;
      for (let across = 0.45; across < width; across += 0.75) {
        teeth.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(
              road.endX - road.dirX * TOOTH_BACK + road.rightX * across,
              MARKING_HEIGHT,
              road.endZ - road.dirZ * TOOTH_BACK + road.rightZ * across,
            ),
        );
      }
    }
  }
  return { dashes, centre, teeth, blocks };
}

/** Half the depth of a shark tooth, from its centre to its base. */
const TOOTH_HALF = 0.35;

/**
 * Shark teeth across an entry to a roundabout, along the ring's outer edge rather than at the
 * Road's end: each tooth's base sits on the circle, turned to face the centre.
 */
function ringEntryTeeth(road: NetRoad, centre: NetNode, outer: number, teeth: Matrix4[]): void {
  const width = road.lanes * road.laneWidth;
  for (let across = 0.45; across < width; across += 0.75) {
    // Where this line across the entry, running in, first meets the circle.
    const qx = road.endX + road.rightX * across - centre.x;
    const qz = road.endZ + road.rightZ * across - centre.z;
    const b = qx * road.dirX + qz * road.dirZ;
    const c = qx * qx + qz * qz - outer * outer;
    const disc = b * b - c;
    if (disc < 0) continue;
    const s = -b - Math.sqrt(disc);
    const bx = qx + road.dirX * s;
    const bz = qz + road.dirZ * s;
    // The tooth's centre lies just outside the circle, towards the approaching driver.
    const out = Math.hypot(bx, bz);
    const x = centre.x + bx + (bx / out) * TOOTH_HALF;
    const z = centre.z + bz + (bz / out) * TOOTH_HALF;
    teeth.push(new Matrix4().makeRotationY(Math.atan2(bz, -bx)).setPosition(x, MARKING_HEIGHT, z));
  }
}

const MARK_EVERY = 5;

/**
 * A roundabout's own markings: the dashed line between the ring lanes on a two-lane ring or spiral
 * (a turbo has a raised divider instead), and at a cycle crossing its blocks and shark teeth: on the
 * car lanes both ways where cyclists have priority (C1), on the cycle track where they give way (C2).
 */
function ringMarkings(
  network: Network,
  node: NetNode,
  dashes: Matrix4[],
  teeth: Matrix4[],
  blocks: Matrix4[],
): void {
  if (node.control.type !== 'roundabout') return;
  const { ring, cycle = 'C0' } = node.control;
  const g = ringGeometry(ring);
  const at = (r: number, angle: number) =>
    [node.x + Math.cos(angle) * r, node.z - Math.sin(angle) * r] as const;
  // Along the ring anticlockwise, an object whose length runs along +x has this heading.
  const along = (angle: number) => angle + Math.PI / 2;
  if (ring === 'D' || ring === 'P') {
    const r = g.island + g.laneWidth;
    const count = Math.floor((2 * Math.PI * r) / MARK_EVERY);
    for (let k = 0; k < count; k++) {
      const angle = (k / count) * Math.PI * 2;
      const [x, z] = at(r, angle);
      dashes.push(new Matrix4().makeRotationY(along(angle)).setPosition(x, MARKING_HEIGHT, z));
    }
  }
  if (cycle !== 'C1' && cycle !== 'C2') return;
  const track = g.outer + CYCLE_TRACK.offset;
  const half = CYCLE_TRACK.width / 2;
  const arms = network.nodes.filter((n) => n.control.type === 'ring' && n.control.centre === node.index);
  for (const arm of arms) {
    for (const r of [...arm.incoming, ...arm.outgoing].map((i) => network.roads[i])) {
      if (r.roundabout !== -1) continue;
      const inbound = r.to === arm.index;
      const width = r.lanes * r.laneWidth;
      // Distance from the Road's end at the ring outwards, along its line, to the track's edges.
      const start = inbound ? [r.endX, r.endZ] : [r.startX, r.startZ];
      const out = inbound ? [-r.dirX, -r.dirZ] : [r.dirX, r.dirZ];
      const trim = Math.hypot(start[0] - node.x, start[1] - node.z);
      const heading = Math.atan2(-r.dirZ, r.dirX);
      for (const edge of [track - half - 0.35, track + half + 0.35]) {
        for (let across = 0.3; across < width; across += 1) {
          const d = edge - trim;
          blocks.push(
            new Matrix4().setPosition(
              start[0] + out[0] * d + r.rightX * across,
              MARKING_HEIGHT,
              start[1] + out[1] * d + r.rightZ * across,
            ),
          );
        }
      }
      if (cycle === 'C1') {
        // Cars give way to cyclists before the crossing: entering on the far side, leaving on the near side.
        const d = inbound ? track + half + 0.9 - trim : track - half - 0.9 - trim;
        for (let across = 0.45; across < width; across += 0.75) {
          teeth.push(
            new Matrix4()
              .makeRotationY(heading)
              .setPosition(
                start[0] + out[0] * d + r.rightX * across,
                MARKING_HEIGHT,
                start[1] + out[1] * d + r.rightZ * across,
              ),
          );
        }
      }
    }
    if (cycle === 'C2') {
      // Cyclists give way: teeth on the track just before they reach the arm, coming anticlockwise.
      // The arm's exit side comes first, anticlockwise: its kerb edge where it crosses the track.
      const exit = arm.outgoing.map((i) => network.roads[i]).find((r) => r.roundabout === -1);
      const exitWidth = exit ? exit.lanes * exit.laneWidth : 0;
      const armAngle = Math.atan2(-(arm.z - node.z), arm.x - node.x);
      const before = armAngle - Math.asin(Math.min(0.95, exitWidth / track));
      const angle = before - 0.9 / track;
      for (let across = -half + 0.45; across < half; across += 0.75) {
        const [x, z] = at(track + across, angle);
        teeth.push(new Matrix4().makeRotationY(along(angle)).setPosition(x, MARKING_HEIGHT, z));
      }
    }
  }
}

/**
 * Whether a Road carries its street's centre line: it has traffic the other way on the same line,
 * and it runs in the direction that draws (east, or south when exactly north-south).
 */
function drawsCentre(network: Network, road: NetRoad): boolean {
  if (road.dirX < -1e-9 || (Math.abs(road.dirX) <= 1e-9 && road.dirZ < 0)) return false;
  return network.roads.some((other) => {
    if (other.dirX * road.dirX + other.dirZ * road.dirZ > -0.999) return false;
    // On the same line, and overlapping along it.
    const offset = (other.startX - road.startX) * road.rightX + (other.startZ - road.startZ) * road.rightZ;
    if (Math.abs(offset) > 0.01) return false;
    const a = (other.startX - road.startX) * road.dirX + (other.startZ - road.startZ) * road.dirZ;
    const b = (other.endX - road.startX) * road.dirX + (other.endZ - road.startZ) * road.dirZ;
    return Math.max(a, b) > 0 && Math.min(a, b) < road.length;
  });
}

/**
 * Whether a point on a centre line lies where drivers may cross it to turn left: within
 * LEFT_TURN_APPROACH of an Intersection a Road on that line allows a left turn at, or anywhere
 * along that Road's turn lanes and the taper before them.
 */
function mayTurnLeftAcross(network: Network, x: number, z: number): boolean {
  return network.roads.some((road) => {
    if (!turnsLeftAtEnd(network, road)) return false;
    const across = (x - road.startX) * road.rightX + (z - road.startZ) * road.rightZ;
    if (Math.abs(across) > 0.01) return false;
    const before = road.length - ((x - road.startX) * road.dirX + (z - road.startZ) * road.dirZ);
    const reach = Math.max(
      LEFT_TURN_APPROACH,
      road.turnLeft + road.turnRight > 0 ? road.length + TAPER_LENGTH : 0,
    );
    return before >= -0.01 && before <= reach;
  });
}

/** Whether a Road ends at an Intersection where it may turn left. */
function turnsLeftAtEnd(network: Network, road: NetRoad): boolean {
  const node = network.nodes[road.to];
  if (node.control.type === 'boundary' || network.isTaper(node.index)) return false;
  return node.outgoing.some((r) => {
    const out = network.roads[r];
    return classifyTurn(road.dirX, road.dirZ, out.dirX, out.dirZ) === 'left';
  });
}

/** A flat triangle on the road, its tip pointing back at the driver who must give way. */
export function sharkToothGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const tip = SHARK_TOOTH_TIP;
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([0.35, 0, -0.3, tip.x, tip.y, tip.z, 0.35, 0, 0.3], 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

/** The directions one lane arrow points: some of left, straight on and right, in that order. */
export type ArrowKind = 'L' | 'S' | 'R' | 'LS' | 'SR' | 'LR' | 'LSR';

/** Metres before the stop line where an arrow's centre lies. */
const ARROW_BACK = 6;
/** Metres an arrow keeps clear of a cycle crossing ahead of it. */
const ARROW_CROSSING_ROOM = 3;

/**
 * Arrows on the Lanes of an approach where the Lanes do not all allow the same directions: on
 * every Lane, each showing its own. At a roundabout the directions are where the Lane's ways round
 * leave (first exit right, second straight on, third left; a U-turn has no arrow), from the
 * entries' lane rules. An approach whose Lanes all allow the same, or with one Lane, has none.
 */
export function laneArrows(network: Network): Map<ArrowKind, Matrix4[]> {
  const arrows = new Map<ArrowKind, Matrix4[]>();
  for (const road of network.roads) {
    if (road.roundabout !== -1 || road.lanes < 2) continue;
    const end = network.nodes[road.to];
    if (end.control.type === 'boundary' || end.taper) continue;
    const kinds = road.laneSegments.map((segment) => arrowKind(directionsFrom(network, road, segment)));
    if (kinds.every((k) => k === kinds[0])) continue;
    const heading = Math.atan2(-road.dirZ, road.dirX);
    road.laneSegments.forEach((segment, lane) => {
      const kind = kinds[lane];
      if (!kind) return;
      const length = network.segments[segment].length;
      // Into a roundabout, before its cycle crossing; an exit's crossing lies behind, at its start.
      const zone = end.control.type === 'ring' ? network.keepClear.get(segment) : undefined;
      const along = Math.max(2.5, zone ? zone.from - ARROW_CROSSING_ROOM : length - ARROW_BACK);
      const across = (lane + 0.5) * road.laneWidth;
      const matrix = new Matrix4()
        .makeRotationY(heading)
        .setPosition(
          road.startX + road.dirX * along + road.rightX * across,
          MARKING_HEIGHT,
          road.startZ + road.dirZ * along + road.rightZ * across,
        );
      const list = arrows.get(kind) ?? [];
      list.push(matrix);
      arrows.set(kind, list);
    });
  }
  return arrows;
}

/** The directions drivers may take from one Lane at the end of its Road. */
function directionsFrom(network: Network, road: NetRoad, segment: number): Set<Turn> {
  const turns = new Set<Turn>();
  const add = (out: NetRoad) => {
    const turn = classifyTurn(road.dirX, road.dirZ, out.dirX, out.dirZ);
    if (turn) turns.add(turn);
  };
  if (network.nodes[road.to].control.type === 'ring') {
    const lane = network.segments[segment].lane;
    for (const { exit } of network.ringWays(road.index))
      if (network.ringEntryLanes(road.index, exit).includes(lane)) add(network.roads[exit]);
  } else {
    for (const connector of network.connectorsFrom[segment]) {
      const turn = network.segments[connector].turn;
      if (turn) turns.add(turn);
    }
  }
  return turns;
}

function arrowKind(turns: Set<Turn>): ArrowKind | null {
  const kind = (['L', 'S', 'R'] as const)
    .filter((k) => turns.has(({ L: 'left', S: 'straight', R: 'right' } as const)[k]))
    .join('');
  return kind === '' ? null : (kind as ArrowKind);
}

/**
 * A lane arrow lying flat, +x along the driving direction and +z to the driver's right: a shaft
 * with a head for each direction, bent a quarter turn's half for left and right.
 */
export function arrowGeometry(kind: ArrowKind): BufferGeometry {
  const triangles: number[] = [];
  const triangle = (a: [number, number], b: [number, number], c: [number, number]) => {
    // Facing up, so the road's markings material shows it.
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    const [p, q] = up ? [b, c] : [c, b];
    triangles.push(a[0], 0, a[1], p[0], 0, p[1], q[0], 0, q[1]);
  };
  const bar = (from: [number, number], to: [number, number], width: number) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const nx = (-dz / length) * (width / 2);
    const nz = (dx / length) * (width / 2);
    const a: [number, number] = [from[0] + nx, from[1] + nz];
    const b: [number, number] = [from[0] - nx, from[1] - nz];
    const c: [number, number] = [to[0] - nx, to[1] - nz];
    const d: [number, number] = [to[0] + nx, to[1] + nz];
    triangle(a, b, c);
    triangle(a, c, d);
  };
  const head = (at: [number, number], dx: number, dz: number) => {
    const length = Math.hypot(dx, dz);
    const [ux, uz] = [dx / length, dz / length];
    triangle(
      [at[0] - uz * 0.38, at[1] + ux * 0.38],
      [at[0] + uz * 0.38, at[1] - ux * 0.38],
      [at[0] + ux * 0.75, at[1] + uz * 0.75],
    );
  };
  const width = 0.18;
  bar([-2, 0], [0.1, 0], width);
  if (kind.includes('S')) {
    bar([0, 0], [0.9, 0], width);
    head([0.9, 0], 1, 0);
  }
  for (const [letter, side] of [
    ['L', -1],
    ['R', 1],
  ] as const) {
    if (!kind.includes(letter)) continue;
    const end: [number, number] = [0.55, side * 0.55];
    bar([-0.05, 0], end, width);
    head(end, 1, side);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(triangles, 3));
  geometry.computeVertexNormals();
  return geometry;
}
