import { ARM_GAP, CYCLE_TRACK, ringGeometry, ringPlans, type RingArm, type RingType } from './roundabout';
import type { ControlData, RoadData, ScenarioData } from './scenario';

/**
 * The resolved road network (docs/adr/0004): every Lane is a straight segment, every allowed
 * Movement across an Intersection is a curved connector segment. Built once from the Scenario and
 * shared by the simulation, the renderer and the scenery, so they never disagree about geometry.
 */

export type Turn = 'left' | 'straight' | 'right';

/**
 * `ring`: where one arm of a roundabout joins its ring; the network makes these from a node with
 * control `roundabout`, which itself keeps no Roads.
 */
export type NodeControl =
  ControlData | { type: 'boundary' } | { type: 'ring'; centre: number; ring: RingType };

export interface NetNode {
  index: number;
  id: string;
  x: number;
  z: number;
  control: NodeControl;
  /** The furthest any Road stops from the node centre; 0 at the map's edge. */
  radius: number;
  incoming: number[];
  outgoing: number[];
  connectors: number[];
  /** Only where a Road widens for turn lanes: two arms in line. */
  taper: boolean;
}

export interface NetRoad {
  index: number;
  id: string;
  data: RoadData;
  from: number;
  to: number;
  lanes: number;
  /** Turn lanes within `lanes`: the first `turnLeft` Lanes and the last `turnRight` ones. */
  turnLeft: number;
  turnRight: number;
  laneWidth: number;
  /** Metres per second. */
  speedLimit: number;
  dirX: number;
  dirZ: number;
  rightX: number;
  rightZ: number;
  /** The Road's line, trimmed at both Intersections. Lanes lie to its right. */
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  length: number;
  /** Lane segment per lane; lane 0 is nearest the line, the last lane is at the kerb. */
  laneSegments: number[];
  /** True when the Road is part of the Priority road at its end node. */
  majorAtEnd: boolean;
  /**
   * For a piece of a roundabout's ring: the roundabout's node; -1 for every other Road. A piece runs
   * from one arm to the next; its Lanes are arcs, lane 0 the inner one, and its line is the island's
   * edge (start, end and direction give the chord).
   */
  roundabout: number;
}

/** Metres either side of a cycle track that drivers keep clear too. */
const KEEP_CLEAR_MARGIN = 0.3;

/** One way round a roundabout from an entry Road to an exit Road (src/sim/roundabout.ts). */
interface StoredRingPlan {
  /** The entry Lane segment, the Lane segment on each piece of ring, and the connector after each. */
  entrySegment: number;
  segments: number[];
  connectors: number[];
}

export interface Segment {
  index: number;
  kind: 'lane' | 'connector';
  /** Lane: the Road it belongs to. Connector: the incoming Road. */
  road: number;
  lane: number;
  /** Connector only: the Intersection node, the outgoing Road, and the Lane segments it joins. */
  node: number;
  toRoad: number;
  fromSegment: number;
  toSegment: number;
  turn: Turn | null;
  length: number;
  /** The Road's limit; how fast a driver takes a turn also depends on `radius` and the driver. */
  speedLimit: number;
  /** Connector only: the radius of a turn's arc, metres; Infinity for lanes and straight on. */
  radius: number;
  pointStart: number;
  pointCount: number;
  /** Connector only: connectors at the same node that cross or merge with this one. */
  conflicts: number[];
}

export interface RoadTypeInfo {
  laneWidth: number;
  defaultSpeedLimit: number;
}

export interface PointOnSegment {
  x: number;
  z: number;
  /** Rotation about y for an object whose length runs along +x. */
  heading: number;
}

/**
 * The smallest room a right turn from the kerb Lane gets on an arm without a stop line, metres. Arms
 * that give way stop at the crossing road's edge instead; the kerb corners give their turns room.
 */
const MIN_TURN_RADIUS = 6;
const CONNECTOR_PIECES = 8;
/** Metres over which the Lanes shift sideways where a Road widens for turn lanes. */
export const TAPER_LENGTH = 16;
/** Seconds added per Intersection when choosing a Route. */
const INTERSECTION_COST = 3;

export class Network {
  readonly nodes: NetNode[] = [];
  readonly roads: NetRoad[] = [];
  readonly segments: Segment[] = [];
  readonly nodeIndex = new Map<string, number>();
  readonly roadIndex = new Map<string, number>();
  private readonly xs: number[] = [];
  private readonly zs: number[] = [];
  /** Distance along the segment at each point. */
  private readonly along: number[] = [];
  private readonly connectorByLaneAndRoad = new Map<number, number>();
  /** At a taper, by the Lane segment it starts from: the connector straight into a turn lane. */
  private readonly branchLeft = new Map<number, number>();
  private readonly branchRight = new Map<number, number>();
  /** Per lane segment: the connectors that start at its end. */
  readonly connectorsFrom: number[][] = [];
  /** Per Road, the Roads reachable at its end node, in index order. */
  private readonly nextRoads: number[][] = [];
  private readonly routeCache = new Map<number, number[] | null>();
  /** Ways round each roundabout, by entry Road × 65536 + exit Road. */
  private readonly ringPlansByRoute = new Map<number, StoredRingPlan[]>();
  /** Per entry Road of a roundabout: the exit Roads some plan reaches, with the pieces in between. */
  private readonly ringExits = new Map<number, { exit: number; pieces: number[] }[]>();
  /** Per segment: the connectors that end on it. */
  readonly connectorsInto: number[][] = [];
  /**
   * Per Lane segment where it crosses a cycle track at grade: the stretch drivers keep clear while
   * they wait, from and to metres along it. Missing where there is none.
   */
  readonly keepClear = new Map<number, { from: number; to: number }>();

