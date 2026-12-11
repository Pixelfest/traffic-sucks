import { MathUtils, type OrthographicCamera, Vector3 } from 'three';

/** Height of the visible world at zoom 1, metres. */
export const VIEW_HEIGHT = 120;
// Steep enough that houses rarely hide the street behind them, low enough to still see facades.
const ELEVATION = MathUtils.degToRad(55);
const DISTANCE = 400;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 6;
/** How far two fingers must twist before the view turns a quarter. */
const TWIST_STEP = Math.PI / 4;

/**
 * Touch-first camera: one finger pans, two fingers pinch to zoom and twist to turn the view in
 * 90-degree steps. On desktop: drag to pan, wheel to zoom, Q and E to turn.
 */
export class CameraControls {
  readonly target = new Vector3();
  private azimuth = Math.PI / 4;
  private targetAzimuth = Math.PI / 4;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private pinchAngle = 0;
  private twist = 0;
  private readonly right = new Vector3();
  private readonly forward = new Vector3();

  constructor(
    private readonly camera: OrthographicCamera,
    private readonly element: HTMLElement,
    private readonly bounds: number,
  ) {
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    this.apply();
  }

  dispose(): void {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    this.element.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  /** Centres the view on a point on the ground. */
  lookAt(x: number, z: number): void {
    this.target.set(x, 0, z);
    this.apply();
  }

  /** Sets the zoom level; 1 shows about 120 m of world vertically. */
  setZoom(zoom: number): void {
    this.camera.zoom = 1;
    this.zoomBy(zoom);
  }

  /** Turns the view a quarter: +1 clockwise, -1 counter-clockwise. */
  turn(direction: 1 | -1): void {
    this.targetAzimuth += (direction * Math.PI) / 2;
  }

  /** Eases the turn animation; call once per frame. */
  update(deltaSeconds: number): void {
    const diff = this.targetAzimuth - this.azimuth;
    if (Math.abs(diff) > 1e-4) {
      this.azimuth += diff * Math.min(1, deltaSeconds * 10);
      this.apply();
    }
  }

  private apply(): void {
    const { camera, target } = this;
    const horizontal = Math.cos(ELEVATION) * DISTANCE;
    camera.position.set(
      target.x + Math.sin(this.azimuth) * horizontal,
      target.y + Math.sin(ELEVATION) * DISTANCE,
      target.z + Math.cos(this.azimuth) * horizontal,
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  private pan(dx: number, dy: number): void {
    const worldPerPixel = VIEW_HEIGHT / this.camera.zoom / this.element.clientHeight;
    this.right.setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize();
    this.forward.setFromMatrixColumn(this.camera.matrixWorld, 1).setY(0).normalize();
    this.target.addScaledVector(this.right, -dx * worldPerPixel);
    // A vertical screen pixel covers more ground because the camera looks down at an angle.
    this.target.addScaledVector(this.forward, (dy * worldPerPixel) / Math.sin(ELEVATION));
    this.target.x = MathUtils.clamp(this.target.x, -this.bounds, this.bounds);
    this.target.z = MathUtils.clamp(this.target.z, -this.bounds, this.bounds);
    this.apply();
  }

  private zoomBy(factor: number): void {
    this.camera.zoom = MathUtils.clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camera.updateProjectionMatrix();
  }

  private pinchState() {
    const [a, b] = [...this.pointers.values()];
    return {
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  private resetGesture(): void {
    if (this.pointers.size === 2) {
      const pinch = this.pinchState();
      this.pinchDistance = pinch.distance;
      this.pinchAngle = pinch.angle;
      this.twist = 0;
    }
  }

  private onPointerDown = (event: PointerEvent) => {
    this.element.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.resetGesture();
  };

  private onPointerMove = (event: PointerEvent) => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    if (this.pointers.size === 1) {
      this.pan(event.clientX - previous.x, event.clientY - previous.y);
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      return;
    }
    if (this.pointers.size !== 2) return;
    const before = this.pinchState();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = this.pinchState();
    this.pan(after.x - before.x, after.y - before.y);
    if (this.pinchDistance > 0) this.zoomBy(after.distance / this.pinchDistance);
    this.pinchDistance = after.distance;
    let delta = after.angle - this.pinchAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    this.pinchAngle = after.angle;
    this.twist += delta;
    if (Math.abs(this.twist) > TWIST_STEP) {
      this.turn(this.twist > 0 ? -1 : 1);
      this.twist = 0;
    }
  };

  private onPointerUp = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    this.resetGesture();
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.zoomBy(Math.exp(-event.deltaY * 0.0015));
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'q' || event.key === 'Q') this.turn(-1);
    if (event.key === 'e' || event.key === 'E') this.turn(1);
  };
}
