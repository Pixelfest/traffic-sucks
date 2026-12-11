import { Rng } from '../../../sim/rng';
import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Gives every Traveller its Driver profile and lane from its own seeded stream. */
export function assignDriverProfiles(world: SimWorld): void {
  const { travellers, registry, scenario } = world;
  for (let i = 0; i < travellers.count; i++) {
    const trip = travellers.trips[i];
    const rng = Rng.stream(scenario.seed, `traveller:${trip.id}`);
    const roadIndex = world.roadIndex.get(trip.road)!;
    travellers.vehicleType[i] = registry.vehicleTypeIndexOf(trip.vehicleType);
    travellers.road[i] = roadIndex;
    travellers.lane[i] = rng.int(world.roads[roadIndex].lanes);
    travellers.speedFactor[i] = rng.range(0.85, 1.15);
    travellers.timeHeadway[i] = rng.range(1.0, 1.8);
    travellers.minGap[i] = rng.range(1.5, 3.0);
    travellers.maxAcceleration[i] = rng.range(1.2, 2.5);
    travellers.comfortableDeceleration[i] = rng.range(1.8, 3.2);
  }
}

/**
 * Puts Travellers on the road once their departure time has come and there is room at the start
 * of their lane. A Traveller that cannot enter waits and tries again next tick.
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
  const laneRear = new Map<number, number>();

  return {
    id: 'core.spawn',
    update(world) {
      const { vehicles, roads, registry } = world;
      while (next < order.length && travellers.trips[order[next]].departAt <= world.time) {
        waiting.push(order[next++]);
      }
      if (waiting.length === 0) return;

      // Rear end of the last vehicle on every lane, keyed by road * 256 + lane.
      laneRear.clear();
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const key = vehicles.road[v] * 256 + vehicles.lane[v];
        const rear = vehicles.position[v] - registry.vehicleTypes[vehicles.type[v]].length;
        const current = laneRear.get(key);
        if (current === undefined || rear < current) laneRear.set(key, rear);
      }

      for (let w = 0; w < waiting.length; w++) {
        const t = waiting[w];
        const key = travellers.road[t] * 256 + travellers.lane[t];
        const length = registry.vehicleTypes[travellers.vehicleType[t]].length;
        const rear = laneRear.get(key) ?? Infinity;
        const gap = rear - length;
        if (gap < travellers.minGap[t]) continue;

        const v = vehicles.allocate();
        if (v === -1) break;
        const road = roads[travellers.road[t]];
        const desired = road.speedLimit * travellers.speedFactor[t];
        vehicles.type[v] = travellers.vehicleType[t];
        vehicles.road[v] = travellers.road[t];
        vehicles.lane[v] = travellers.lane[t];
        vehicles.position[v] = length;
        vehicles.speed[v] = Math.min(
          desired,
          Math.max(0, (gap - travellers.minGap[t]) / travellers.timeHeadway[t]),
        );
        vehicles.acceleration[v] = 0;
        vehicles.traveller[v] = t;
        laneRear.set(key, 0);
        waiting.splice(w--, 1);
      }
    },
  };
}

/** Takes vehicles off the map when they reach the end of their road, recording the arrival. */
export function createArriveSystem(): SimSystem {
  return {
    id: 'core.arrive',
    update(world) {
      const { vehicles, roads, travellers } = world;
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v] || vehicles.position[v] < roads[vehicles.road[v]].length) continue;
        const trip = travellers.trips[vehicles.traveller[v]];
        world.arrivals.push({ tripId: trip.id, departAt: trip.departAt, arrivedAt: world.time });
        vehicles.release(v);
      }
    },
  };
}