  constructor(scenario: ScenarioData, roadType: (id: string) => RoadTypeInfo) {
    this.buildNodesAndRoads(scenario, roadType);
    for (const node of this.nodes) node.taper = this.inLine(node.index);
    for (const road of this.roads) this.buildLanes(road);
    for (const node of [...this.nodes]) if (node.control.type === 'roundabout') this.buildRoundabout(node);
    for (const node of this.nodes) this.buildConnectors(node);
    for (const segment of this.segments) {
      this.connectorsFrom.push(
        segment.kind === 'lane'
          ? this.nodes[this.roads[segment.road].to].connectors.filter(
              (c) => this.segments[c].fromSegment === segment.index,
            )
          : [],
      );
    }
    for (const node of this.nodes) this.findConflicts(node);
    for (let i = 0; i < this.segments.length; i++) this.connectorsInto.push([]);
    for (const segment of this.segments)
      if (segment.kind === 'connector') this.connectorsInto[segment.toSegment].push(segment.index);
    for (const road of this.roads) {
      const next = new Set<number>();
      for (const segment of road.laneSegments) {
        for (const connector of this.nodes[road.to].connectors) {
          if (this.segments[connector].fromSegment === segment) next.add(this.segments[connector].toRoad);
        }
      }
      this.nextRoads.push([...next].sort((a, b) => a - b));
    }
  }

  /** The connector from a Lane segment onto a Road, or -1 when that Movement is not allowed from this Lane. */
  connectorFrom(laneSegment: number, toRoad: number): number {
    return this.connectorByLaneAndRoad.get(laneSegment * 65536 + toRoad) ?? -1;
  }

  /** Position and heading at distance `s` along a segment. */
  pointAt(segmentIndex: number, s: number, out: PointOnSegment): PointOnSegment {
    const segment = this.segments[segmentIndex];
    const last = segment.pointStart + segment.pointCount - 1;
    let i = segment.pointStart;
    while (i < last - 1 && this.along[i + 1] < s) i++;
    const pieceLength = this.along[i + 1] - this.along[i];
    const t = pieceLength > 0 ? Math.min(1, Math.max(0, (s - this.along[i]) / pieceLength)) : 0;
    const dx = this.xs[i + 1] - this.xs[i];
    const dz = this.zs[i + 1] - this.zs[i];
    out.x = this.xs[i] + dx * t;
    out.z = this.zs[i] + dz * t;
    out.heading = Math.atan2(-dz, dx);
    return out;
  }

  /** The points of a segment, for drawing and for tests. */
  segmentPoints(segmentIndex: number): [number, number][] {
    const segment = this.segments[segmentIndex];
    const points: [number, number][] = [];
    for (let i = 0; i < segment.pointCount; i++) {
      points.push([this.xs[segment.pointStart + i], this.zs[segment.pointStart + i]]);
    }
    return points;
  }

  /**
   * The fastest Route by free-flow travel time, as Road indices from `from` to `to` inclusive, or
   * null when `to` cannot be reached. Ties resolve to the lower Road index, so Routes are stable.
   */
  route(from: number, to: number): number[] | null {
    const key = from * 65536 + to;
    if (this.routeCache.has(key)) return this.routeCache.get(key)!;
    const cost = new Float64Array(this.roads.length).fill(Infinity);
    const previous = new Int32Array(this.roads.length).fill(-1);
    /** The pieces of ring driven between `previous[r]` and `r`, where that was a way round a roundabout. */
    const via = new Map<number, number[]>();
    const done = new Uint8Array(this.roads.length);
    cost[from] = 0;
    const travel = (r: number) => this.roads[r].length / this.roads[r].speedLimit;
    // The map is small; a linear scan for the cheapest open Road keeps tie-breaking obvious.
    for (;;) {
      let current = -1;
      for (let r = 0; r < this.roads.length; r++) {
        if (!done[r] && cost[r] < Infinity && (current === -1 || cost[r] < cost[current])) current = r;
      }
      if (current === -1 || current === to) break;
      done[current] = 1;
      // Into a roundabout: straight to each exit some lane can reach, as one Intersection.
      const ways = this.ringExits.get(current);
      if (ways) {
        for (const { exit, pieces } of ways) {
          const candidate =
            cost[current] + pieces.reduce((sum, p) => sum + travel(p), 0) + travel(exit) + INTERSECTION_COST;
          if (candidate < cost[exit]) {
            cost[exit] = candidate;
            previous[exit] = current;
            via.set(exit, pieces);
          }
        }
        continue;
      }
      for (const next of this.nextRoads[current]) {
        const road = this.roads[next];
        const node = this.nodes[road.from];
        const junctionCost =
          node.connectors.length > 0 && !this.isTaper(road.from) && road.roundabout === -1
            ? INTERSECTION_COST
            : 0;
        const candidate = cost[current] + travel(next) + junctionCost;
        if (candidate < cost[next]) {
          cost[next] = candidate;
          previous[next] = current;
          via.delete(next);
        }
      }
    }
    let result: number[] | null = null;
    if (cost[to] < Infinity) {
      result = [];
      for (let r = to; r !== -1; r = previous[r]) {
        result.unshift(r);
        const pieces = via.get(r);
        if (pieces) result.unshift(...pieces);
      }
    }
    this.routeCache.set(key, result);
    return result;
  }

