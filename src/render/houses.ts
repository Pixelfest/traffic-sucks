import {
  BufferGeometry,
  ConeGeometry,
  Float32BufferAttribute,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type { Network, NetRoad } from '../sim/network';
import { Rng } from '../sim/rng';
import { palette } from './palette';

/**
 * Simple Dutch houses along residential streets. Each street gets one style, the way Dutch
 * neighbourhoods are usually built: terraced rows, 1930s semis, narrow town houses, flat-roofed
 * modern rows, and now and then a farmhouse.
 *
 * Pure planning (no WebGL): the result is a list of instances per shape, so placement is tested
 * in Node. Every house is drawn from four instanced shapes, whatever the style.
 */

/**
 * `window` and `panel` are flat quads on the facade (two triangles each, no shadows): a window
 * draws its frame and glass from one tiny shared texture, tinted by the instance colour.
 */
export type HouseShape = 'box' | 'roofSlopes' | 'gableEnds' | 'hipRoof' | 'window' | 'panel';

export interface HouseInstance {
  matrix: Matrix4;
  color: number;
}

/** A house lot on the ground: centre, half sizes along and across the street, and heading. */
export interface Footprint {
  x: number;
  z: number;
  halfFrontage: number;
  halfDepth: number;
  dirX: number;
  dirZ: number;
}

export interface HousePlan {
  instances: Record<HouseShape, HouseInstance[]>;
  footprints: Footprint[];
  /** Style per street, for tests and debugging. */
  styles: Map<string, StyleName>;
}

export type StyleName = 'row' | 'semi' | 'townhouse' | 'modern' | 'farm';

/** Adds one shape in the lot's own frame: x along the street, z from the front facade inwards, y up. */
type Add = (
  shape: HouseShape,
  at: [number, number, number],
  size: [number, number, number],
  color: number,
  turned?: boolean,
) => void;

interface Style {
  frontage: number;
  depth: number;
  build(add: Add): void;
}

/** Metres of front garden between the road edge and the facade. */
const SETBACK = 4;
const STYLE_WEIGHTS: [StyleName, number][] = [
  ['row', 3],
  ['semi', 2],
  ['townhouse', 2],
  ['modern', 2],
  ['farm', 1],
];

/** `isClear(x, z, margin)` says whether a point is away from roads, Intersections and water. */
export function planHouses(
  network: Network,
  seed: number,
  isClear: (x: number, z: number, margin: number) => boolean,
): HousePlan {
  const plan: HousePlan = {
    instances: { box: [], roofSlopes: [], gableEnds: [], hipRoof: [], window: [], panel: [] },
    footprints: [],
    styles: new Map(),
  };

  for (const road of network.roads) {
    if (road.data.type !== 'residential') continue;
    // Both sides of a street share its style: `u1-u2.ab` and `u1-u2.ba` are one street.
    const street = road.id.replace(/\.(ab|ba)$/, '');
    if (!plan.styles.has(street)) plan.styles.set(street, pickStyle(Rng.stream(seed, `street:${street}`)));
    const styleName = plan.styles.get(street)!;
    const rng = Rng.stream(seed, `houses:${road.id}`);
    const roadWidth = road.lanes * road.laneWidth;

    let along = 4;
    while (along < road.length - 4) {
      const style = STYLES[styleName](rng);
      if (along + style.frontage > road.length - 2) break;
      const centreAlong = along + style.frontage / 2;
      const footprint: Footprint = {
        x: road.startX + road.dirX * centreAlong + road.rightX * (roadWidth + SETBACK + style.depth / 2),
        z: road.startZ + road.dirZ * centreAlong + road.rightZ * (roadWidth + SETBACK + style.depth / 2),
        halfFrontage: style.frontage / 2,
        halfDepth: style.depth / 2,
        dirX: road.dirX,
        dirZ: road.dirZ,
      };
      if (
        corners(footprint, 0).every(([x, z]) => isClear(x, z, 1)) &&
        !plan.footprints.some((f) => overlaps(f, footprint))
      ) {
        plan.footprints.push(footprint);
        style.build(lotAdder(plan, road, centreAlong, roadWidth + SETBACK));
        along += style.frontage + (styleName === 'farm' ? rng.range(15, 25) : rng.range(2, 5));
      } else {
        along += 3;
      }
    }
  }
  return plan;
}

function pickStyle(rng: Rng): StyleName {
  const total = STYLE_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng.next() * total;
  for (const [name, weight] of STYLE_WEIGHTS) {
    roll -= weight;
    if (roll < 0) return name;
  }
  return 'row';
}

function lotAdder(plan: HousePlan, road: NetRoad, along: number, setback: number): Add {
  const heading = Math.atan2(-road.dirZ, road.dirX);
  const lot = new Matrix4()
    .makeRotationY(heading)
    .setPosition(
      road.startX + road.dirX * along + road.rightX * setback,
      0,
      road.startZ + road.dirZ * along + road.rightZ * setback,
    );
  const up = new Vector3(0, 1, 0);
  return (shape, [x, y, z], [sx, sy, sz], color, turned = false) => {
    const local = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(up, turned ? Math.PI / 2 : 0),
      new Vector3(sx, sy, sz),
    );
    plan.instances[shape].push({ matrix: new Matrix4().multiplyMatrices(lot, local), color });
  };
}

