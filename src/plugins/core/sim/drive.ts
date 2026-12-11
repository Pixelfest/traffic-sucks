import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Hardest braking any vehicle can do, metres per second squared. */
const MAX_DECELERATION = 9;

/**
 * Car following with the Intelligent Driver Model: each vehicle speeds up towards its desired
 * speed and brakes to keep its Driver profile's gap to the vehicle ahead in the same lane.
 *
 * All accelerations are computed from the previous tick's state before any vehicle moves, so
 * the result does not depend on the order vehicles are processed in.
 */
export function createDriveSystem(): SimSystem {
  let order = new Int32Array(0);
  let accelerations = new Float64Array(0);

  return {
    id: 'core.drive',
    update(world: SimWorld) {
      const { vehicles, travellers, roads, registry, dt } = world;
      if (order.length < vehicles.capacity) {
        order = new Int32Array(vehicles.capacity);
        accelerations = new Float64Array(vehicles.capacity);
      }

      // Sort vehicles per lane, front first. The vehicle before another in this order is its leader.
      let count = 0;
      for (let v = 0; v < vehicles.highWater; v++) if (vehicles.alive[v]) order[count++] = v;
      const active = order.subarray(0, count);
      active.sort(
        (a, b) =>
          vehicles.road[a] - vehicles.road[b] ||
          vehicles.lane[a] - vehicles.lane[b] ||
          vehicles.position[b] - vehicles.position[a] ||
          a - b,
      );

      for (let k = 0; k < count; k++) {
        const v = active[k];
        const t = vehicles.traveller[v];
        const type = registry.vehicleTypes[vehicles.type[v]];
        const road = roads[vehicles.road[v]];
        const speed = vehicles.speed[v];
        const desired = Math.min(type.maxSpeed, road.speedLimit * travellers.speedFactor[t]);
        const maxAcc = travellers.maxAcceleration[t];

        let acc = maxAcc * (1 - (speed / desired) ** 4);
        const leader = k > 0 ? active[k - 1] : -1;
        if (
          leader !== -1 &&
          vehicles.road[leader] === vehicles.road[v] &&
          vehicles.lane[leader] === vehicles.lane[v]
        ) {
          const leaderRear = vehicles.position[leader] - registry.vehicleTypes[vehicles.type[leader]].length;
          const gap = Math.max(leaderRear - vehicles.position[v], 0.1);
          const closing = speed - vehicles.speed[leader];
          const comfort = Math.sqrt(maxAcc * travellers.comfortableDeceleration[t]);
          const wanted =
            travellers.minGap[t] +
            Math.max(0, speed * travellers.timeHeadway[t] + (speed * closing) / (2 * comfort));
          acc -= maxAcc * (wanted / gap) ** 2;
        }
        accelerations[v] = Math.max(-MAX_DECELERATION, Math.min(maxAcc, acc));
      }

      for (let k = 0; k < count; k++) {
        const v = active[k];
        const speed = vehicles.speed[v];
        const newSpeed = Math.max(0, speed + accelerations[v] * dt);
        vehicles.position[v] += ((speed + newSpeed) / 2) * dt;
        vehicles.speed[v] = newSpeed;
        vehicles.acceleration[v] = (newSpeed - speed) / dt;
      }
    },
  };
}