  /** Whether a node is only where a Road widens for turn lanes: two arms in line. */
  isTaper(nodeIndex: number): boolean {
    return this.nodes[nodeIndex].taper;
  }

  /**
   * At a taper: the connector from this Lane straight into the turn lane of the Road beyond that
   * makes the turn onto `afterRoad`, so a driver heading there never has to change Lanes for it.
   * -1 when there is none.
   */
  branchInto(laneSegment: number, toRoad: number, afterRoad: number): number {
    const road = this.roads[toRoad];
    if (road.turnLeft > 0 && this.connectorFrom(road.laneSegments[0], afterRoad) !== -1)
      return this.branchLeft.get(laneSegment) ?? -1;
    if (road.turnRight > 0 && this.connectorFrom(road.laneSegments[road.lanes - 1], afterRoad) !== -1)
      return this.branchRight.get(laneSegment) ?? -1;
    return -1;
  }

  /**
   * Round a roundabout from `entryRoad` to `exitRoad`: the connector to take from Lane segment
   * `segment`, which is on the entry Road (`piece` 0) or on the `piece`-th piece of ring. -1 when no
   * way round the catalogue allows passes through that Lane there.
   */
  ringStep(entryRoad: number, exitRoad: number, piece: number, segment: number): number {
    for (const plan of this.ringPlansByRoute.get(entryRoad * 65536 + exitRoad) ?? []) {
      const at = piece === 0 ? plan.entrySegment : plan.segments[piece - 1];
      if (at === segment) return plan.connectors[piece];
    }
    return -1;
  }

  /** From a roundabout's entry Road: every exit Road some way round reaches, and the pieces of ring to it. */
  ringWays(entryRoad: number): readonly { exit: number; pieces: number[] }[] {
    return this.ringExits.get(entryRoad) ?? [];
  }

  /** The Lanes of a roundabout's entry Road from which some way round reaches `exitRoad`. */
  ringEntryLanes(entryRoad: number, exitRoad: number): number[] {
    const plans = this.ringPlansByRoute.get(entryRoad * 65536 + exitRoad) ?? [];
    return [...new Set(plans.map((plan) => this.segments[plan.entrySegment].lane))].sort((a, b) => a - b);
  }

  private inLine(nodeIndex: number): boolean {
    const node = this.nodes[nodeIndex];
    const far = new Set<number>();
    for (const r of node.incoming) far.add(this.roads[r].from);
    for (const r of node.outgoing) far.add(this.roads[r].to);
    if (far.size !== 2) return false;
    const [a, b] = [...far].map((f) => this.nodes[f]);
    const ax = a.x - node.x;
    const az = a.z - node.z;
    const bx = b.x - node.x;
    const bz = b.z - node.z;
    return (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) < -0.999;
  }

  private buildNodesAndRoads(scenario: ScenarioData, roadType: (id: string) => RoadTypeInfo): void {
    scenario.map.nodes.forEach((data, index) => {
      this.nodeIndex.set(data.id, index);
      this.nodes.push({
        index,
        id: data.id,
        x: data.at[0],
        z: data.at[1],
        control: data.control ?? { type: 'unmarked' },
        radius: 0,
        incoming: [],
        outgoing: [],
        connectors: [],
        taper: false,
      });
    });

    scenario.map.roads.forEach((data, index) => {
      const type = roadType(data.type);
      const from = this.nodeIndex.get(data.from)!;
      const to = this.nodeIndex.get(data.to)!;
      const a = this.nodes[from];
      const b = this.nodes[to];
      const fullLength = Math.hypot(b.x - a.x, b.z - a.z);
      const dirX = (b.x - a.x) / fullLength;
      const dirZ = (b.z - a.z) / fullLength;
      this.roadIndex.set(data.id, index);
      a.outgoing.push(index);
      b.incoming.push(index);
      this.roads.push({
        index,
        id: data.id,
        data,
        from,
        to,
        lanes: data.lanes,
        turnLeft: data.turnLanes?.left ?? 0,
        turnRight: data.turnLanes?.right ?? 0,
        laneWidth: type.laneWidth,
        speedLimit: data.speedLimit ?? type.defaultSpeedLimit,
        dirX,
        dirZ,
        rightX: -dirZ,
        rightZ: dirX,
        startX: a.x,
        startZ: a.z,
        endX: b.x,
        endZ: b.z,
        length: fullLength,
        laneSegments: [],
        majorAtEnd: false,
        roundabout: -1,
      });
    });

    for (const node of this.nodes) {
      const neighbours = new Set<number>();
      for (const r of node.incoming) neighbours.add(this.roads[r].from);
      for (const r of node.outgoing) neighbours.add(this.roads[r].to);
      if (neighbours.size <= 1) {
        node.control = { type: 'boundary' };
        continue;
      }
      node.radius = 0;
      for (const trim of this.armTrims(node).values()) node.radius = Math.max(node.radius, trim);
      const control = node.control;
      if (control.type === 'priority') {
        for (const r of node.incoming) this.roads[r].majorAtEnd = control.major.includes(this.roads[r].id);
      }
    }

    const trims = this.nodes.map((node) =>
      node.radius > 0 ? this.armTrims(node) : new Map<number, number>(),
    );
    for (const road of this.roads) {
      const a = this.nodes[road.from];
      const b = this.nodes[road.to];
      const startTrim = trims[a.index].get(road.to) ?? 0;
      const endTrim = trims[b.index].get(road.from) ?? 0;
      road.startX = a.x + road.dirX * startTrim;
      road.startZ = a.z + road.dirZ * startTrim;
      road.endX = b.x - road.dirX * endTrim;
      road.endZ = b.z - road.dirZ * endTrim;
      road.length = Math.hypot(road.endX - road.startX, road.endZ - road.startZ);
      if (road.length < 1) throw new Error(`Road "${road.id}" is too short for its Intersections`);
    }
  }

