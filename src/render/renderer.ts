import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PCFSoftShadowMap,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Network } from '../sim/network';
import { TICK_RATE } from '../sim/simulation';
import {
  FIELD_BRAKING,
  FIELD_GENERATION,
  FIELD_HEADING,
  FIELD_INDICATOR,
  FIELD_STEER,
  FIELD_TYPE,
  FIELD_X,
  FIELD_Z,
  highWater,
  latestSlot,
  latestTick,
  SLOT_COUNT,
  type SnapshotView,
  VEHICLE_STRIDE,
} from '../sim/snapshot';
import { CameraControls, VIEW_HEIGHT } from './cameraControls';
import { palette } from './palette';
import { mergeRenderPlugins, type RenderPlugin, type RoadVisual, type VehicleVisual } from './plugin';
import { junctionOutline } from './junctions';
import { brakeLightGeometry, lampLayout, vehicleBodyGeometry } from './vehicles';
import { arrowGeometry, laneArrows, roadMarkings, sharkToothGeometry } from './markings';
import { buildScenery } from './scenery';
import { buildRoundabouts } from './roundabouts';

const WORLD_SIZE = 260;
const POND = { x: 160, z: -110, radius: 22 };
const TICK_MS = 1000 / TICK_RATE;

export interface RendererOptions {
  canvas: HTMLCanvasElement;
  /** The same network the simulation drives on. */
  network: Network;
  /** Seeds the scenery, so the city looks the same every visit. */
  seed: number;
  plugins: RenderPlugin[];
  /** Vehicle type ids in simulation registry order, so type indices in snapshots resolve. */
  vehicleTypeIds: string[];
  snapshot: SnapshotView;
  onFrameStats?: (fps: number) => void;
}

interface VehicleLayer {
  visual: VehicleVisual;
  bodies: InstancedMesh;
  brakeLights: InstancedMesh;
  /** Two per vehicle each; the front pair turns with the steering. */
  rearWheels: InstancedMesh;
  frontWheels: InstancedMesh;
  /** Wheel offsets from the body centre: [x, z] for left and right. */
  wheelOffsets: { front: number; rear: number; side: number; radius: number };
  /** Two blinking lamps per signalling vehicle, front and rear corner on the signalled side. */
  indicators: InstancedMesh;
  lampOffsets: { front: number; rear: number; side: number; height: number };
}

/** Indicator blinks per second; every vehicle starts at its own phase so they do not flash in sync. */
const BLINK_RATE = 1.5;
/** The top of the Road surfaces, where the wheels stand. */
const ROAD_TOP = 0.1;

/**
 * Draws the city and the vehicles. Reads the simulation's shared snapshot every frame and
 * interpolates between the two latest ticks, so movement is smooth at any frame rate.
 */
/** An approach of the selected Intersection: the way it comes from, and its colour. */
export interface SelectedApproach {
  dirX: number;
  dirZ: number;
  colour: number;
}
/** How much of the ring each approach's arc covers, radians. */
const ARC = 0.7;

/** The ring around the selected Intersection lets the road show through it. */
const SELECTION_OPACITY = 0.75;

