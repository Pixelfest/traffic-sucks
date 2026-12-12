import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Vehicles at or below this speed count as standing still, metres per second. */
const STANDING = 0.5;
/** Vehicles with priority further away than this are ignored, metres. */
const PRIORITY_HORIZON = 150;
/** Seconds a driver wants between clearing a connector and a granted vehicle reaching a crossing one. */
const CLEARING_MARGIN = 1.5;
/**
 * Free space beyond a vehicle's length needed on the Lane after an Intersection, metres. The same
 * for everyone, so when a queue creeps forward the longest-waiting driver gets the space, not the
 * one who happens to accept the smallest gap.
 */
const ROOM_MARGIN = 2;
/**
 * Round a ring everyone drives the same way: a driver changing lane or leaving from the inner lane
 * slots in behind a car alongside instead of waiting for it to be gone. They need this many metres
 * behind its rear, as it would be on their own path.
 */
const FOLLOW_ROOM = 3;
/** Seconds of space a driver merging round a ring wants before ring traffic keeping its lane. */
const RING_MERGE_GAP = 1.5;
/** Seconds ahead a driver leaving a ring counts on the car in the exit driving on. */
const EXIT_ANTICIPATION = 2;

/**
 * Hands out Intersection grants (docs/adr/0004). The front vehicle of each Lane decides, once it
 * is close to the stop line, whether it may take its next connector. Vehicles that have waited
 * longest decide first; each grant applies at once, so later decisions in the same tick see it.
 */
export function createJunctionSystem(): SimSystem {
  const candidates: number[] = [];

  return {
    id: 'core.junction',
    update(world: SimWorld) {
      const { vehicles, travellers, network, index, dt } = world;
      candidates.length = 0;
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v] || vehicles.granted[v] !== -1) continue;
        const segment = network.segments[vehicles.segment[v]];
        if (segment.kind !== 'lane' || index.front[segment.index] !== v) continue;
        const t = vehicles.traveller[v];
        if (vehicles.routeStep[v] >= travellers.routeLength(t) - 1) continue;
        if (segment.length - vehicles.position[v] > decisionDistance(world, v)) continue;
        candidates.push(v);
      }
      candidates.sort(
        (a, b) => vehicles.waiting[b] - vehicles.waiting[a] || vehicles.traveller[a] - vehicles.traveller[b],
      );

      for (const v of candidates) {
        const connector = nextConnector(world, v);
        if (connector !== -1 && mayEnter(world, v, connector)) {
          vehicles.granted[v] = connector;
          vehicles.waiting[v] = 0;
          world.reservations[connector]++;
          world.incoming[network.segments[connector].toSegment] += reservedLength(world, v);
        } else if (vehicles.speed[v] <= STANDING) {
          vehicles.waiting[v] += dt;
        }
      }
    },
  };
}

/**
 * How far before the stop line a driver decides whether to go. Far enough to still stop
 * comfortably, so a driver who may go never brakes for an empty Intersection, and one who may not
 * starts braking only then.
 */
export function decisionDistance(world: SimWorld, v: number): number {
  const speed = world.vehicles.speed[v];
  const comfort = world.travellers.comfortableDeceleration[world.vehicles.traveller[v]];
  return (speed * speed) / (2 * comfort) + speed + 10;
}

/** Space a granted vehicle claims on the Lane after its connector until it gets there, metres. */
export function reservedLength(world: SimWorld, v: number): number {
  return world.registry.vehicleTypes[world.vehicles.type[v]].length + ROOM_MARGIN;
}

/** The connector a vehicle on a Lane needs next on its Route, or -1. */
export function nextConnector(world: SimWorld, v: number): number {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  const step = vehicles.routeStep[v];
  const length = travellers.routeLength(t);
  if (step >= length - 1) return -1;
  const toRoad = travellers.routeRoad(t, step + 1);
  if (network.roads[toRoad].roundabout !== -1) return ringConnector(world, v);
  const fromRoad = network.roads[network.segments[vehicles.segment[v]].road];
  if (fromRoad.roundabout !== -1) {
    // Leaving the ring.
    const exit = ringConnector(world, v);
    if (exit !== -1) return exit;
  }
  const connector = network.connectorFrom(vehicles.segment[v], toRoad);
  if (connector === -1 || step + 2 >= length) return connector;
  // Where turn lanes begin, the one for the turn after goes straight into its turn lane.
  const branch = network.branchInto(vehicles.segment[v], toRoad, travellers.routeRoad(t, step + 2));
  return branch === -1 ? connector : branch;
}