  /**
   * How far from the node centre each arm (keyed by its far node) stops. An arm that gives way
   * stops exactly at the edge of the crossing road, so its stop line (or shark teeth) is in line
   * with that edge. Other arms stop where a right turn from their kerb Lane has room. Both
   * directions of a street stop at the same distance, so their ends line up.
   */
  private armTrims(node: NetNode): Map<number, number> {
    const control = node.control;
    if (control.type === 'roundabout') {
      // Every arm stops just beyond the ring, leaving room for the entry and exit curves.
      const trims = new Map<number, number>();
      const trim = ringGeometry(control.ring).outer + ARM_GAP;
      for (const r of node.incoming) trims.set(this.roads[r].from, trim);
      for (const r of node.outgoing) trims.set(this.roads[r].to, trim);
      return trims;
    }
    // An arm is a direction out of the node; both directions of a street share it, even when one
    // of them was split for turn lanes and so ends at a different far node.
    interface Arm {
      dirX: number;
      dirZ: number;
      kerbLane: number;
      givesWay: boolean;
      far: number[];
      roads: NetRoad[];
    }
    const arms: Arm[] = [];
    const visit = (r: number, far: number) => {
      const road = this.roads[r];
      const length = Math.hypot(this.nodes[far].x - node.x, this.nodes[far].z - node.z);
      const dirX = (this.nodes[far].x - node.x) / length;
      const dirZ = (this.nodes[far].z - node.z) / length;
      let arm = arms.find((a) => a.dirX * dirX + a.dirZ * dirZ > 0.999);
      if (!arm) {
        arm = { dirX, dirZ, kerbLane: 0, givesWay: false, far: [], roads: [] };
        arms.push(arm);
      }
      if (!arm.far.includes(far)) arm.far.push(far);
      arm.roads.push(road);
      arm.kerbLane = Math.max(arm.kerbLane, (road.lanes - 0.5) * road.laneWidth);
      if (road.to === node.index && control.type === 'priority') {
        arm.givesWay = !control.major.includes(road.id);
      }
    };
    for (const r of node.incoming) visit(r, this.roads[r].from);
    for (const r of node.outgoing) visit(r, this.roads[r].to);
    const trims = new Map<number, number>();
    // Two arms in line: where a Road widens for turn lanes. The Lanes shift over along the gap.
    const taper = arms.length === 2 && arms[0].dirX * arms[1].dirX + arms[0].dirZ * arms[1].dirZ < -0.999;
    for (const arm of arms) {
      // The crossing road's edge on this arm's side: the Lanes of other arms that lie towards it.
      let crossing = 0;
      for (const other of arms) {
        if (other === arm) continue;
        for (const road of other.roads) {
          if (road.rightX * arm.dirX + road.rightZ * arm.dirZ > 0.5)
            crossing = Math.max(crossing, road.lanes * road.laneWidth);
        }
      }
      const trim = taper
        ? TAPER_LENGTH / 2
        : arm.givesWay
          ? crossing
          : Math.max(crossing, arm.kerbLane + MIN_TURN_RADIUS);
      for (const far of arm.far) trims.set(far, trim);
    }
    return trims;
  }

  private addSegment(
    segment: Omit<Segment, 'index' | 'pointStart' | 'pointCount' | 'length' | 'conflicts'>,
    points: [number, number][],
  ): number {
    const index = this.segments.length;
    const pointStart = this.xs.length;
    let length = 0;
    points.forEach(([x, z], i) => {
      if (i > 0) length += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
      this.xs.push(x);
      this.zs.push(z);
      this.along.push(length);
    });
    this.segments.push({ ...segment, index, pointStart, pointCount: points.length, length, conflicts: [] });
    return index;
  }