export class CityRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: OrthographicCamera;
  private readonly controls: CameraControls;
  private readonly layers: (VehicleLayer | undefined)[];
  private readonly matrix = new Matrix4();
  private readonly wheelLocal = new Matrix4();
  private readonly wheelMatrix = new Matrix4();
  private readonly color = new Color();
  private readonly options: RendererOptions;
  private seenTick = -1;
  private seenAt = 0;
  private timeScale = 1;
  private lastFrame = performance.now();
  private frames = 0;
  private framesSince = performance.now();
  private running = false;
  private network: Network;
  private readonly roadVisuals: Map<string, RoadVisual>;
  /** Roads, Intersections, markings and scenery: everything rebuilt when the network changes. */
  private readonly city = new Group();
  /** A ring around the selected Intersection, with a coloured arc where each approach comes in. */
  private readonly selection = new Group();
  private readonly selectionRing = new Mesh(
    new RingGeometry(0.94, 1, 96).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: palette.selection,
      depthWrite: false,
      transparent: true,
      opacity: SELECTION_OPACITY,
    }),
  );
  private readonly raycaster = new Raycaster();
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), 0);

  constructor(options: RendererOptions) {
    this.options = options;
    const { canvas, network, plugins } = options;
    this.network = network;
    this.selection.visible = false;
    this.selectionRing.renderOrder = 10;
    this.selection.add(this.selectionRing);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.scene.background = new Color(palette.sky);

    this.camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
    this.controls = new CameraControls(this.camera, canvas, WORLD_SIZE);
    // Start centred on the Intersections, where the traffic is.
    const junctions = network.nodes.filter((node) => node.radius > 0);
    if (junctions.length > 0) {
      this.controls.lookAt(
        junctions.reduce((sum, node) => sum + node.x, 0) / junctions.length,
        junctions.reduce((sum, node) => sum + node.z, 0) / junctions.length,
      );
    }

    this.addLights();
    this.addGround();
    const visuals = mergeRenderPlugins(plugins);
    this.roadVisuals = visuals.roadVisuals;
    this.scene.add(this.city, this.selection);
    this.buildCity(network);

    this.layers = options.vehicleTypeIds.map((id) => {
      const visual = visuals.vehicleVisuals.get(id);
      return visual ? this.createVehicleLayer(visual) : undefined;
    });

    window.addEventListener('resize', this.resize);
    this.resize();
  }

  start(): void {
    this.running = true;
    this.renderer.setAnimationLoop(this.frame);
  }

  stop(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }

  /** Tells the renderer how fast ticks arrive, for interpolation. 0 means paused. */
  setTimeScale(timeScale: number): void {
    this.timeScale = timeScale;
  }

  /** Centres the view on a point on the ground, optionally at a zoom level. */
  focus(x: number, z: number, zoom?: number): void {
    this.controls.lookAt(x, z);
    if (zoom !== undefined) this.controls.setZoom(zoom);
  }

  /** Turns the view a quarter: +1 clockwise, -1 counter-clockwise. */
  turn(direction: 1 | -1): void {
    this.controls.turn(direction);
  }

  /** Replaces the road network, as after an Intervention: roads and scenery are built anew. */
  setNetwork(network: Network): void {
    this.network = network;
    this.city.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          if ('map' in material && material.map instanceof Texture) material.map.dispose();
          material.dispose();
        }
      }
    });
    this.city.clear();
    this.buildCity(network);
  }

  /** The Intersection under a point on the canvas, if any: the nearest one within reach. */
  pickIntersection(clientX: number, clientY: number): number {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, new Vector3());
    if (!hit) return -1;
    let best = -1;
    let bestDistance = Infinity;
    for (const node of this.network.nodes) {
      if (node.radius === 0 || this.network.isTaper(node.index) || node.control.type === 'ring') continue;
      const distance = Math.hypot(node.x - hit.x, node.z - hit.z);
      if (distance < node.radius * 1.6 && distance < bestDistance) {
        best = node.index;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** The id of a node in the current network. */
  nodeId(nodeIndex: number): string {
    return this.network.nodes[nodeIndex].id;
  }

  /**
   * Rings the Intersection with this node id, with an arc in its colour where each approach comes
   * in, or clears the ring.
   */
  selectById(nodeId: string | undefined, approaches: SelectedApproach[] = []): void {
    const node = this.network.nodes[nodeId === undefined ? -1 : (this.network.nodeIndex.get(nodeId) ?? -1)];
    for (const arc of this.selection.children.slice(1)) {
      this.selection.remove(arc);
      (arc as Mesh).geometry.dispose();
      ((arc as Mesh).material as MeshBasicMaterial).dispose();
    }
    this.selection.visible = Boolean(node);
    if (!node) return;
    for (const approach of approaches) {
      // The ring lies flat: an angle in its plane points to (cos, -sin) on the map.
      const angle = Math.atan2(-approach.dirZ, approach.dirX);
      const arc = new Mesh(
        new RingGeometry(0.9, 1.03, 24, 1, angle - ARC / 2, ARC).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: approach.colour,
          depthWrite: false,
          transparent: true,
          opacity: SELECTION_OPACITY,
        }),
      );
      arc.renderOrder = 11;
      this.selection.add(arc);
    }
    const size = node.radius * 1.3;
    this.selection.scale.set(size, 1, size);
    this.selection.position.set(node.x, ROAD_TOP + 0.05, node.z);
  }

  private buildCity(network: Network): void {
    this.addRoads(network, this.roadVisuals);
    buildScenery(this.city, network, this.options.seed, WORLD_SIZE - 20, [POND]);
  }

  dispose(): void {
    this.stop();
    this.controls.dispose();
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
  }

  private resize = () => {
    const { clientWidth: width, clientHeight: height } = this.renderer.domElement;
    this.renderer.setSize(width, height, false);
    const aspect = width / Math.max(height, 1);
    this.camera.left = (-VIEW_HEIGHT * aspect) / 2;
    this.camera.right = (VIEW_HEIGHT * aspect) / 2;
    this.camera.top = VIEW_HEIGHT / 2;
    this.camera.bottom = -VIEW_HEIGHT / 2;
    this.camera.updateProjectionMatrix();
  };

  private addLights(): void {
    this.scene.add(new HemisphereLight(0xfff6e5, palette.grassDark, 1.4));
    this.scene.add(new AmbientLight(0xffffff, 0.25));
    const sun = new DirectionalLight(0xfff1d6, 2.2);
    sun.position.set(120, 200, 80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const extent = WORLD_SIZE;
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 10,
      far: 600,
    });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
  }

  private addGround(): void {
    const ground = new Mesh(
      new PlaneGeometry(WORLD_SIZE * 2, WORLD_SIZE * 2),
      new MeshLambertMaterial({ color: palette.grass }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const pond = new Mesh(
      new CircleGeometry(POND.radius, 32),
      new MeshLambertMaterial({ color: palette.water }),
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(POND.x, 0.02, POND.z);
    this.scene.add(pond);
  }

  private addRoads(network: Network, roadVisuals: Map<string, RoadVisual>): void {
    const roads = new Group();
    const visualOf = (type: string) =>
      roadVisuals.get(type) ?? { color: palette.asphalt, markingColor: palette.marking };

    for (const road of network.roads) {
      // A ring's pieces are curved; the roundabout is drawn whole below.
      if (road.roundabout !== -1) continue;
      const width = road.lanes * road.laneWidth;
      const heading = Math.atan2(-road.dirZ, road.dirX);
      const surface = new Mesh(
        new BoxGeometry(road.length, ROAD_TOP, width),
        new MeshLambertMaterial({ color: visualOf(road.data.type).color }),
      );
      surface.position.set(
        (road.startX + road.endX) / 2 + (road.rightX * width) / 2,
        ROAD_TOP / 2,
        (road.startZ + road.endZ) / 2 + (road.rightZ * width) / 2,
      );
      surface.rotation.y = heading;
      surface.receiveShadow = true;
      roads.add(surface);
    }

    // Each Intersection is paved between the Road ends, with rounded kerb corners.
    for (const node of network.nodes) {
      if (node.radius === 0 || node.control.type === 'roundabout') continue;
      const roadsHere = [...node.incoming, ...node.outgoing].map((r) => network.roads[r]);
      const busiest = roadsHere.reduce((a, b) => (a.lanes * a.laneWidth >= b.lanes * b.laneWidth ? a : b));
      // The shape lies in x/y; turned flat, y becomes -z.
      const outline = junctionOutline(network, node).map(([x, z]) => new Vector2(x, -z));
      const pad = new Mesh(
        new ShapeGeometry(new Shape(outline)),
        new MeshLambertMaterial({ color: visualOf(busiest.data.type).color }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = ROAD_TOP;
      pad.receiveShadow = true;
      roads.add(pad);
    }

    roads.add(buildRoundabouts(network, (type) => visualOf(type).color));

    const { dashes, centre, teeth, blocks } = roadMarkings(network);
    const markings = new MeshBasicMaterial({ color: palette.marking });
    for (const [geometry, matrices] of [
      [new BoxGeometry(3, 0.02, 0.15), dashes],
      [new BoxGeometry(3.02, 0.02, 0.15), centre],
      [sharkToothGeometry(), teeth],
      [new BoxGeometry(0.5, 0.02, 0.5), blocks],
      ...[...laneArrows(network)].map(([kind, matrices]) => [arrowGeometry(kind), matrices] as const),
    ] as const) {
      const mesh = new InstancedMesh(geometry, markings, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      roads.add(mesh);
    }
    this.city.add(roads);
  }

  private createVehicleLayer(visual: VehicleVisual): VehicleLayer {
    const capacity = this.options.snapshot.capacity;
    const bodies = new InstancedMesh(
      vehicleBodyGeometry(visual),
      new MeshLambertMaterial({ flatShading: true }),
      capacity,
    );
    // Create the colour buffer now, so the material compiles with per-instance colours from the start.
    bodies.setColorAt(0, this.color.setHex(visual.colors[0]));
    bodies.castShadow = true;
    bodies.frustumCulled = false;
    bodies.count = 0;
    const lamps = lampLayout(visual);
    const brakeLights = new InstancedMesh(
      brakeLightGeometry(visual),
      new MeshBasicMaterial({ color: palette.brakeLight }),
      capacity,
    );
    brakeLights.frustumCulled = false;
    brakeLights.count = 0;
    const wheelGeometry = new CylinderGeometry(visual.wheelRadius, visual.wheelRadius, 0.24, 12).rotateX(
      Math.PI / 2,
    );
    const wheelMaterial = new MeshLambertMaterial({ color: palette.tyre });
    const wheels = () => {
      const mesh = new InstancedMesh(wheelGeometry, wheelMaterial, capacity * 2);
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    };
    const rearWheels = wheels();
    const frontWheels = wheels();
    const indicatorLamp = lamps.indicators[0];
    const indicators = new InstancedMesh(
      new BoxGeometry(indicatorLamp.length, indicatorLamp.height, indicatorLamp.width),
      new MeshBasicMaterial({ color: palette.indicator }),
      capacity * 2,
    );
    indicators.frustumCulled = false;
    indicators.count = 0;
    this.scene.add(bodies, brakeLights, rearWheels, frontWheels, indicators);
    return {
      visual,
      bodies,
      brakeLights,
      rearWheels,
      frontWheels,
      wheelOffsets: {
        front: visual.wheelbase / 2,
        rear: -visual.wheelbase / 2,
        side: visual.width / 2 - 0.08,
        radius: visual.wheelRadius,
      },
      indicators,
      lampOffsets: {
        front: lamps.indicators[0].x,
        rear: lamps.indicators[1].x,
        side: indicatorLamp.z,
        height: indicatorLamp.y,
      },
    };
  }

  private frame = () => {
    if (!this.running) return;
    const now = performance.now();
    this.controls.update((now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.updateVehicles(now);
    this.renderer.render(this.scene, this.camera);

    this.frames++;
    if (now - this.framesSince >= 500) {
      this.options.onFrameStats?.((this.frames * 1000) / (now - this.framesSince));
      this.frames = 0;
      this.framesSince = now;
    }
  };

  private updateVehicles(now: number): void {
    const { snapshot } = this.options;
    const tick = latestTick(snapshot);
    if (tick !== this.seenTick) {
      this.seenTick = tick;
      this.seenAt = now;
    }
    const interval = this.timeScale > 0 ? TICK_MS / this.timeScale : Infinity;
    const alpha = Math.min(1, (now - this.seenAt) / interval);

    const currentSlot = latestSlot(snapshot);
    const previousSlot = (currentSlot + SLOT_COUNT - 1) % SLOT_COUNT;
    const current = snapshot.slots[currentSlot];
    const previous = snapshot.slots[previousSlot];
    const count = highWater(snapshot, currentSlot);
    const previousCount = highWater(snapshot, previousSlot);

    for (const layer of this.layers) {
      if (layer)
        layer.bodies.count =
          layer.brakeLights.count =
          layer.rearWheels.count =
          layer.frontWheels.count =
          layer.indicators.count =
            0;
    }

    for (let i = 0; i < count; i++) {
      const base = i * VEHICLE_STRIDE;
      const type = current[base + FIELD_TYPE];
      if (type < 0) continue;
      const layer = this.layers[type];
      if (!layer) continue;

      let x = current[base + FIELD_X];
      let z = current[base + FIELD_Z];
      let heading = current[base + FIELD_HEADING];
      let steer = current[base + FIELD_STEER];
      const generation = current[base + FIELD_GENERATION];
      // Interpolate only when the previous tick held this same vehicle.
      if (
        i < previousCount &&
        previous[base + FIELD_TYPE] === type &&
        previous[base + FIELD_GENERATION] === generation
      ) {
        const t = alpha;
        x = previous[base + FIELD_X] + (x - previous[base + FIELD_X]) * t;
        z = previous[base + FIELD_Z] + (z - previous[base + FIELD_Z]) * t;
        let turn = heading - previous[base + FIELD_HEADING];
        if (turn > Math.PI) turn -= Math.PI * 2;
        if (turn < -Math.PI) turn += Math.PI * 2;
        heading = previous[base + FIELD_HEADING] + turn * t;
        steer = previous[base + FIELD_STEER] + (steer - previous[base + FIELD_STEER]) * t;
      }

      this.matrix.makeRotationY(heading).setPosition(x, ROAD_TOP, z);
      const n = layer.bodies.count++;
      layer.bodies.setMatrixAt(n, this.matrix);
      const colors = layer.visual.colors;
      layer.bodies.setColorAt(n, this.color.setHex(colors[(i * 5 + generation * 3) % colors.length]));
      if (current[base + FIELD_BRAKING] > 0)
        layer.brakeLights.setMatrixAt(layer.brakeLights.count++, this.matrix);

      const indicator = current[base + FIELD_INDICATOR];
      if (indicator !== 0 && Math.floor((now / 1000) * BLINK_RATE * 2 + i * 0.37) % 2 === 0) {
        const lamp = layer.lampOffsets;
        for (const along of [lamp.front, lamp.rear]) {
          this.wheelLocal.makeTranslation(along, lamp.height, indicator * lamp.side);
          layer.indicators.setMatrixAt(
            layer.indicators.count++,
            this.wheelMatrix.multiplyMatrices(this.matrix, this.wheelLocal),
          );
        }
      }

      const wheel = layer.wheelOffsets;
      for (const side of [-wheel.side, wheel.side]) {
        this.wheelLocal.makeTranslation(wheel.rear, wheel.radius, side);
        layer.rearWheels.setMatrixAt(
          layer.rearWheels.count++,
          this.wheelMatrix.multiplyMatrices(this.matrix, this.wheelLocal),
        );
        this.wheelLocal.makeRotationY(steer).setPosition(wheel.front, wheel.radius, side);
        layer.frontWheels.setMatrixAt(
          layer.frontWheels.count++,
          this.wheelMatrix.multiplyMatrices(this.matrix, this.wheelLocal),
        );
      }
    }

    for (const layer of this.layers) {
      if (!layer) continue;
      layer.bodies.instanceMatrix.needsUpdate = true;
      if (layer.bodies.instanceColor) layer.bodies.instanceColor.needsUpdate = true;
      layer.brakeLights.instanceMatrix.needsUpdate = true;
      layer.rearWheels.instanceMatrix.needsUpdate = true;
      layer.frontWheels.instanceMatrix.needsUpdate = true;
      layer.indicators.instanceMatrix.needsUpdate = true;
    }
  }
}
