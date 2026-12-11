# Build-time, first-party Plugins with a sim half and a render half

All game content and behaviour (road types, Vehicle types, Driver profiles, weather) is added through Plugins that register with a central registry at build time. A Plugin has a simulation half that runs deterministically inside the simulation worker and a render half that runs on the main thread. The core content is written as Plugins too, so the extension points are exercised from the start.

## Considered Options

- **Runtime-loaded third-party plugins**: would need sandboxing, versioning and a security model we do not need yet. The interface can be opened up later.

## Consequences

- The simulation half of a Plugin may only use the Seeded randomness and simulation time it is given, never `Math.random()` or wall-clock time, or Attempts stop being reproducible.
