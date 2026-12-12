/** The soft colours of the miniature city. */
export const palette = {
  sky: 0xcfe3d4,
  grass: 0xa8d5a2,
  grassDark: 0x8fc48d,
  water: 0x8ec9e0,
  asphalt: 0x6f7480,
  marking: 0xf4f1e8,
  // Dutch houses, softened to fit the miniature look.
  brick: [0xc0735a, 0xa8634f, 0xcb8a62, 0xdcc08e, 0xb35e4c],
  plaster: [0xf1ebdf, 0xe7ddcc],
  roofTile: 0xd27c55,
  roofDarkRed: 0x9e5040,
  roofAnthracite: 0x5c606a,
  roofThatch: 0xb39b6b,
  frameWhite: 0xf7f5ef,
  frameDark: 0x8a909c,
  glass: 0x5d7189,
  door: [0x3a6b55, 0x34557a, 0x8f3a34, 0x3d3f45],
  foliage: [0x6fb07a, 0x5fa36e, 0x82bd76],
  trunk: 0x9b7653,
  brakeLight: 0xff3b30,
  tyre: 0x34363d,
  selection: 0x9aa0a8,
  /** One per approach of the selected Intersection, so the panel and the map show the same colour. */
  approach: {
    red: 0xe5534b,
    green: 0x3fae5a,
    blue: 0x3d7fe0,
    yellow: 0xf2c230,
    purple: 0x9b6fd6,
    orange: 0xf08a3c,
  },
  indicator: 0xffa31a,
  /** Roundabouts: kerbs and raised dividers, the planted central island, the red cycle track. */
  kerb: 0xd9d6cc,
  island: 0x86bf74,
  cycleTrack: 0xb8614a,
} as const;