const pick = <T>(rng: Rng, items: readonly T[]): T => items[rng.int(items.length)];

/** A window on the front facade: a frame with glass set just in front of it. */
/** A window on the front facade; `frame` tints the whole window (white frames stay untinted). */
function window(add: Add, x: number, bottom: number, width: number, height: number, frame: number): void {
  add('window', [x, bottom, -0.05], [width, height, 1], frame);
}

function door(add: Add, x: number, rng: Rng): void {
  add('panel', [x, 0, -0.05], [1, 2.1, 1], pick(rng, palette.door));
}

/** A pitched roof over a block, ridge along the street, gable ends in the wall colour. */
function gableRoof(
  add: Add,
  width: number,
  depth: number,
  wallHeight: number,
  height: number,
  roof: number,
  wall: number,
) {
  add('roofSlopes', [0, wallHeight, depth / 2], [width + 0.4, height, depth + 0.8], roof);
  add('gableEnds', [0, wallHeight, depth / 2], [width, height, depth], wall);
}

const STYLES: Record<StyleName, (rng: Rng) => Style> = {
  /** Terraced row (rijtjeshuizen): two storeys, one long roof with the ridge along the street. */
  row(rng) {
    const units = 4 + rng.int(3);
    const unit = 5.4;
    const depth = 9;
    const wallHeight = 5.6;
    const brick = pick(rng, palette.brick);
    const roof = pick(rng, [palette.roofTile, palette.roofAnthracite]);
    return {
      frontage: units * unit,
      depth,
      build(add) {
        add('box', [0, 0, depth / 2], [units * unit, wallHeight, depth], brick);
        gableRoof(add, units * unit, depth, wallHeight, 3.4, roof, brick);
        for (let i = 0; i < units; i++) {
          const x = -(units * unit) / 2 + unit * (i + 0.5);
          door(add, x - 1.7, rng);
          window(add, x + 0.6, 0.9, 2.4, 1.5, palette.frameWhite);
          window(add, x - 1.2, 3.4, 1.1, 1.3, palette.frameWhite);
          window(add, x + 1.2, 3.4, 1.1, 1.3, palette.frameWhite);
        }
      },
    };
  },

  /** 1930s semi-detached pair (twee-onder-een-kap) under one hipped roof. */
  semi(rng) {
    const width = 13;
    const depth = 9;
    const wallHeight = 5.4;
    const brick = pick(rng, palette.brick);
    const roof = pick(rng, [palette.roofDarkRed, palette.roofAnthracite, palette.roofTile]);
    return {
      frontage: width,
      depth,
      build(add) {
        add('box', [0, 0, depth / 2], [width, wallHeight, depth], brick);
        add('hipRoof', [0, wallHeight, depth / 2], [width + 0.8, 4.2, depth + 0.8], roof);
        for (const side of [-1, 1]) {
          door(add, side * 5.3, rng);
          window(add, side * 2.6, 0.9, 2.4, 1.7, palette.frameWhite);
          window(add, side * 1.8, 3.3, 1.0, 1.2, palette.frameWhite);
          window(add, side * 4.2, 3.3, 1.0, 1.2, palette.frameWhite);
        }
      },
    };
  },

  /** Narrow, tall town houses (herenhuizen) with their gables facing the street. */
  townhouse(rng) {
    const units = Array.from({ length: 3 + rng.int(3) }, () => ({
      width: rng.range(4.6, 5.8),
      height: rng.range(7, 8.8),
      wall: pick(rng, [...palette.brick, ...palette.plaster]),
      roof: pick(rng, [palette.roofAnthracite, palette.roofDarkRed]),
    }));
    const frontage = units.reduce((sum, u) => sum + u.width, 0);
    const depth = 11;
    return {
      frontage,
      depth,
      build(add) {
        let x = -frontage / 2;
        for (const u of units) {
          const cx = x + u.width / 2;
          add('box', [cx, 0, depth / 2], [u.width, u.height, depth], u.wall);
          add('roofSlopes', [cx, u.height, depth / 2], [depth + 0.6, 3, u.width + 0.2], u.roof, true);
          add('gableEnds', [cx, u.height, depth / 2], [depth, 3, u.width], u.wall, true);
          door(add, cx - u.width / 4, rng);
          window(add, cx + u.width / 4, 0.9, 1.0, 1.7, palette.frameWhite);
          for (let floor = 1; floor * 2.9 + 1.9 < u.height; floor++) {
            window(add, cx - u.width / 4, floor * 2.9 + 0.3, 0.9, 1.6, palette.frameWhite);
            window(add, cx + u.width / 4, floor * 2.9 + 0.3, 0.9, 1.6, palette.frameWhite);
          }
          window(add, cx, u.height + 0.6, 0.8, 1.1, palette.frameWhite);
          x += u.width;
        }
      },
    };
  },

  /** A recent row with flat roofs, light walls, big windows and dark frames. */
  modern(rng) {
    const units = 3 + rng.int(3);
    const unit = 5.4;
    const depth = 9;
    const wallHeight = 6.2;
    const wall = pick(rng, [...palette.plaster, palette.brick[3]]);
    return {
      frontage: units * unit,
      depth,
      build(add) {
        add('box', [0, 0, depth / 2], [units * unit, wallHeight, depth], wall);
        add(
          'box',
          [0, wallHeight, depth / 2],
          [units * unit + 0.3, 0.35, depth + 0.3],
          palette.roofAnthracite,
        );
        for (let i = 0; i < units; i++) {
          const x = -(units * unit) / 2 + unit * (i + 0.5);
          door(add, x - 1.8, rng);
          window(add, x + 0.7, 0.4, 2.6, 2.1, palette.frameDark);
          window(add, x, 3.5, 3.6, 1.5, palette.frameDark);
        }
      },
    };
  },

  /** A farmhouse (boerderij): low walls under a big, steep roof, gable to the street. */
  farm(rng) {
    const width = 11;
    const depth = 20;
    const wallHeight = 3.2;
    const wall = pick(rng, palette.brick);
    const roof = pick(rng, [palette.roofThatch, palette.roofThatch, palette.roofAnthracite]);
    return {
      frontage: width,
      depth,
      build(add) {
        add('box', [0, 0, depth / 2], [width, wallHeight, depth], wall);
        add('roofSlopes', [0, wallHeight, depth / 2], [depth + 0.8, 6.5, width + 1.2], roof, true);
        add('gableEnds', [0, wallHeight, depth / 2], [depth, 6.5, width], wall, true);
        door(add, -3, rng);
        window(add, 0.5, 0.8, 1.2, 1.4, palette.frameWhite);
        window(add, 3.2, 0.8, 1.2, 1.4, palette.frameWhite);
        window(add, 0, 4.2, 1.0, 1.2, palette.frameWhite);
      },
    };
  },
};