/**
 * The steps of a Route around the roundabout ahead of or under a vehicle: the step of the Road it
 * entered by and of the Road it will leave by. Null when the Route does not both enter and leave.
 */
export function ringSpan(world: SimWorld, t: number, step: number): { entry: number; exit: number } | null {
  const { travellers, network } = world;
  const length = travellers.routeLength(t);
  let entry = step;
  while (entry >= 0 && network.roads[travellers.routeRoad(t, entry)].roundabout !== -1) entry--;
  let exit = step + 1;
  while (exit < length && network.roads[travellers.routeRoad(t, exit)].roundabout !== -1) exit++;
  if (entry < 0 || exit >= length) return null;
  return { entry, exit };
}

/**
 * Round a roundabout, the connector the driver's way round takes from the Lane it is in
 * (src/sim/roundabout.ts). Off every way round it waits at the entry to change Lane (or, losing
 * patience, takes a way round its own Lane makes: lanes.ts); on the ring it keeps to its Lane.
 */
function ringConnector(world: SimWorld, v: number): number {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  const step = vehicles.routeStep[v];
  const segment = vehicles.segment[v];
  const toRoad = travellers.routeRoad(t, step + 1);
  const span = ringSpan(world, t, step);
  if (span) {
    const planned = network.ringStep(
      travellers.routeRoad(t, span.entry),
      travellers.routeRoad(t, span.exit),
      step - span.entry,
      segment,
    );
    if (planned !== -1) return planned;
  }
  // On the ring after a reroute: carry on in this Lane where it can. At the entry: wait in lane.
  if (network.roads[network.segments[segment].road].roundabout !== -1)
    return network.connectorFrom(segment, toRoad);
  return -1;
}

/**
 * The nearest vehicle that will drive onto connector `other`: the front one on the Lane before it,
 * or on a ring, one still on a connector leading onto that Lane. With its distance to the stop line.
 */
function rivalFor(world: SimWorld, other: number): { rival: number; distance: number } | null {
  const { vehicles, network, index } = world;
  const from = network.segments[other].fromSegment;
  const rival = index.front[from];
  if (rival !== -1) {
    if (vehicles.granted[rival] !== -1 || nextConnector(world, rival) !== other) return null;
    return { rival, distance: network.segments[from].length - vehicles.position[rival] };
  }
  if (network.roads[network.segments[from].road].roundabout === -1) return null;
  let best: { rival: number; distance: number } | null = null;
  for (const before of network.connectorsInto[from]) {
    const onIt = index.front[before];
    if (onIt === -1) continue;
    const distance =
      network.segments[before].length - vehicles.position[onIt] + network.segments[from].length;
    if (!best || distance < best.distance) best = { rival: onIt, distance };
  }
  return best;
}

