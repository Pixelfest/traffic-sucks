# Simulation in Web Workers, data in shared typed arrays

The simulation runs in a Web Worker in fixed time steps, with no dependency on Three.js. Its state lives in flat typed arrays (structure-of-arrays) in `SharedArrayBuffer`s that the renderer reads without copying, and the renderer interpolates between the two most recent ticks. It is written in TypeScript; hot loops are kept simple enough to port to WASM later if measurements demand it.

## Considered Options

- **Rust/WASM from day one**: faster ceiling, but slows iteration before we know where the bottleneck is.
- **Simulation on the main thread with plain objects**: simplest, but competes with rendering and input on phones and cannot scale to multiple cores.

## Consequences

- The site must be served cross-origin isolated (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) for `SharedArrayBuffer` to exist. This rules out hosts that cannot set headers (e.g. plain GitHub Pages) and limits embedding third-party content.
- The design allows splitting the city into regions over several workers later; it starts with one simulation worker.