/** The four ground corners of a footprint, grown by `margin`. */
export function corners(f: Footprint, margin: number): [number, number][] {
  const a = f.halfFrontage + margin;
  const b = f.halfDepth + margin;
  const rightX = -f.dirZ;
  const rightZ = f.dirX;
  return [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ].map(([u, v]) => [f.x + f.dirX * u + rightX * v, f.z + f.dirZ * u + rightZ * v]);
}

/** Whether two footprints overlap (separating axis test on their rectangles). */
export function overlaps(a: Footprint, b: Footprint, margin = 1): boolean {
  const ca = corners(a, margin);
  const cb = corners(b, 0);
  for (const f of [a, b]) {
    for (const [axisX, axisZ] of [
      [f.dirX, f.dirZ],
      [-f.dirZ, f.dirX],
    ]) {
      const project = (points: [number, number][]) => points.map(([x, z]) => x * axisX + z * axisZ);
      const pa = project(ca);
      const pb = project(cb);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  }
  return true;
}

/** Whether a point lies inside a footprint grown by `margin`. */
export function insideFootprint(f: Footprint, x: number, z: number, margin: number): boolean {
  const dx = x - f.x;
  const dz = z - f.z;
  const along = dx * f.dirX + dz * f.dirZ;
  const across = dx * -f.dirZ + dz * f.dirX;
  return Math.abs(along) <= f.halfFrontage + margin && Math.abs(across) <= f.halfDepth + margin;
}

/** Two sloped roof faces over a 1 × 1 base, ridge along x at height 1. */
export function roofSlopesGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  // prettier-ignore
  g.setAttribute('position', new Float32BufferAttribute([
    -0.5, 0, -0.5,  -0.5, 1, 0,  0.5, 1, 0,     -0.5, 0, -0.5,  0.5, 1, 0,  0.5, 0, -0.5,
    -0.5, 0, 0.5,   0.5, 1, 0,   -0.5, 1, 0,    -0.5, 0, 0.5,   0.5, 0, 0.5,  0.5, 1, 0,
  ], 3));
  g.computeVertexNormals();
  return g;
}

/** The two triangular gable walls closing the ends of `roofSlopesGeometry`. */
export function gableEndsGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  // prettier-ignore
  g.setAttribute('position', new Float32BufferAttribute([
    -0.5, 0, -0.5,  -0.5, 0, 0.5,  -0.5, 1, 0,
    0.5, 0, -0.5,   0.5, 1, 0,     0.5, 0, 0.5,
  ], 3));
  g.computeVertexNormals();
  return g;
}

/** A 1 × 1 quad standing on its bottom edge, facing the street (-z in the lot frame). */
export function facadeQuadGeometry(): BufferGeometry {
  return new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(Math.PI);
}

/** A pyramid over a 1 × 1 base with height 1, for hipped roofs. */
export function hipRoofGeometry(): BufferGeometry {
  return new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
}