  private buildLanes(road: NetRoad): void {
    for (let lane = 0; lane < road.lanes; lane++) {
      const offset = (lane + 0.5) * road.laneWidth;
      road.laneSegments.push(
        this.addSegment(
          {
            kind: 'lane',
            road: road.index,
            lane,
            node: -1,
            toRoad: -1,
            fromSegment: -1,
            toSegment: -1,
            turn: null,
            speedLimit: road.speedLimit,
            radius: Infinity,
          },
          [
            [road.startX + road.rightX * offset, road.startZ + road.rightZ * offset],
            [road.endX + road.rightX * offset, road.endZ + road.rightZ * offset],
          ],
        ),
      );
    }
  }

  /**
   * Turns a roundabout node into its ring: one node per arm where the arm's Roads join the ring, a
   * piece of ring Road from each arm to the next, and the connectors every way round the catalogue
   * allows needs (src/sim/roundabout.ts). The exit leaves the ring before the arm's centre line, the
   * entry joins after it. The roundabout node keeps no Roads; it only marks the centre.
   */
  private buildRoundabout(node: NetNode): void {
    if (node.control.type !== 'roundabout') return;
    const ring = node.control.ring;
    const g = ringGeometry(ring);
    interface Arm {
      angle: number;
      far: number;
      in?: NetRoad;
      out?: NetRoad;
      /** How far either side of the arm's centre line the exit leaves and the entry joins, radians. */
      exitAngle: number;
      entryAngle: number;
      ringNode: number;
    }
    const arms: Arm[] = [];
    const armFor = (far: number) => {
      const dx = this.nodes[far].x - node.x;
      const dz = this.nodes[far].z - node.z;
      const angle = (Math.atan2(-dz, dx) + Math.PI * 2) % (Math.PI * 2);
      let arm = arms.find((a) => Math.abs(a.angle - angle) < 1e-3);
      if (!arm) {
        arm = { angle, far, exitAngle: 0, entryAngle: 0, ringNode: -1 };
        arms.push(arm);
      }
      return arm;
    };
    for (const r of node.incoming) armFor(this.roads[r].from).in ??= this.roads[r];
    for (const r of node.outgoing) armFor(this.roads[r].to).out ??= this.roads[r];
    arms.sort((a, b) => a.angle - b.angle);
    const n = arms.length;
    if (n < 2) throw new Error(`Roundabout "${node.id}" needs at least two arms`);
    const spread = (road: NetRoad | undefined) =>
      Math.asin(Math.min(0.9, ((road ? road.lanes * road.laneWidth : 0) + 1.5) / g.outer)) + 0.07;

    arms.forEach((arm, k) => {
      arm.exitAngle = arm.angle - spread(arm.out);
      arm.entryAngle = arm.angle + spread(arm.in);
      arm.ringNode = this.nodes.length;
      const id = `${node.id}~${k}`;
      this.nodeIndex.set(id, arm.ringNode);
      this.nodes.push({
        index: arm.ringNode,
        id,
        x: node.x + Math.cos(arm.angle) * g.outer,
        z: node.z - Math.sin(arm.angle) * g.outer,
        control: { type: 'ring', centre: node.index, ring },
        radius: 0,
        incoming: [],
        outgoing: [],
        connectors: [],
        taper: false,
      });
      const ringNode = this.nodes[arm.ringNode];
      if (arm.in) {
        arm.in.to = arm.ringNode;
        ringNode.incoming.push(arm.in.index);
      }
      if (arm.out) {
        arm.out.from = arm.ringNode;
        ringNode.outgoing.push(arm.out.index);
      }
    });
    node.incoming = [];
    node.outgoing = [];

    const laneRadius = (lane: number) => g.island + (lane + 0.5) * g.laneWidth;
    const at = (r: number, angle: number): [number, number] => [
      node.x + Math.cos(angle) * r,
      node.z - Math.sin(angle) * r,
    ];
    const tangent = (angle: number): [number, number] => [-Math.sin(angle), -Math.cos(angle)];

    // A piece of ring from each arm's entry to the next arm's exit.
    const pieces: NetRoad[] = arms.map((arm, k) => {
      const next = arms[(k + 1) % n];
      const start = arm.entryAngle;
      let end = next.exitAngle;
      while (end <= start) end += Math.PI * 2;
      if (end - start < 0.1) throw new Error(`Roundabout "${node.id}": arms too close together for its ring`);
      const type = (arm.in ?? arm.out ?? next.in ?? next.out)!;
      const mid = laneRadius((g.lanes - 1) / 2);
      const [sx, sz] = at(g.island, start);
      const [ex, ez] = at(g.island, end);
      const chord = Math.hypot(ex - sx, ez - sz);
      const index = this.roads.length;
      const data: RoadData = {
        id: `${node.id}~ring${k}`,
        type: type.data.type,
        from: this.nodes[arm.ringNode].id,
        to: this.nodes[next.ringNode].id,
        lanes: g.lanes,
      };
      const road: NetRoad = {
        index,
        id: data.id,
        data,
        from: arm.ringNode,
        to: next.ringNode,
        lanes: g.lanes,
        turnLeft: 0,
        turnRight: 0,
        laneWidth: g.laneWidth,
        // As fast as a brisk driver takes the curve.
        speedLimit: Math.min(type.speedLimit, Math.sqrt(3.5 * mid)),
        dirX: (ex - sx) / chord,
        dirZ: (ez - sz) / chord,
        rightX: -(ez - sz) / chord,
        rightZ: (ex - sx) / chord,
        startX: sx,
        startZ: sz,
        endX: ex,
        endZ: ez,
        length: mid * (end - start),
        laneSegments: [],
        majorAtEnd: false,
        roundabout: node.index,
      };
      this.roads.push(road);
      this.roadIndex.set(data.id, index);
      this.nodes[arm.ringNode].outgoing.push(index);
      this.nodes[next.ringNode].incoming.push(index);
      for (let lane = 0; lane < g.lanes; lane++) {
        const r = laneRadius(lane);
        const steps = Math.max(2, Math.ceil((end - start) / 0.05));
        const points: [number, number][] = [];
        for (let i = 0; i <= steps; i++) points.push(at(r, start + ((end - start) * i) / steps));
        road.laneSegments.push(
          this.addSegment(
            {
              kind: 'lane',
              road: index,
              lane,
              node: -1,
              toRoad: -1,
              fromSegment: -1,
              toSegment: -1,
              turn: null,
              speedLimit: road.speedLimit,
              radius: r,
            },
            points,
          ),
        );
      }
      return road;
    });

    const made = new Map<number, number>();
    const connect = (k: number, from: number, to: number): number => {
      const key = from * 65536 + to;
      const existing = made.get(key);
      if (existing !== undefined) return existing;
      const a = this.segments[from];
      const b = this.segments[to];
      const inRoad = this.roads[a.road];
      const outRoad = this.roads[b.road];
      const arm = arms[k];
      let points: [number, number][];
      let radius: number;
      let turn: Turn | null = null;
      if (inRoad.roundabout !== -1 && outRoad.roundabout !== -1) {
        // Round past the arm, easing from one ring lane to the other.
        const ra = laneRadius(a.lane);
        const rb = laneRadius(b.lane);
        const start = arm.exitAngle;
        let end = arm.entryAngle;
        while (end <= start) end += Math.PI * 2;
        points = [];
        const steps = Math.max(4, Math.ceil((end - start) / 0.05));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const ease = t * t * (3 - 2 * t);
          points.push(at(ra + (rb - ra) * ease, start + (end - start) * t));
        }
        radius = Math.min(ra, rb);
      } else if (inRoad.roundabout !== -1) {
        // Leaving: from the ring lane onto the exit Road.
        const [p3] = this.segmentPoints(to);
        const path = connectorPath(at(laneRadius(a.lane), arm.exitAngle), tangent(arm.exitAngle), p3, [
          outRoad.dirX,
          outRoad.dirZ,
        ]);
        points = path.points;
        radius = path.radius;
        turn = 'right';
      } else {
        // Entering: from the entry Road onto the ring lane, giving way (rules).
        const [p0] = this.segmentPoints(from).slice(-1);
        const path = connectorPath(
          p0,
          [inRoad.dirX, inRoad.dirZ],
          at(laneRadius(b.lane), arm.entryAngle),
          tangent(arm.entryAngle),
        );
        points = path.points;
        radius = path.radius;
      }
      const index = this.addSegment(
        {
          kind: 'connector',
          road: inRoad.index,
          lane: a.lane,
          node: arm.ringNode,
          toRoad: outRoad.index,
          fromSegment: from,
          toSegment: to,
          turn,
          speedLimit: Math.min(inRoad.speedLimit, outRoad.speedLimit),
          radius: Number.isFinite(radius) ? radius : laneRadius(0),
        },
        points,
      );
      this.nodes[arm.ringNode].connectors.push(index);
      made.set(key, index);
      if (!this.connectorByLaneAndRoad.has(from * 65536 + outRoad.index))
        this.connectorByLaneAndRoad.set(from * 65536 + outRoad.index, index);
      return index;
    };

