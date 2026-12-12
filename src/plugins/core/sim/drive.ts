import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';
import {
  aheadAlongside,
  decisionDistance,
  nextConnector,
  occupantBlocks,
  rearOf,
  reservedLength,
} from './junction';
import { plannedConnector } from './lanes';

/** Hardest braking any vehicle can do, metres per second squared. */
const MAX_DECELERATION = 9;
/**
 * Speed at the stop line, metres per second, for a driver who may have to give way: slow enough
 * to look both ways and still stop. Drivers with right of way keep their speed.
 */
export const LOOKOUT_SPEED = 4.5;
/** Metres a courteous driver must still have before the merger's rear to hold back for them. */
const MERGE_ROOM = 2.5;
/** How far ahead a driver looks for slow connectors and vehicles, metres. */
const LOOK_AHEAD = 120;

/**
 * Car following with the Intelligent Driver Model: each vehicle speeds up towards its desired
 * speed and brakes to keep its Driver profile's gap to whatever is ahead: a vehicle, possibly on
 * the next segment, or the stop line when it has no grant yet.
 *
 * All accelerations are computed from the previous tick's state before any vehicle moves, so
 * the result does not depend on the order vehicles are processed in.
 */
/** How fast this driver takes a connector: as fast as the sideways pull they accept allows. */
export function cornerSpeed(world: SimWorld, t: number, connector: number): number {
  return Math.sqrt(world.travellers.turnGrip[t] * world.network.segments[connector].radius);
}

export function createDriveSystem(): SimSystem {
  let accelerations = new Float64Array(0);

  return {
    id: 'core.drive',
    update(world: SimWorld) {
      const { vehicles, travellers, network, registry, dt } = world;
      if (accelerations.length < vehicles.capacity) accelerations = new Float64Array(vehicles.capacity);

      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const t = vehicles.traveller[v];
        const type = registry.vehicleTypes[vehicles.type[v]];
        const segment = network.segments[vehicles.segment[v]];
        const speed = vehicles.speed[v];
        const maxAcc = travellers.maxAcceleration[t];
        const comfort = travellers.comfortableDeceleration[t];
        const toEnd = segment.length - vehicles.position[v];

        let desired = Math.min(type.maxSpeed, segment.speedLimit * travellers.speedFactor[t]);
        if (segment.kind === 'connector') desired = Math.min(desired, cornerSpeed(world, t, segment.index));
        const upcoming = segment.kind === 'lane' ? nextConnector(world, v) : -1;
        // Plan the speed for the Movement ahead, even before getting into the Lane for it.
        const planned = segment.kind === 'lane' ? plannedConnector(world, v) : -1;
        if (planned !== -1) {
          // Slow for a tight turn, and approach with caution where we may have to give way.
          let entrySpeed = network.segments[planned].speedLimit * travellers.speedFactor[t];
          if (world.givesWay[planned])
            entrySpeed = Math.min(entrySpeed, LOOKOUT_SPEED * travellers.speedFactor[t]);
          entrySpeed = Math.min(entrySpeed, cornerSpeed(world, t, planned));
          desired = Math.min(desired, Math.sqrt(entrySpeed * entrySpeed + 2 * comfort * toEnd));
        }

        let acc = maxAcc * (1 - (speed / desired) ** 4);
        let [gap, leaderSpeed] = gapAhead(world, v, upcoming);
        // A courteous driver holds back for someone in the next Lane who must get in soon.
        const merger = segment.kind === 'lane' && travellers.courtesy[t] ? world.merging[segment.index] : -1;
        if (merger !== -1 && merger !== v) {
          const mergerGap = rearOf(world, merger) - vehicles.position[v];
          // Only while there is still room to leave a gap: once alongside, driving on lets them in behind.
          if (mergerGap > MERGE_ROOM && mergerGap < 30 && mergerGap < gap) {
            gap = mergerGap;
            leaderSpeed = vehicles.speed[merger];
          }
        }
        if (gap < LOOK_AHEAD) {
          const closing = speed - leaderSpeed;
          const wanted =
            travellers.minGap[t] +
            Math.max(
              0,
              speed * travellers.timeHeadway[t] + (speed * closing) / (2 * Math.sqrt(maxAcc * comfort)),
            );
          acc -= maxAcc * (wanted / Math.max(gap, 0.1)) ** 2;
        }
        accelerations[v] = Math.max(-MAX_DECELERATION, Math.min(maxAcc, acc));
      }

      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const speed = vehicles.speed[v];
        const newSpeed = Math.max(0, speed + accelerations[v] * dt);
        vehicles.position[v] += ((speed + newSpeed) / 2) * dt;
        vehicles.speed[v] = newSpeed;
        vehicles.acceleration[v] = (newSpeed - speed) / dt;
        advanceSegments(world, v);
      }
    },
  };
}

