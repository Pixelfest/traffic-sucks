import type { PointOnSegment } from '../../../sim/network';
import type { SimSystem } from '../../../sim/plugin';
import type { SimWorld } from '../../../sim/world';

/** The furthest the front wheels turn, radians. */
/** Below this speed a car moving over to the next Lane stays parallel to it, metres per second. */
const CRAWL = 3;
const MAX_STEER = 0.6;

/**
 * Places each vehicle's body from its two axles, like a bicycle model without the physics:
 * - the front axle sits on the Lane path, a front overhang behind the vehicle's front;
 * - the rear axle is pulled towards the front axle and kept one wheelbase away from it, so in a
 *   turn it follows a tighter curve, the way a car's back wheels cut the corner;
 * - the body points from rear to front axle; the front wheels point along the path.
 */
export function createBodySystem(): SimSystem {
  const point: PointOnSegment = { x: 0, z: 0, heading: 0 };

  return {
    id: 'core.body',
    update(world: SimWorld) {
      const { vehicles, network, registry } = world;
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const type = registry.vehicleTypes[vehicles.type[v]];
        const overhang = (type.length - type.wheelbase) / 2;

        // Front axle on the path, possibly still on the previous segment.
        const along = vehicles.position[v] - overhang;
        const previous = vehicles.previous[v];
        if (along < 0 && previous !== -1)
          network.pointAt(previous, network.segments[previous].length + along, point);
        else network.pointAt(vehicles.segment[v], Math.max(0, along), point);
        // Mid Lane change: off to the side of the new Lane, easing in. Right of the heading is (sin, cos).
        const shift = vehicles.laneShift[v];
        point.x += Math.sin(point.heading) * shift;
        point.z += Math.cos(point.heading) * shift;
        vehicles.frontX[v] = point.x;
        vehicles.frontZ[v] = point.z;

        if (Number.isNaN(vehicles.rearX[v])) {
          // Just entered the map: line the rear axle up behind the front one.
          vehicles.rearX[v] = point.x - Math.cos(point.heading) * type.wheelbase;
          vehicles.rearZ[v] = point.z + Math.sin(point.heading) * type.wheelbase;
        } else {
          const dx = point.x - vehicles.rearX[v];
          const dz = point.z - vehicles.rearZ[v];
          const distance = Math.hypot(dx, dz) || 1;
          vehicles.rearX[v] = point.x - (dx / distance) * type.wheelbase;
          vehicles.rearZ[v] = point.z - (dz / distance) * type.wheelbase;
          if (shift !== 0) {
            // Edging over in a crawling queue the whole car moves across, not just its nose: it
            // never ends up standing at an angle across two Lanes.
            const settle = Math.max(0, 1 - vehicles.speed[v] / CRAWL);
            const alongX = point.x - Math.cos(point.heading) * type.wheelbase;
            const alongZ = point.z + Math.sin(point.heading) * type.wheelbase;
            vehicles.rearX[v] += (alongX - vehicles.rearX[v]) * settle;
            vehicles.rearZ[v] += (alongZ - vehicles.rearZ[v]) * settle;
          }
        }

        const bodyHeading = Math.atan2(-(point.z - vehicles.rearZ[v]), point.x - vehicles.rearX[v]);
        let steer = point.heading - bodyHeading;
        if (steer > Math.PI) steer -= Math.PI * 2;
        if (steer < -Math.PI) steer += Math.PI * 2;
        vehicles.steer[v] = Math.max(-MAX_STEER, Math.min(MAX_STEER, steer));
      }
    },
  };
}
