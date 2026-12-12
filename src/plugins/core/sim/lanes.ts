import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';
import { nextConnector, ringSpan } from './junction';

/** Within this many metres of the stop line, a driver in the wrong Lane gets urgent about it. */
export const URGENT_DISTANCE = 40;
/** Metres a driver keeps ahead and behind when squeezing in at standstill. */
const SQUEEZE_GAP = 1;
/** Sideways speed of a Lane change, metres per second, at walking pace and up. */
const SHIFT_SPEED_BASE = 0.5;
const SHIFT_SPEED_PER_SPEED = 0.12;
const SHIFT_SPEED_MAX = 1.3;
/** Seconds between deciding to change Lane and moving over: signalling first, or just a mirror check. */
const SIGNAL_FIRST = 1.5;
const MIRROR_CHECK = 0.5;

/**
 * Gets drivers into the Lane their next Movement needs (RVV art. 54: whoever changes Lane gives
 * way to the traffic in it), sets the direction indicators, and eases the sideways swerve.
 *
 * A Lane change moves the vehicle to the parallel Lane segment at the same distance, at once; the
 * sideways movement is only drawn (`laneShift`). Changes apply one by one in slot order, and a
 * segment that changed this tick takes no further changes until the next one, so two drivers
 * never claim the same gap. It keeps the segment index current itself, so no rebuild is needed.
 */
export function createLaneChangeSystem(): SimSystem {
  let touched = new Uint8Array(0);

  return {
    id: 'core.lane-change',
    update(world: SimWorld) {
      const { vehicles, travellers, network, registry, index, dt } = world;
      if (touched.length < network.segments.length) touched = new Uint8Array(network.segments.length);
      touched.fill(0);
      world.merging.fill(-1);

      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const wanted = vehicles.wantsLane[v];
        vehicles.wantsLane[v] = -1;
        const segment = network.segments[vehicles.segment[v]];
        if (segment.kind !== 'lane' || vehicles.granted[v] !== -1) continue;
        if (network.roads[segment.road].roundabout !== -1) {
          // On a ring, lane changes are connectors at the arms. With no way on from this Lane
          // (after a reroute), leave or carry on however this Lane can, and find a new way.
          if (nextConnector(world, v) === -1 && vehicles.waiting[v] > 1) rerouteFrom(world, v);
          continue;
        }
        const target = targetLane(world, v);
        if (target === -1 || target === segment.lane) continue;

        const t = vehicles.traveller[v];
        const toEnd = segment.length - vehicles.position[v];
        // Getting in lane for a turn beyond the next Intersection is never urgent here.
        const needed = nextConnector(world, v) === -1;
        const road = network.roads[segment.road];
        const step = target > segment.lane ? 1 : -1;
        const into = road.laneSegments[segment.lane + step];
        vehicles.wantsLane[v] = into;
        vehicles.wantsLaneFor[v] = wanted === into ? vehicles.wantsLaneFor[v] + dt : 0;

        const urgent = needed && toEnd < URGENT_DISTANCE;
        if (urgent) {
          const current = world.merging[into];
          if (current === -1 || vehicles.position[v] > vehicles.position[current]) world.merging[into] = v;
        }

        // Stuck at the stop line in the wrong Lane for long: give up the turn, take one this Lane
        // makes and find another way, as a driver who missed their Lane does.
        if (
          needed &&
          toEnd < 3 &&
          vehicles.speed[v] < 0.3 &&
          vehicles.wantsLaneFor[v] > travellers.patience[t] * 2
        ) {
          // Side by side at the line, each needing the other's Lane: they sort it out and swap.
          const beside = index.front[into];
          if (
            beside !== -1 &&
            !touched[segment.index] &&
            !touched[into] &&
            vehicles.wantsLane[beside] === segment.index &&
            vehicles.granted[beside] === -1 &&
            vehicles.speed[beside] < 0.3 &&
            Math.abs(vehicles.position[beside] - vehicles.position[v]) <
              registry.vehicleTypes[vehicles.type[v]].length
          ) {
            moveTo(world, v, into);
            moveTo(world, beside, segment.index);
            vehicles.laneShift[v] -= step * road.laneWidth;
            vehicles.laneShift[beside] += step * road.laneWidth;
            vehicles.wantsLane[v] = vehicles.wantsLane[beside] = -1;
            touched[segment.index] = touched[into] = 1;
            continue;
          }
          const intoRing = network.roads[nextRoadOf(world, v)].roundabout !== -1;
          if (intoRing ? rerouteRound(world, v) : rerouteFrom(world, v)) {
            vehicles.wantsLane[v] = -1;
            continue;
          }
        }

        const length = registry.vehicleTypes[vehicles.type[v]].length;
        if (vehicles.position[v] < length) continue; // Body still on the Intersection behind.
        if (vehicles.wantsLaneFor[v] < (travellers.signals[t] ? SIGNAL_FIRST : MIRROR_CHECK)) continue;
        if (touched[segment.index] || touched[into]) continue;
        if (!gapFits(world, v, into, urgent)) continue;

        moveTo(world, v, into);
        vehicles.laneShift[v] -= step * road.laneWidth;
        touched[segment.index] = touched[into] = 1;
      }

      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const shift = vehicles.laneShift[v];
        if (shift !== 0) {
          const rate = Math.min(
            SHIFT_SPEED_MAX,
            SHIFT_SPEED_BASE + SHIFT_SPEED_PER_SPEED * vehicles.speed[v],
          );
          const easing = rate * dt;
          vehicles.laneShift[v] = Math.abs(shift) <= easing ? 0 : shift - Math.sign(shift) * easing;
        }
        vehicles.indicator[v] = indicatorFor(world, v);
      }
    },
  };
}