function mayEnter(world: SimWorld, v: number, connector: number): boolean {
  const { vehicles, travellers, network, index, registry } = world;
  const own = network.segments[connector];
  const t = vehicles.traveller[v];

  const ownDistance = network.segments[vehicles.segment[v]].length - vehicles.position[v];
  const ownArrivesIn = ownDistance / Math.max(vehicles.speed[v], STANDING);

  // Nobody may be on a crossing or merging connector. Someone granted one but still approaching
  // only blocks this vehicle if it could not clear the Intersection before they get there.
  const ownClearsIn = ownArrivesIn + crossingTime(world, v, own.length);
  for (const other of own.conflicts) {
    if (world.reservations[other] === 0) continue;
    if (world.occupants[other] > 0 && occupantBlocks(world, connector, other, ownDistance)) return false;
    // Only someone on it, and far enough ahead to follow: no one else is coming.
    if (world.reservations[other] <= world.occupants[other]) continue;
    const rival = index.front[network.segments[other].fromSegment];
    if (rival === -1 || vehicles.granted[rival] !== other) return false;
    const rivalArrivesIn =
      (network.segments[vehicles.segment[rival]].length - vehicles.position[rival]) /
      Math.max(vehicles.speed[rival], STANDING);
    if (rivalArrivesIn < ownClearsIn + CLEARING_MARGIN) return false;
  }

  // Do not enter unless the Lane beyond has room, so the Intersection never gets blocked. Round a
  // ring, keep going and queue on the connector if need be: waiting on the ring for room on the ring
  // could lock it. Entering a ring needs room for one more, so entries never fill it up.
  const fromRing = network.roads[own.road].roundabout !== -1;
  const toRing = network.roads[own.toRoad].roundabout !== -1;
  if (!(fromRing && toRing)) {
    const out = own.toSegment;
    const tail = index.tail[out];
    let rear =
      tail === -1
        ? network.segments[out].length
        : vehicles.position[tail] - registry.vehicleTypes[vehicles.type[tail]].length;
    // Leaving a ring, a driver counts on the car just into the exit driving on, as people do.
    if (fromRing && tail !== -1) rear += vehicles.speed[tail] * Math.min(ownArrivesIn, EXIT_ANTICIPATION);
    const ownLength = registry.vehicleTypes[vehicles.type[v]].length;
    const needed = (ownLength + ROOM_MARGIN) * (toRing ? 2 : 1);
    // An empty short piece of ring is room enough; allow for rounding left in `incoming`.
    if (rear - world.incoming[out] < Math.min(needed, network.segments[out].length) - 1e-6) return false;
  }

  // Give way to Vehicles with priority that will reach the Intersection too soon after this one.
  const yields = world.yieldsTo[connector];
  for (let k = 0; k < own.conflicts.length; k++) {
    if (!yields[k]) continue;
    const found = rivalFor(world, own.conflicts[k]);
    if (!found) continue;
    const { rival, distance } = found;
    if (distance > PRIORITY_HORIZON) continue;
    const arrivesIn = distance / Math.max(vehicles.speed[rival], STANDING);
    // Merging with traffic going the same way round needs less than a gap in crossing traffic.
    const gap =
      fromRing && sameWayRound(world, own.conflicts[k]) ? RING_MERGE_GAP : travellers.gapAcceptance[t];
    if (arrivesIn - ownArrivesIn >= gap) continue;
    // A patient driver eventually goes when the other one is also just standing there.
    if (vehicles.waiting[v] > travellers.patience[t] && vehicles.speed[rival] <= STANDING) continue;
    return false;
  }
  return true;
}

/** Rear position of a vehicle on its own segment (negative while its body is still on the previous one). */
export function rearOf(world: SimWorld, v: number): number {
  return world.vehicles.position[v] - world.registry.vehicleTypes[world.vehicles.type[v]].length;
}

/** Whether a connector starts on a ring, so the traffic on it drives round the same way. */
function sameWayRound(world: SimWorld, connector: number): boolean {
  const { network } = world;
  return network.roads[network.segments[connector].road].roundabout !== -1;
}

/**
 * Whether the vehicles on connector `other` keep a vehicle `toLine` metres before the start of
 * `connector` from driving onto it. Anywhere but round a ring, anyone on a crossing connector does.
 * Round a ring, the last one on it does only while it is not yet far enough ahead to follow.
 */
export function occupantBlocks(world: SimWorld, connector: number, other: number, toLine: number): boolean {
  if (!sameWayRound(world, connector) || !sameWayRound(world, other)) return true;
  const tail = world.index.tail[other];
  return tail === -1 || toLine + rearOf(world, tail) < FOLLOW_ROOM;
}

/**
 * The nearest vehicle ahead on a connector crossing `connector` round a ring, as it would be on
 * this vehicle's own path: its rear's distance from the connector's start, and its speed. Null
 * when there is none, or not round a ring.
 */
export function aheadAlongside(
  world: SimWorld,
  connector: number,
  position: number,
): [number, number] | null {
  if (!sameWayRound(world, connector)) return null;
  const { vehicles, network, index } = world;
  let best: [number, number] | null = null;
  for (const other of network.segments[connector].conflicts) {
    if (world.occupants[other] === 0 || !sameWayRound(world, other)) continue;
    // Its last vehicle is the nearest; any behind this one's front follows it instead.
    const tail = index.tail[other];
    if (tail === -1 || vehicles.position[tail] <= position) continue;
    const rear = rearOf(world, tail);
    if (!best || rear < best[0]) best = [rear, vehicles.speed[tail]];
  }
  return best;
}

/** Seconds for a vehicle to drive across a connector and get its whole body off it. */
function crossingTime(world: SimWorld, v: number, connectorLength: number): number {
  const { vehicles, travellers, registry } = world;
  const distance = connectorLength + registry.vehicleTypes[vehicles.type[v]].length;
  const speed = vehicles.speed[v];
  if (speed > 3) return distance / speed;
  return Math.sqrt((2 * distance) / travellers.maxAcceleration[vehicles.traveller[v]]);
}