    const counts: RingArm[] = arms.map((arm) => ({
      lanesIn: arm.in?.lanes ?? 0,
      lanesOut: arm.out?.lanes ?? 0,
    }));
    arms.forEach((arm, from) => {
      if (!arm.in) return;
      const ways: { exit: number; pieces: number[] }[] = [];
      for (let k = 1; k <= n; k++) {
        const target = arms[(from + k) % n];
        if (!target.out) continue;
        const stored: StoredRingPlan[] = [];
        for (const plan of ringPlans(ring, counts, from, k)) {
          const segments = plan.lanes.map((lane, p) => pieces[(from + p) % n].laneSegments[lane]);
          const entrySegment = arm.in.laneSegments[plan.entryLane];
          const connectors = [connect(from, entrySegment, segments[0])];
          for (let p = 1; p < k; p++) connectors.push(connect((from + p) % n, segments[p - 1], segments[p]));
          connectors.push(connect((from + k) % n, segments[k - 1], target.out.laneSegments[plan.exitLane]));
          stored.push({ entrySegment, segments, connectors });
        }
        if (stored.length === 0) continue;
        this.ringPlansByRoute.set(arm.in.index * 65536 + target.out.index, stored);
        ways.push({
          exit: target.out.index,
          pieces: Array.from({ length: k }, (_, p) => pieces[(from + p) % n].index),
        });
      }
      this.ringExits.set(arm.in.index, ways);
    });