/**
 * The Lane index the vehicle should be in now: one that allows its next Movement, the nearest such
 * Lane unless it is already in one, and within its `laneChangeLead` of the turn after that, the one
 * that leads into the right Lane for that turn too. -1 when it has no next Movement, or when even
 * the next turn is further away than this driver plans ahead.
 */
export function targetLane(world: SimWorld, v: number): number {
  const { vehicles, travellers, network } = world;
  const segment = network.segments[vehicles.segment[v]];
  if (segment.kind !== 'lane') return -1;
  const t = vehicles.traveller[v];
  const step = vehicles.routeStep[v];
  if (step >= travellers.routeLength(t) - 1) return -1;
  const toRoad = travellers.routeRoad(t, step + 1);
  const road = network.roads[segment.road];
  const lead = travellers.laneChangeLead[t];
  const toEnd = segment.length - vehicles.position[v];
  const next = network.roads[toRoad];
  if (next.roundabout !== -1) {
    // Into a roundabout: a Lane some way round to the exit starts from (D-1, T-2).
    const lanes = ringLanes(world, t, step, road.index);
    if (lanes.length > 0) {
      if (lanes.includes(segment.lane)) return segment.lane;
      if (toEnd > Math.max(lead, URGENT_DISTANCE)) return -1;
      return lanes.reduce((a, b) => (Math.abs(b - segment.lane) < Math.abs(a - segment.lane) ? b : a));
    }
  }
  // The turn after this one, if this driver already plans for it: a Lane that leads into it. Where
  // turn lanes begin everyone sees them coming, and lines up to drive straight into theirs.
  const tapers = network.nodes[road.to].taper;
  if (
    step + 2 < travellers.routeLength(t) &&
    (toEnd + next.length <= lead || (tapers && toEnd <= Math.max(lead, URGENT_DISTANCE)))
  ) {
    const afterRoad = travellers.routeRoad(t, step + 2);
    // The Lane that lands nearest a Lane for that turn: in it, or as few changes from it as can be.
    let best = -1;
    let bestMiss = Infinity;
    for (let k = 0; k < road.lanes; k++) {
      const into = network.connectorFrom(road.laneSegments[k], toRoad);
      if (into === -1) continue;
      const branch = tapers ? network.branchInto(road.laneSegments[k], toRoad, afterRoad) : -1;
      const connector = branch === -1 ? into : branch;
      const landsIn = network.segments[network.segments[connector].toSegment].lane;
      let miss = Infinity;
      for (let j = 0; j < next.lanes; j++) {
        if (linedUp(world, t, next.laneSegments[j], step + 1)) miss = Math.min(miss, Math.abs(j - landsIn));
      }
      if (
        miss < bestMiss ||
        (miss === bestMiss && Math.abs(k - segment.lane) < Math.abs(best - segment.lane))
      ) {
        best = k;
        bestMiss = miss;
      }
    }
    if (best !== -1 && bestMiss < Infinity) return best;
  }
  if (network.connectorFrom(vehicles.segment[v], toRoad) !== -1) return segment.lane;
  if (toEnd > lead) return -1;
  let best = -1;
  for (let k = 0; k < road.lanes; k++) {
    if (network.connectorFrom(road.laneSegments[k], toRoad) === -1) continue;
    if (best === -1 || Math.abs(k - segment.lane) < Math.abs(best - segment.lane)) best = k;
  }
  return best;
}

