import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** Rebuilds the per-segment lookup of leaders, fronts and tails at the start of every tick. */
export function createSegmentIndexSystem(): SimSystem {
  let order = new Int32Array(0);
  return {
    id: 'core.segment-index',
    update(world: SimWorld) {
      const { vehicles, index } = world;
      if (order.length < vehicles.capacity) order = new Int32Array(vehicles.capacity);
      index.front.fill(-1);
      index.tail.fill(-1);
      let count = 0;
      for (let v = 0; v < vehicles.highWater; v++) if (vehicles.alive[v]) order[count++] = v;
      const active = order.subarray(0, count);
      active.sort(
        (a, b) =>
          vehicles.segment[a] - vehicles.segment[b] || vehicles.position[b] - vehicles.position[a] || a - b,
      );
      let previous = -1;
      for (let k = 0; k < count; k++) {
        const v = active[k];
        const segment = vehicles.segment[v];
        if (previous !== -1 && vehicles.segment[previous] === segment) {
          index.leader[v] = previous;
        } else {
          index.leader[v] = -1;
          index.front[segment] = v;
        }
        index.tail[segment] = v;
        previous = v;
      }
    },
  };
}
