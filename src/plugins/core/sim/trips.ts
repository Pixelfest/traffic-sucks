import type { NetRoad, Network } from '../../../sim/network';
import { Rng } from '../../../sim/rng';
import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Gives every Traveller its Route, starting Lane and Driver profile from its own seeded stream. */
export function assignTravellers(world: SimWorld): void {
  const { travellers, registry, scenario, network } = world;
  const routes: number[] = [];
  for (let i = 0; i < travellers.count; i++) {
    const trip = travellers.trips[i];
    const route = network.route(network.roadIndex.get(trip.from)!, network.roadIndex.get(trip.to)!);
    if (!route) throw new Error(`Trip "${trip.id}" cannot reach "${trip.to}" from "${trip.from}"`);
    travellers.routeStart[i] = routes.length;
    routes.push(...route);

    const rng = Rng.stream(scenario.seed, `traveller:${trip.id}`);
    const firstRoad = network.roads[route[0]];
    const drawnLane = rng.int(firstRoad.lanes);
    // Start in a Lane that allows the first Movement, so nobody changes Lane for nothing.
    travellers.startLane[i] =
      route.length > 1 ? nearestLaneFor(network, firstRoad, route[1], drawnLane, route[2] ?? -1) : drawnLane;
    travellers.speedFactor[i] = rng.range(0.85, 1.15);
    travellers.timeHeadway[i] = rng.range(1.0, 1.8);
    travellers.minGap[i] = rng.range(1.5, 3.0);
    travellers.maxAcceleration[i] = rng.range(1.2, 2.5);
    travellers.comfortableDeceleration[i] = rng.range(1.8, 3.2);
    travellers.gapAcceptance[i] = rng.range(3, 6);
    travellers.patience[i] = rng.range(3, 9);
    // Drawn after the older traits, so adding them left every existing profile as it was.
    travellers.signals[i] = rng.next() < 0.8 ? 1 : 0;
    travellers.signalLead[i] = rng.range(10, 60);
    // From reckless (at the last moment) to careful (well before, even an Intersection earlier);
    // most drivers lean careful.
    travellers.laneChangeLead[i] = 25 + 275 * Math.sqrt(rng.next());
    travellers.laneChangeGap[i] = rng.range(0.8, 2);
    travellers.courtesy[i] = rng.next() < 0.7 ? 1 : 0;
    travellers.vehicleType[i] = registry.resolveVehicle(trip.vehicle, rng.next());
    // Most take a corner briskly; one in five carefully.
    travellers.turnGrip[i] = rng.next() < 0.2 ? rng.range(2.2, 3.4) : rng.range(3.5, 5);
    // Three in four keep a cycle crossing clear in a queue; the rest stop on it.
    travellers.keepsClear[i] = rng.next() < 0.75 ? 1 : 0;
  }
  travellers.routeStart[travellers.count] = routes.length;
  travellers.routeRoads = Int32Array.from(routes);
}

/**
 * The Lane of `road` nearest to `lane` from which the Movement onto `toRoad` is allowed. Where turn
 * lanes begin at its end, preferably one lined up for the turn onto `afterRoad` beyond them.
 */
export function nearestLaneFor(
  network: Network,
  road: NetRoad,
  toRoad: number,
  lane: number,
  afterRoad = -1,
): number {
  if (afterRoad !== -1 && network.nodes[road.to].taper) {
    const lined = nearestLane(road, lane, (segment) => {
      const connector = network.connectorFrom(segment, toRoad);
      if (connector === -1) return false;
      if (network.branchInto(segment, toRoad, afterRoad) !== -1) return true;
      return network.connectorFrom(network.segments[connector].toSegment, afterRoad) !== -1;
    });
    if (lined !== -1) return lined;
  }
  const allowed = nearestLane(road, lane, (segment) => network.connectorFrom(segment, toRoad) !== -1);
  return allowed === -1 ? lane : allowed;
}

function nearestLane(road: NetRoad, lane: number, fits: (segment: number) => boolean): number {
  let best = -1;
  let bestDistance = Infinity;
  for (let k = 0; k < road.lanes; k++) {
    if (!fits(road.laneSegments[k])) continue;
    if (Math.abs(k - lane) < bestDistance) {
      best = k;
      bestDistance = Math.abs(k - lane);
    }
  }
  return best;
}

/**
 * Puts Travellers on the map once their departure time has come and there is room at the start
 * of their Lane. A Traveller that cannot enter waits and tries again next tick.
 */
export function createSpawnSystem(world: SimWorld): SimSystem {
  const { travellers } = world;
  // Departure order: by time, then by trip id, so ties resolve the same way every Attempt.
  const order = Array.from({ length: travellers.count }, (_, i) => i).sort(
    (a, b) =>
      travellers.trips[a].departAt - travellers.trips[b].departAt ||
      (travellers.trips[a].id < travellers.trips[b].id ? -1 : 1),
  );
  let next = 0;
  const waiting: number[] = [];

  return {
    id: 'core.spawn',
    update(world) {
      const { vehicles, network, registry, index } = world;
      while (next < order.length && travellers.trips[order[next]].departAt <= world.time) {
        waiting.push(order[next++]);
      }

      for (let w = 0; w < waiting.length; w++) {
        const t = waiting[w];
        const road = network.roads[travellers.routeRoad(t, 0)];
        const segment = road.laneSegments[travellers.startLane[t]];
        const length = registry.vehicleTypes[travellers.vehicleType[t]].length;
        const tail = index.tail[segment];
        const rear =
          tail === -1
            ? Infinity
            : vehicles.position[tail] - registry.vehicleTypes[vehicles.type[tail]].length;
        const gap = rear - length;
        if (gap < travellers.minGap[t]) continue;

        const v = vehicles.allocate();
        if (v === -1) break;
        const desired = road.speedLimit * travellers.speedFactor[t];
        vehicles.type[v] = travellers.vehicleType[t];
        vehicles.segment[v] = segment;
        vehicles.position[v] = length;
        vehicles.speed[v] = Math.min(
          desired,
          Math.max(0, (gap - travellers.minGap[t]) / travellers.timeHeadway[t]),
        );
        vehicles.acceleration[v] = 0;
        vehicles.traveller[v] = t;
        index.leader[v] = tail;
        index.tail[segment] = v;
        if (index.front[segment] === -1) index.front[segment] = v;
        waiting.splice(w--, 1);
      }
    },
  };
}

/** Takes vehicles off the map once they reach the end of their Route, recording the arrival. */
export function createArriveSystem(): SimSystem {
  return {
    id: 'core.arrive',
    update(world) {
      const { vehicles, travellers } = world;
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v] || !vehicles.finished[v]) continue;
        const trip = travellers.trips[vehicles.traveller[v]];
        world.arrivals.push({ tripId: trip.id, departAt: trip.departAt, arrivedAt: world.time });
        vehicles.release(v);
      }
    },
  };
}
