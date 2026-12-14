# Traffic Sucks

A cosy traffic puzzle in the browser: watch a miniature city's rush hour, find where it jams,
change the road network and replay the same rush hour. See [PROJECTBRIEF.md](PROJECTBRIEF.md) for
the idea, [docs/roadmap.md](docs/roadmap.md) for what comes next.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # types, lint, formatting and tests (about a second)
npm run sim:stats   # run a rush hour headless: travel times, worst waits, sim speed
npm run puzzle:solve   # play every layout of the One-way crossing puzzle: its three-star time
```

Open `http://localhost:5173/?scenario=crossing` for the One-way crossing puzzle, or pick it from the Map
menu. Open `http://localhost:5173/?focus=u1&zoom=4` to start the camera on a node of the map, such as an
Intersection you are working on.

Traffic behaviour follows [docs/dutch-traffic-rules](docs/dutch-traffic-rules/README.md);
[docs/rules-coverage.md](docs/rules-coverage.md) maps each rule to its test.
Bike lane types, roundabout layouts and car–bike rules are in [docs/bike-lanes.md](docs/bike-lanes.md).

Desktop controls: drag to pan, scroll to zoom, Q and E to turn the view.
Touch: one finger pans, pinch zooms, twist with two fingers to turn.

## Layout

| Folder          | What lives there                                                                          |
| --------------- | ----------------------------------------------------------------------------------------- |
| `src/sim`       | The simulation: deterministic, no Three.js, runs in a Web Worker                          |
| `src/render`    | Three.js city view, reads the simulation's shared snapshot                                |
| `src/ui`        | Preact HUD                                                                                |
| `src/i18n`      | Translations; all user-facing text goes through keys                                      |
| `src/plugins`   | Plugins, each with a `sim` and a `render` half; register them in `sim.ts` and `render.ts` |
| `src/scenarios` | Scenario data and builder helpers                                                         |
| `deploy`        | nginx configs for the container and the front proxy                                       |
| `docs/adr`      | Architecture decisions                                                                    |

Lint rules keep simulation code free of Three.js, UI, `Math.random()` and wall-clock time, so
every Attempt with the same Seed plays out identically.

## Deploy

```sh
docker compose up -d --build   # serves on 127.0.0.1:8102
```

Put [deploy/nginx.front.example.conf](deploy/nginx.front.example.conf) in front for TLS. The page
needs the cross-origin isolation headers the container sends; the front proxy must pass them through.
