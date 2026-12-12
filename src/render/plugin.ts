/** The render half of a Plugin (docs/adr/0003). Runs on the main thread. */
export interface RenderPlugin {
  id: string;
  /** Looks for road types, keyed by road type id. */
  roadVisuals?: Record<string, RoadVisual>;
  /** Looks for vehicle types, keyed by vehicle type id. */
  vehicleVisuals?: Record<string, VehicleVisual>;
}

export interface RoadVisual {
  color: number;
  markingColor: number;
}

export interface VehicleVisual {
  /** Metres. */
  length: number;
  width: number;
  /** From the road to the roof. */
  height: number;
  /**
   * The body seen from the side, front to the right: [along, up] points as fractions of length
   * (0 at the rear) and height (0 at the road), in order around the outline.
   */
  profile: [number, number][];
  /** Metres between the axles, matching the simulation's vehicle type. */
  wheelbase: number;
  wheelRadius: number;
  /** Body colours; each vehicle gets one, picked by its slot. */
  colors: number[];
}

export function mergeRenderPlugins(plugins: RenderPlugin[]) {
  const roadVisuals = new Map<string, RoadVisual>();
  const vehicleVisuals = new Map<string, VehicleVisual>();
  for (const plugin of plugins) {
    for (const [id, visual] of Object.entries(plugin.roadVisuals ?? {})) roadVisuals.set(id, visual);
    for (const [id, visual] of Object.entries(plugin.vehicleVisuals ?? {})) vehicleVisuals.set(id, visual);
  }
  return { roadVisuals, vehicleVisuals };
}