/**
 * Whether a Lane on the Road at `step` of the Route makes the Movement after it, and, where turn
 * lanes begin at its end, lines up with the Lane for the turn beyond: straight into its turn lane,
 * or into a through Lane that makes that turn.
 */
function linedUp(world: SimWorld, t: number, laneSegment: number, step: number): boolean {
  const { travellers, network } = world;
  const length = travellers.routeLength(t);
  if (step >= length - 1) return true;
  const toRoad = travellers.routeRoad(t, step + 1);
  const road = network.roads[network.segments[laneSegment].road];
  if (network.roads[toRoad].roundabout !== -1 && road.roundabout === -1) {
    const lanes = ringLanes(world, t, step, road.index);
    if (lanes.length > 0) return lanes.includes(network.segments[laneSegment].lane);
  }
  const connector = network.connectorFrom(laneSegment, toRoad);
  if (connector === -1) return false;
  if (!network.nodes[road.to].taper || step + 2 >= length) return true;
  const afterRoad = travellers.routeRoad(t, step + 2);
  if (network.branchInto(laneSegment, toRoad, afterRoad) !== -1) return true;
  return network.connectorFrom(network.segments[connector].toSegment, afterRoad) !== -1;
}

/**
 * Changes the Route to start with a Movement the vehicle's own Lane makes, then the fastest way
 * from there to the same destination. False when no such way exists.
 */
function rerouteFrom(world: SimWorld, v: number): boolean {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  const destination = travellers.routeRoad(t, travellers.routeLength(t) - 1);
  let best: number[] | null = null;
  for (const connector of network.connectorsFrom[vehicles.segment[v]]) {
    const onward = network.route(network.segments[connector].toRoad, destination);
    if (onward && (!best || onward.length < best.length)) best = onward;
  }
  if (!best) return false;
  travellers.reroute(t, vehicles.routeStep[v], best);
  return true;
}

/** The Lanes of `road`, at `step` of the Route, from which a way round the roundabout ahead starts. */
function ringLanes(world: SimWorld, t: number, step: number, road: number): number[] {
  const span = ringSpan(world, t, step);
  if (!span) return [];
  return world.network.ringEntryLanes(road, world.travellers.routeRoad(t, span.exit));
}

/**
 * Before a roundabout: changes the Route to go round the way the vehicle's own Lane can, to the
 * exit with the shortest way on from there to the same destination. False when there is none.
 */
function rerouteRound(world: SimWorld, v: number): boolean {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  const segment = network.segments[vehicles.segment[v]];
  const destination = travellers.routeRoad(t, travellers.routeLength(t) - 1);
  let best: number[] | null = null;
  for (const { exit, pieces } of network.ringWays(segment.road)) {
    if (!network.ringEntryLanes(segment.road, exit).includes(segment.lane)) continue;
    const onward = network.route(exit, destination);
    if (onward && (!best || pieces.length + onward.length < best.length)) best = [...pieces, ...onward];
  }
  if (!best) return false;
  travellers.reroute(t, vehicles.routeStep[v], best);
  return true;
}

/** The Road after the vehicle's current one on its Route; -1 at the end of it. */
function nextRoadOf(world: SimWorld, v: number): number {
  const { vehicles, travellers } = world;
  const t = vehicles.traveller[v];
  const step = vehicles.routeStep[v];
  return step < travellers.routeLength(t) - 1 ? travellers.routeRoad(t, step + 1) : -1;
}

