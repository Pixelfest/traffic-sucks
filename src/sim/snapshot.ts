/**
 * The shared memory the simulation worker writes and the renderer reads (docs/adr/0002).
 *
 * Triple buffered: the worker writes each tick into the slot after the latest one, so the two
 * slots the renderer interpolates between are never being written at the same time.
 *
 * Header (Int32): [latestTick, latestSlot, highWater of slot 0, 1, 2].
 * Each slot holds VEHICLE_STRIDE floats per vehicle slot.
 */

export const SLOT_COUNT = 3;
const HEADER_INTS = 2 + SLOT_COUNT;
const HEADER_BYTES = HEADER_INTS * 4;

export const VEHICLE_STRIDE = 8;
export const FIELD_X = 0;
export const FIELD_Z = 1;
export const FIELD_HEADING = 2;
/** Vehicle type index, or -1 when the vehicle slot is empty. */
export const FIELD_TYPE = 3;
/** 1 while braking noticeably, else 0. */
export const FIELD_BRAKING = 4;
/** Changes when a vehicle slot is reused, so the renderer never interpolates between two vehicles. */
export const FIELD_GENERATION = 5;
/** Front wheel angle relative to the body, radians; positive turns left. */
export const FIELD_STEER = 6;
/** Direction indicator: -1 left, 1 right, 0 off. */
export const FIELD_INDICATOR = 7;

export interface SnapshotView {
  capacity: number;
  header: Int32Array;
  slots: Float32Array[];
}

export function snapshotByteLength(capacity: number): number {
  return HEADER_BYTES + SLOT_COUNT * capacity * VEHICLE_STRIDE * 4;
}

/** Wraps a SharedArrayBuffer (or a plain ArrayBuffer in tests) as a snapshot. */
export function createSnapshotView(buffer: ArrayBufferLike, capacity: number): SnapshotView {
  if (buffer.byteLength < snapshotByteLength(capacity)) throw new Error('Snapshot buffer is too small');
  const header = new Int32Array(buffer, 0, HEADER_INTS);
  const slots: Float32Array[] = [];
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const offset = HEADER_BYTES + slot * capacity * VEHICLE_STRIDE * 4;
    slots.push(new Float32Array(buffer, offset, capacity * VEHICLE_STRIDE));
  }
  return { capacity, header, slots };
}

export function latestTick(view: SnapshotView): number {
  return Atomics.load(view.header, 0);
}

export function latestSlot(view: SnapshotView): number {
  return Atomics.load(view.header, 1);
}

export function highWater(view: SnapshotView, slot: number): number {
  return Atomics.load(view.header, 2 + slot);
}

/** Publishes a fully written slot. Call after the slot's data and high water are written. */
export function publish(view: SnapshotView, slot: number, tick: number, slotHighWater: number): void {
  Atomics.store(view.header, 2 + slot, slotHighWater);
  Atomics.store(view.header, 1, slot);
  Atomics.store(view.header, 0, tick);
}
