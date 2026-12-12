import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';
import { nextConnector } from './junction';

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
      const { vehicles, travellers, network, registry, dt } = world;
      if (touched.length < network.segments.length) touched = new Uint8Array(network.segments.length);
      touched.fill(0);
      world.merging.fill(-1);

      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const wanted = vehicles.wantsLane[v];
        vehicles.wantsLane[v] = -1;
        const segment = network.segments[vehicles.segment[v]];
        if (segment.kind !== 'lane' || vehicles.granted[v] !== -1) continue;
        const target = targetLane(world, v);
        if (target === -1 || target === segment.lane) continue;

        const t = vehicles.traveller[v];
        const toEnd = segment.length - vehicles.position[v];
        if (toEnd > travellers.laneChangeLead[t]) continue;
        const road = network.roads[segment.road];
        const step = target > segment.lane ? 1 : -1;
        const into = road.laneSegments[segment.lane + step];
        vehicles.wantsLane[v] = into;
        vehicles.wantsLaneFor[v] = wanted === into ? vehicles.wantsLaneFor[v] + dt : 0;

        const urgent = toEnd < URGENT_DISTANCE;
        if (urgent) {
          const current = world.merging[into];
          if (current === -1 || vehicles.position[v] > vehicles.position[current]) world.merging[into] = v;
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
 * The Lane index the vehicle should be in for its next Movement: its own Lane if that allows the
 * Movement, else the nearest one that does; -1 when it has no next Movement.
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
  let best = -1;
  for (let k = 0; k < road.lanes; k++) {
    if (network.connectorFrom(road.laneSegments[k], toRoad) === -1) continue;
    if (best === -1 || Math.abs(k - segment.lane) < Math.abs(best - segment.lane)) best = k;
  }
  return best;
}

/** The connector the vehicle will take next, from the Lane it is heading for; -1 when none. */
export function plannedConnector(world: SimWorld, v: number): number {
  const direct = nextConnector(world, v);
  if (direct !== -1) return direct;
  const target = targetLane(world, v);
  if (target === -1) return -1;
  const { vehicles, travellers, network } = world;
  const road = network.roads[network.segments[vehicles.segment[v]].road];
  const t = vehicles.traveller[v];
  return network.connectorFrom(road.laneSegments[target], travellers.routeRoad(t, vehicles.routeStep[v] + 1));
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