/** The connector the vehicle will take next, from the Lane it is heading for; -1 when none. */
export function plannedConnector(world: SimWorld, v: number): number {
  const direct = nextConnector(world, v);
  if (direct !== -1) return direct;
  const { vehicles, network } = world;
  const toRoad = nextRoadOf(world, v);
  if (toRoad === -1 || network.segments[vehicles.segment[v]].kind !== 'lane') return -1;
  const road = network.roads[network.segments[vehicles.segment[v]].road];
  const target = targetLane(world, v);
  if (target !== -1) return network.connectorFrom(road.laneSegments[target], toRoad);
  // Not moving over yet: any Lane that makes the turn tells how sharp it is.
  for (const lane of road.laneSegments) {
    const connector = network.connectorFrom(lane, toRoad);
    if (connector !== -1) return connector;
  }
  return -1;
}

/** Whether the vehicle fits into the next Lane between the vehicles there, with gaps it accepts. */
function gapFits(world: SimWorld, v: number, into: number, urgent: boolean): boolean {
  const { vehicles, travellers, registry, index } = world;
  const t = vehicles.traveller[v];
  const front = vehicles.position[v];
  const rear = front - registry.vehicleTypes[vehicles.type[v]].length;
  const speed = vehicles.speed[v];
  // In a hurry, drivers take about half the gap they would like.
  const gapTime = travellers.laneChangeGap[t] * (urgent ? 0.4 : 1);

  // Walk the Lane from its tail forwards: the last vehicle behind our front, then the first ahead.
  for (let other = index.tail[into]; other !== -1; other = index.leader[other]) {
    const otherFront = vehicles.position[other];
    const otherRear = otherFront - registry.vehicleTypes[vehicles.type[other]].length;
    const otherSpeed = vehicles.speed[other];
    if (otherFront <= front) {
      const gap = rear - otherFront;
      const needed = SQUEEZE_GAP + otherSpeed * gapTime * 0.5 + Math.max(0, otherSpeed - speed) * gapTime;
      if (gap < needed) return false;
    } else {
      const gap = otherRear - front;
      const needed = SQUEEZE_GAP + speed * gapTime * 0.5 + Math.max(0, speed - otherSpeed) * gapTime;
      return gap >= needed;
    }
  }
  return true;
}

/** Moves a vehicle to the parallel Lane segment, keeping the segment index consistent. */
function moveTo(world: SimWorld, v: number, into: number): void {
  const { vehicles, index } = world;
  const from = vehicles.segment[v];

  // Unlink from the old Lane.
  let follower = -1;
  for (let other = index.tail[from]; other !== -1 && other !== v; other = index.leader[other])
    follower = other;
  if (follower !== -1) index.leader[follower] = index.leader[v];
  else index.tail[from] = index.leader[v];
  if (index.front[from] === v) index.front[from] = follower;

  // Link into the new Lane between the vehicle behind and the one ahead.
  let behind = -1;
  let ahead = index.tail[into];
  while (ahead !== -1 && vehicles.position[ahead] <= vehicles.position[v]) {
    behind = ahead;
    ahead = index.leader[ahead];
  }
  index.leader[v] = ahead;
  if (behind !== -1) index.leader[behind] = v;
  else index.tail[into] = v;
  if (ahead === -1) index.front[into] = v;

  vehicles.segment[v] = into;
  vehicles.previous[v] = -1;
}

/** Which way the driver signals, if they signal at all. */
function indicatorFor(world: SimWorld, v: number): number {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  if (!travellers.signals[t]) return 0;
  // Still swerving: the shift points back to where the vehicle came from.
  if (Math.abs(vehicles.laneShift[v]) > 0.3) return vehicles.laneShift[v] < 0 ? 1 : -1;
  const segment = network.segments[vehicles.segment[v]];
  if (vehicles.wantsLane[v] !== -1)
    return network.segments[vehicles.wantsLane[v]].lane > segment.lane ? 1 : -1;
  if (segment.kind === 'connector') return turnSignal(segment.turn);
  const upcoming = nextConnector(world, v);
  if (upcoming === -1 || segment.length - vehicles.position[v] > travellers.signalLead[t]) return 0;
  return turnSignal(network.segments[upcoming].turn);
}

function turnSignal(turn: string | null): number {
  return turn === 'left' ? -1 : turn === 'right' ? 1 : 0;
}