/** Distance to, and speed of, whatever this vehicle must not run into. */
function gapAhead(world: SimWorld, v: number, upcoming: number): [number, number] {
  const { vehicles, travellers, network, index } = world;
  const leader = index.leader[v];
  if (leader !== -1) return [rearOf(world, leader) - vehicles.position[v], vehicles.speed[leader]];

  const segment = network.segments[vehicles.segment[v]];
  const toEnd = segment.length - vehicles.position[v];
  let gap = Infinity;
  let leaderSpeed = 0;

  if (segment.kind === 'lane') {
    if (vehicles.routeStep[v] >= travellers.routeLength(vehicles.traveller[v]) - 1) return [Infinity, 0];
    // A vehicle that just turned off this Lane may still stick out over the stop line.
    for (const connector of network.connectorsFrom[segment.index]) {
      const tail = index.tail[connector];
      if (tail !== -1 && rearOf(world, tail) < 0 && toEnd + rearOf(world, tail) < gap) {
        gap = toEnd + rearOf(world, tail);
        leaderSpeed = vehicles.speed[tail];
      }
    }
    const granted = vehicles.granted[v];
    if (granted === -1 || granted !== upcoming) {
      // Refused (or not yet asked): within deciding distance the stop line is a wall.
      if (toEnd <= decisionDistance(world, v) && toEnd < gap) return [toEnd, 0];
      return [gap, leaderSpeed];
    }
    // Granted, but someone is on a crossing connector after all: wait at the stop line.
    if (conflictBlocks(world, granted, toEnd) && toEnd <= decisionDistance(world, v) && toEnd < gap)
      return [toEnd, 0];
    // Round a ring, slot in behind whoever is ahead alongside.
    const alongside = aheadAlongside(world, granted, 0);
    if (alongside) [gap, leaderSpeed] = minGap([gap, leaderSpeed], [toEnd + alongside[0], alongside[1]]);
    const onConnector = index.tail[granted];
    if (onConnector !== -1)
      return minGap([gap, leaderSpeed], [toEnd + rearOf(world, onConnector), vehicles.speed[onConnector]]);
    const out = network.segments[granted].toSegment;
    const onOut = index.tail[out];
    if (onOut === -1) return [gap, leaderSpeed];
    return minGap(
      [gap, leaderSpeed],
      [toEnd + network.segments[granted].length + rearOf(world, onOut), vehicles.speed[onOut]],
    );
  }

  const onOut = index.tail[segment.toSegment];
  if (onOut !== -1) [gap, leaderSpeed] = [toEnd + rearOf(world, onOut), vehicles.speed[onOut]];
  const alongside = aheadAlongside(world, segment.index, vehicles.position[v]);
  if (alongside)
    [gap, leaderSpeed] = minGap([gap, leaderSpeed], [alongside[0] - vehicles.position[v], alongside[1]]);
  return [gap, leaderSpeed];
}

/** Whether someone on a crossing connector keeps a vehicle `toLine` metres before it from going on. */
function conflictBlocks(world: SimWorld, connector: number, toLine: number): boolean {
  for (const other of world.network.segments[connector].conflicts)
    if (world.occupants[other] > 0 && occupantBlocks(world, connector, other, toLine)) return true;
  return false;
}

function minGap(a: [number, number], b: [number, number]): [number, number] {
  return a[0] <= b[0] ? a : b;
}

/** Moves a vehicle onto the next segment(s) when it drives past the end of its current one. */
function advanceSegments(world: SimWorld, v: number): void {
  const { vehicles, travellers, network } = world;
  for (;;) {
    const segment = network.segments[vehicles.segment[v]];
    if (vehicles.position[v] < segment.length) return;
    if (segment.kind === 'lane') {
      if (vehicles.routeStep[v] >= travellers.routeLength(vehicles.traveller[v]) - 1) {
        vehicles.finished[v] = 1;
        return;
      }
      const granted = vehicles.granted[v];
      if (granted === -1 || conflictBlocks(world, granted, 0)) {
        // Never cross a stop line without a grant, or into a vehicle on a crossing connector.
        vehicles.position[v] = segment.length;
        vehicles.speed[v] = 0;
        return;
      }
      vehicles.position[v] -= segment.length;
      vehicles.previous[v] = segment.index;
      vehicles.segment[v] = granted;
      world.occupants[granted]++;
    } else {
      world.reservations[segment.index]--;
      world.occupants[segment.index]--;
      world.incoming[segment.toSegment] -= reservedLength(world, v);
      vehicles.granted[v] = -1;
      vehicles.routeStep[v]++;
      vehicles.position[v] -= segment.length;
      vehicles.previous[v] = segment.index;
      vehicles.segment[v] = segment.toSegment;
    }
  }
}