    // Where the arms' Lanes cross a cycle track at grade (C1, C2), drivers keep it clear.
    const cycle = this.nodes[node.index].control;
    const scenarioCycle = cycle.type === 'roundabout' ? cycle.cycle : undefined;
    if (scenarioCycle === 'C1' || scenarioCycle === 'C2') {
      const track = g.outer + CYCLE_TRACK.offset;
      const inner = track - CYCLE_TRACK.width / 2 - KEEP_CLEAR_MARGIN;
      const outer = track + CYCLE_TRACK.width / 2 + KEEP_CLEAR_MARGIN;
      const point: PointOnSegment = { x: 0, z: 0, heading: 0 };
      for (const arm of arms)
        for (const road of [arm.in, arm.out]) {
          if (!road) continue;
          for (const segment of road.laneSegments) {
            let from = Infinity;
            let to = -Infinity;
            const length = this.segments[segment].length;
            for (let along = 0; along <= length; along += 0.25) {
              this.pointAt(segment, along, point);
              const r = Math.hypot(point.x - node.x, point.z - node.z);
              if (r < inner || r > outer) continue;
              from = Math.min(from, along);
              to = Math.max(to, along);
            }
            if (from <= to) this.keepClear.set(segment, { from, to });
          }
        }
    }
  }

  private buildConnectors(node: NetNode): void {
    if (
      node.control.type === 'boundary' ||
      node.control.type === 'ring' ||
      node.control.type === 'roundabout'
    )
      return;
    for (const inRoad of node.incoming) {
      const a = this.roads[inRoad];
      for (const outRoad of node.outgoing) {
        const b = this.roads[outRoad];
        const turn = classifyTurn(a.dirX, a.dirZ, b.dirX, b.dirZ);
        if (turn === null) continue;
        for (let lane = 0; lane < a.lanes; lane++) {
          if (!laneAllows(a, lane, turn)) continue;
          // Into a through Lane of the next Road, never its turn lanes: left into the one by the line,
          // right into the one by the kerb, straight on into the matching one.
          const through = throughLanes(b);
          const outLane =
            b.turnLeft +
            (turn === 'left'
              ? 0
              : turn === 'right'
                ? through - 1
                : Math.min(Math.max(lane - a.turnLeft, 0), through - 1));
          const fromSegment = a.laneSegments[lane];
          const toSegment = b.laneSegments[outLane];
          const [p0] = this.segmentPoints(fromSegment).slice(-1);
          const [p3] = this.segmentPoints(toSegment);
          const { points, radius } = connectorPath(p0, [a.dirX, a.dirZ], p3, [b.dirX, b.dirZ]);
          const index = this.addSegment(
            {
              kind: 'connector',
              road: inRoad,
              lane,
              node: node.index,
              toRoad: outRoad,
              fromSegment,
              toSegment,
              turn,
              speedLimit: Math.min(a.speedLimit, b.speedLimit),
              radius: turn === 'straight' ? Infinity : radius,
            },
            points,
          );
          node.connectors.push(index);
          this.connectorByLaneAndRoad.set(fromSegment * 65536 + outRoad, index);
        }
        // Where the turn lanes begin, the Lanes by the line and by the kerb also lead straight into them.
        if (node.taper && turn === 'straight') {
          if (b.turnLeft > 0) this.addBranch(node, a, b, 0, 0, this.branchLeft);
          if (b.turnRight > 0) this.addBranch(node, a, b, a.lanes - 1, b.lanes - 1, this.branchRight);
        }
      }
    }
  }

  private addBranch(
    node: NetNode,
    a: NetRoad,
    b: NetRoad,
    lane: number,
    outLane: number,
    branches: Map<number, number>,
  ): void {
    const fromSegment = a.laneSegments[lane];
    const toSegment = b.laneSegments[outLane];
    const [p0] = this.segmentPoints(fromSegment).slice(-1);
    const [p3] = this.segmentPoints(toSegment);
    const { points } = connectorPath(p0, [a.dirX, a.dirZ], p3, [b.dirX, b.dirZ]);
    const index = this.addSegment(
      {
        kind: 'connector',
        road: a.index,
        lane,
        node: node.index,
        toRoad: b.index,
        fromSegment,
        toSegment,
        turn: 'straight',
        speedLimit: Math.min(a.speedLimit, b.speedLimit),
        radius: Infinity,
      },
      points,
    );
    node.connectors.push(index);
    branches.set(fromSegment, index);
  }

  private findConflicts(node: NetNode): void {
    const list = node.connectors;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = this.segments[list[i]];
        const b = this.segments[list[j]];
        if (a.fromSegment === b.fromSegment) continue;
        const conflict =
          a.toSegment === b.toSegment ||
          polylinesCross(this.segmentPoints(a.index), this.segmentPoints(b.index));
        if (conflict) {
          a.conflicts.push(b.index);
          b.conflicts.push(a.index);
        }
      }
    }
  }
}

