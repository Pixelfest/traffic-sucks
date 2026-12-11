import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Vehicles at or below this speed count as standing still, metres per second. */
const STANDING = 0.5;
/** Vehicles with priority further away than this are ignored, metres. */
const PRIORITY_HORIZON = 60;
/**
 * Free space beyond a vehicle's length needed on the Lane after an Intersection, metres. The same
 * for everyone, so when a queue creeps forward the longest-waiting driver gets the space, not the
 * one who happens to accept the smallest gap.
 */
const ROOM_MARGIN = 2;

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
        const toStopLine = segment.length - vehicles.position[v];
        if (toStopLine > Math.max(12, vehicles.speed[v] * 3.5 + 6)) continue;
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

/** Space a granted vehicle claims on the Lane after its connector until it gets there, metres. */
export function reservedLength(world: SimWorld, v: number): number {
  return world.registry.vehicleTypes[world.vehicles.type[v]].length + ROOM_MARGIN;
}

/** The connector a vehicle on a Lane needs next on its Route, or -1. */
export function nextConnector(world: SimWorld, v: number): number {
  const { vehicles, travellers, network } = world;
  const t = vehicles.traveller[v];
  const step = vehicles.routeStep[v];
  if (step >= travellers.routeLength(t) - 1) return -1;
  return network.connectorFrom(vehicles.segment[v], travellers.routeRoad(t, step + 1));
}

function mayEnter(world: SimWorld, v: number, connector: number): boolean {
  const { vehicles, travellers, network, index, registry } = world;
  const own = network.segments[connector];
  const t = vehicles.traveller[v];

  // Nobody may be on, or granted, a crossing or merging connector.
  for (const other of own.conflicts) if (world.reservations[other] > 0) return false;

  // Do not enter unless the Lane beyond has room, so the Intersection never gets blocked.
  const out = own.toSegment;
  const tail = index.tail[out];
  const rear =
    tail === -1
      ? network.segments[out].length
      : vehicles.position[tail] - registry.vehicleTypes[vehicles.type[tail]].length;
  if (rear - world.incoming[out] < registry.vehicleTypes[vehicles.type[v]].length + ROOM_MARGIN) {
    return false;
  }

  // Give way to Vehicles with priority that will be at the Intersection too soon.
  const yields = world.yieldsTo[connector];
  for (let k = 0; k < own.conflicts.length; k++) {
    if (!yields[k]) continue;
    const other = network.segments[own.conflicts[k]];
    const rival = index.front[other.fromSegment];
    if (rival === -1 || vehicles.granted[rival] !== -1) continue;
    if (nextConnector(world, rival) !== other.index) continue;
    const distance = network.segments[other.fromSegment].length - vehicles.position[rival];
    if (distance > PRIORITY_HORIZON) continue;
    const arrivesIn = distance / Math.max(vehicles.speed[rival], STANDING);
    if (arrivesIn >= travellers.gapAcceptance[t]) continue;
    // A patient driver eventually goes when the other one is also just standing there.
    if (vehicles.waiting[v] > travellers.patience[t] && vehicles.speed[rival] <= STANDING) continue;
    return false;
  }
  return true;
}
