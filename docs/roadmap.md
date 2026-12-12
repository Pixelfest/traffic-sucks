# Roadmap

Each milestone ends in something playable in the browser on a phone, and says how to check it.
Terms follow [GLOSSARY.md](../GLOSSARY.md).

## 0. Skeleton (done)

- Simulation in a Web Worker on shared typed arrays, fixed ticks, seeded per-Traveller randomness.
- Plugin registry; the core Plugin adds residential and arterial roads and the car.
- Car following (Intelligent Driver Model) with Driver profiles and brake lights.
- Orthographic city view with instanced houses and trees; touch pan, pinch zoom, 90° turns.
- HUD with pause, 1×/2×/4× and restart; all text through i18next.
- Docker image with nginx sending the cross-origin isolation headers.

**Check:** `npm run check` passes; the page runs at a steady frame rate on a phone.

## 1. Showcase map

The full Showcase map from the brief's first scenario ingredients, still in free play. Built in slices.

1. **Network and Intersections** (done): Roads join at nodes; Trips go from origin to destination
   over the fastest Route. Unmarked Intersections (priority to the right) and priority
   Intersections with shark teeth, through grants and reservations (docs/adr/0004).
2. **Traffic lights**: signal plans as another reason to refuse a grant; stop lines.
3. **Lanes**: turn lanes, lane changes towards the Lane a Movement needs (done: turns only from
   the Lane on their side, Lane changes with signalling and courtesy, indicators); still to come:
   keep right, turn arrows on the road, a bus lane, a single-lane roundabout
   (`R4-S-11.11.11.11` in the [roundabout catalogue](roundabouts/README.md)).
4. **More vehicles**: truck, bus with one Line, two stops and a timetable; a bridge over water.
5. **Anomalies and debug view**: a broken-down car, a reckless driver; show queues, a Traveller's
   Route and Driver profile on tap.
6. **Stress test**: how many vehicles and scenery objects a mid-range phone keeps at 30 fps.

**Check:** every type is on the map and behaves visibly as intended; the same Seed gives the same
Rush hour (automated test); every Trip on a saturated Intersection arrives (automated test); the
stress test numbers are written down.

## 2. First puzzle

The bridge Scenario from the brief: Goals for the bus and the truck, three Interventions
(green time, left-turn ban, bus lane), Attempts replayed with the same Seed and compared
(travel times, where queues formed).

**Check:** a player can see why the bus is late, make one Intervention and see the effect on the street.

## Later

- Route choice with re-routing, Trips derived from the city's use (homes, schools, work, shops).
- Level-of-detail simulation and splitting the city over several workers (docs/adr/0001, 0002).
- Generated maps from a Seed; puzzle checks by headless simulation.
- Bicycles and bike routes, motorways with ramps, multi-lane roads, more public transport.
- Weather and other Plugins.