/** How many of a Road's Lanes are through Lanes, not turn lanes. */
export function throughLanes(road: { lanes: number; turnLeft: number; turnRight: number }): number {
  return road.lanes - road.turnLeft - road.turnRight;
}

/**
 * Which Movements a Lane may make. A turn lane only makes its turn. Through Lanes go straight on;
 * where there is no turn lane for a turn, it is made from the through Lane nearest that side
 * (the one by the line for left, the kerb one for right), or from the only through Lane.
 */
export function laneAllows(
  road: { lanes: number; turnLeft: number; turnRight: number },
  lane: number,
  turn: Turn,
): boolean {
  if (lane < road.turnLeft) return turn === 'left';
  if (lane >= road.lanes - road.turnRight) return turn === 'right';
  if (turn === 'straight') return true;
  const index = lane - road.turnLeft;
  if (turn === 'left') return road.turnLeft === 0 && index === 0;
  return road.turnRight === 0 && index === throughLanes(road) - 1;
}

/** Left, straight or right from one direction to another; null for a U-turn. */
export function classifyTurn(inX: number, inZ: number, outX: number, outZ: number): Turn | null {
  const forward = inX * outX + inZ * outZ;
  if (forward > 0.7) return 'straight';
  if (forward < -0.7) return null;
  // The right of (x, z) is (-z, x).
  return outX * -inZ + outZ * inX > 0 ? 'right' : 'left';
}

/**
 * The path of a Movement. A turn is an arc that leaves the incoming Lane and lands straight in
 * the outgoing Lane, as wide as the room on its tighter side allows, with straight run-up or run-out
 * on the other side: it never swings out past the Lane it turns into. Straight on is an S-curve.
 */
function connectorPath(
  p0: [number, number],
  dirIn: [number, number],
  p3: [number, number],
  dirOut: [number, number],
): { points: [number, number][]; radius: number } {
  const cross = dirIn[0] * dirOut[1] - dirIn[1] * dirOut[0];
  const dot = dirIn[0] * dirOut[0] + dirIn[1] * dirOut[1];
  // Where the two Lane lines meet: p0 + dirIn * along = p3 - dirOut * back.
  const dx = p3[0] - p0[0];
  const dz = p3[1] - p0[1];
  const along = Math.abs(cross) > 0.05 ? (dx * dirOut[1] - dz * dirOut[0]) / cross : -1;
  const back = Math.abs(cross) > 0.05 ? (dz * dirIn[0] - dx * dirIn[1]) / cross : -1;
  if (along <= 0 || back <= 0) {
    const reach = Math.hypot(dx, dz) * 0.45;
    const p1: [number, number] = [p0[0] + dirIn[0] * reach, p0[1] + dirIn[1] * reach];
    const p2: [number, number] = [p3[0] - dirOut[0] * reach, p3[1] - dirOut[1] * reach];
    const points: [number, number][] = [];
    for (let i = 0; i <= CONNECTOR_PIECES; i++) points.push(bezier(p0, p1, p2, p3, i / CONNECTOR_PIECES));
    return { points, radius: Infinity };
  }
  const corner: [number, number] = [p0[0] + dirIn[0] * along, p0[1] + dirIn[1] * along];
  const tangent = Math.min(along, back);
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  const radius = tangent / Math.tan(angle / 2);
  const handle = (4 / 3) * Math.tan(angle / 4) * radius;
  const start: [number, number] = [corner[0] - dirIn[0] * tangent, corner[1] - dirIn[1] * tangent];
  const end: [number, number] = [corner[0] + dirOut[0] * tangent, corner[1] + dirOut[1] * tangent];
  const c1: [number, number] = [start[0] + dirIn[0] * handle, start[1] + dirIn[1] * handle];
  const c2: [number, number] = [end[0] - dirOut[0] * handle, end[1] - dirOut[1] * handle];
  const points: [number, number][] = [];
  if (along - tangent > 0.05) points.push(p0);
  for (let i = 0; i <= CONNECTOR_PIECES; i++) points.push(bezier(start, c1, c2, end, i / CONNECTOR_PIECES));
  if (back - tangent > 0.05) points.push(p3);
  return { points, radius };
}

function bezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function polylinesCross(a: [number, number][], b: [number, number][]): boolean {
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      if (piecesCross(a[i], a[i + 1], b[j], b[j + 1])) return true;
    }
  }
  return false;
}

function piecesCross(
  p: [number, number],
  p2: [number, number],
  q: [number, number],
  q2: [number, number],
): boolean {
  const rx = p2[0] - p[0];
  const rz = p2[1] - p[1];
  const sx = q2[0] - q[0];
  const sz = q2[1] - q[1];
  const denominator = rx * sz - rz * sx;
  if (Math.abs(denominator) < 1e-9) return false;
  const t = ((q[0] - p[0]) * sz - (q[1] - p[1]) * sx) / denominator;
  const u = ((q[0] - p[0]) * rz - (q[1] - p[1]) * rx) / denominator;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}
