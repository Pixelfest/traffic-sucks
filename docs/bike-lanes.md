# Bike lanes: types, layouts and Dutch rules

Reference for building bicycles and bike infrastructure in the simulation. It gives every
bike lane type and roundabout layout a stable ID (`BL-*`, `RB-*`) and every rule between
cyclists and cars an ID (`BR-*`), so code, tests and Scenarios can point at them, for
example `// BR-04: turning car yields to cyclist going straight`.

Scope:

- Bike lanes on the road itself, only on Roads with one Lane per direction (`BL-1` to `BL-4`).
- Bike paths separate from the road, one direction on each side (`BL-5` to `BL-7`).
- Bike lanes at roundabouts (`RB-1` to `RB-5`).
- Rules between cyclists and cars (`BR-01` to `BR-20`).

Out of scope for now: two-way bike paths on one side of the road, bike lanes on roads with
several Lanes per direction, bicycle bridges and tunnels as Interventions, and mopeds beyond
a note. Legal rules come from the RVV 1990; design values come from the CROW design manual
for cycling (_Ontwerpwijzer fietsverkeer_) and the Duurzaam Veilig road categories. Design
values are typical guidance, not law; treat them as defaults the game may round. The general
rules this builds on are in [docs/dutch-traffic-rules](dutch-traffic-rules/README.md),
especially [priority-and-crossings](dutch-traffic-rules/priority-and-crossings.md) and
[road-users](dutch-traffic-rules/road-users.md).

## Terms

| Term in this doc   | Dutch                  | Meaning                                                                                                                                       |
| ------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Carriageway        | _rijbaan_              | The paved part of the road for vehicles. A bike lane (`BL-1` to `BL-4`) is part of it; a bike path (`BL-5` to `BL-7`) is not.                 |
| Bike lane          | _fietsstrook_          | A strip of the carriageway for cyclists, marked by a white line and bicycle symbols, usually red asphalt. Legally a lane for cyclists.        |
| Advisory bike lane | _fietssuggestiestrook_ | A red or marked strip that looks like a bike lane but has no bicycle symbols and no legal status. Cars may use it as normal carriageway.      |
| Bike path          | _fietspad_             | A separate path for cyclists, physically apart from the carriageway, marked with sign G11, G12a or G13.                                       |
| Verge              | _tussenberm_           | The strip between carriageway and bike path: grass, trees, parking or a kerb.                                                                 |
| Bike crossing      | _fietsoversteek_       | Where a bike path crosses a carriageway, at a side road, roundabout arm or mid-block.                                                         |
| Built-up area      | _bebouwde kom_         | Inside town limits (signs H1/H2). Several rules and design choices differ inside and outside.                                                 |
| Cyclist            | _fietser_              | Rider of a bicycle, including an ordinary e-bike (assist to 25 km/h). In the RVV a cyclist is a driver (_bestuurder_), so driver rules apply. |
| Light moped        | _snorfiets_            | Blue-plate moped, max 25 km/h, normally on the bike path. Not modelled yet.                                                                   |

In the project vocabulary ([GLOSSARY](../GLOSSARY.md)) a bike lane or bike path becomes a
**Lane** that only bicycles may use; a bicycle is a **Vehicle**. A bike lane `BL-1` to
`BL-4` sits inside the same **Road** as the car Lane; a bike path `BL-5` to `BL-7` is best
modelled as its own Road running beside the car Road, because it has its own Intersection
crossings and priority. If either needs a new glossary term (for example _Bike lane_ vs
_Bike path_), add it there first.

## Bike lane types

### Integrated with the road (single-lane roads only)

These share the carriageway with cars. Only use them on Roads with one car Lane per
direction. Typical use: 30–50 km/h streets inside the built-up area and quiet 60 km/h rural
roads. On 50 km/h distributor roads with heavy traffic, and on all 70–80 km/h roads, CROW
prefers a separate bike path (`BL-5`).

#### BL-0 Mixed traffic (no bike lane)

Cyclists ride on the carriageway with cars, keeping right. **This is the default for every
small residential road: those never get a bike lane.**

- Use: all small residential streets, 30 km/h zones, _erven_ (woonerf, walking pace), and a
  _fietsstraat_ (bike street, "car is a guest"; a design, not a legal category, so normal
  rules apply).
- Behaviour: cyclists keep right (`BR-02`). A car that catches up with a cyclist follows at
  bike speed until there is no oncoming traffic, then overtakes on the left using the
  opposite side of the road and moves back right (`BR-10`).
- Included as the baseline every other type is compared with.

#### BL-1 Bike lane with a dashed line (_fietsstrook, onderbroken streep_)

```
 kerb |  bike  :        car lane        |        car lane        :  bike  | kerb
      |  ->    :         ->             |          <-            :   <-   |
      | 1.7-2m :         ~3 m           |                        :        |
```

- Marking: dashed white line (short dashes, 1 m line, 1 m gap), bicycle symbols, usually red
  surface.
- Width: 1.70–2.25 m, 2.00 m preferred; car lane between them often narrow.
- Cars may drive on it when they need to (making room for oncoming traffic, a wide vehicle),
  but must give cyclists on it priority (`BR-07`). No stopping or parking on it (`BR-08`).
- The most common integrated type in Dutch towns.

#### BL-2 Bike lane with a solid line (_fietsstrook, doorgetrokken streep_)

- Marking: solid white line, bicycle symbols, red surface.
- Cars may not cross the line to drive on it (`BR-06`); they may only cross where the line is
  broken, at Intersections and driveways.
- Use where the carriageway is wide enough that cars never need the bike lane.

#### BL-3 Advisory bike lane (_fietssuggestiestrook_)

- Looks like `BL-1` (red or a different surface, sometimes a dashed line) but has **no
  bicycle symbols** and no legal status.
- Legally it is ordinary carriageway: cars may drive, stop and park on it under the normal
  rules. Cyclists are not obliged to use it but keep right anyway.
- Use: where the road is too narrow for a real bike lane.

#### BL-4 Two-minus-one road (_2-1-weg, erftoegangsweg buiten de bebouwde kom_)

```
 verge |  bike/advisory  :   one shared car lane, both directions   :  bike/advisory  | verge
       |      ->         :          <-  and  ->                     :       <-        |
```

- A narrow rural road (usually 60 km/h) with one shared central car lane for both directions
  and an advisory strip (`BL-3` style, dashed line, no centre line) on each side.
- When two cars meet, both move onto the advisory strips; when a cyclist is there, the car
  slows and waits behind the cyclist until it can pass (`BR-07`, `BR-10`).
- Good test case for "cars may use the bike strip but yield to cyclists on it".

### Separate from the road, one direction on each side

A bike path is not part of the carriageway. It runs alongside the car Road, separated by a
verge, and is one-way in the same direction as the adjacent car Lane.

```
 footway | bike path | verge |  car lane  |  car lane  | verge | bike path | footway
         |    ->     |       |    ->      |    <-      |       |    <-     |
         | 2.0-3.0 m | >=1 m |            |            |       |           |
```

#### BL-5 Separated one-way bike path (_vrijliggend eenrichtingsfietspad_)

- Sign: G11 (round blue, bicycle) makes it compulsory for cyclists (`BR-01`). G12a is the
  same but shared with mopeds.
- Width: 2.00 m minimum, 2.50–3.00 m with heavier bike flows (lets cyclists overtake).
- Verge: at least about 0.35–1 m inside built-up areas, wider at higher speeds (CROW
  suggests around 4.5 m or a barrier next to 80 km/h roads).
- Cars may not use it at all. Parking in the verge is common in towns.
- Behaviour at side roads: the path keeps the priority status of the main Road it runs
  beside (`BR-12`). Typically the crossing is set back 2–5 m from the main carriageway
  (_afbuigend_, bent out) so one turning car can wait between the main road and the bike
  crossing without blocking through traffic (see `BR-13`).
- The default Dutch choice for 50 km/h distributor roads and every rural road with 60–80 km/h
  and real traffic.

#### BL-6 Optional bike path (_onverplicht fietspad_)

- Sign: G13 (rectangular sign with the word _fietspad_). Physically like `BL-5`.
- Cyclists may choose the path or the carriageway (`BR-01`). Light mopeds must switch off
  their motor to use it.
- In a simulation this mostly means: route choice allowed on both, most cyclists still take
  the path.

#### BL-7 Bike path at carriageway level with a kerb (_fietspad met band_)

- A one-way bike path separated by a kerb or narrow raised island instead of a wide verge;
  common in dense streets. Legally a bike path (`BL-5`), so the same rules apply.
- Listed separately because the geometry differs: the bike crossing at side roads is
  directly beside the main carriageway (no set-back), so a right-turning car blocks the main
  Lane while it waits for cyclists (`BR-04`). A good source of visible congestion for
  Interventions.

### Choosing a type (Duurzaam Veilig default)

| Road                                             | Speed     | Default bike layout             |
| ------------------------------------------------ | --------- | ------------------------------- |
| Small residential street, 30 zone, woonerf       | 30 / walk | `BL-0` mixed, never a bike lane |
| Busier 30 street, through-route for bikes        | 30        | `BL-0` or `BL-1`                |
| Town distributor road (_gebiedsontsluitingsweg_) | 50        | `BL-5` (`BL-1` if narrow)       |
| Rural access road (_erftoegangsweg_)             | 60        | `BL-4` or `BL-0`                |
| Rural distributor road                           | 70–80     | `BL-5` with wide verge          |
| Motorway / expressway                            | 100+      | No bicycles allowed             |

## Roundabouts

Most Dutch single-lane roundabouts (_enkelstrooks rotonde_) give circulating traffic priority:
every arm has shark teeth and sign B6 for entering cars. The roundabout itself carries sign
D1 (circular arrows, circulate anticlockwise). What differs is where cyclists ride and who
has priority at the bike crossings.

### RB-1 Mixed traffic on the roundabout (_fietsers op de rijbaan_)

- Cyclists ride on the circulating carriageway with cars, no bike lane. Same priority as
  cars: circulating traffic first, entering traffic yields.
- Use: small roundabouts with low car volumes (CROW: roughly below ~6,000 cars a day) and
  low speeds; the narrow single circulating lane keeps cars from overtaking cyclists.
- Simulation: cyclists use the same connectors as cars; cars must not overtake on the
  roundabout.

### RB-2 Bike lane on the roundabout (_fietsstrook op de rotonde_)

- A `BL-1` style ring along the outer edge of the circulating carriageway.
- **Still common in residential areas.** CROW no longer recommends it for new roundabouts,
  because exiting cars cut across cyclists who continue around the ring, but many existing
  ones remain and will for a long time. Treat it as a normal layout on Maps, not an
  exception.
- Rules: exiting car yields to cyclist on the ring (turning across same-road traffic,
  `BR-04`).

### RB-3 Separate bike path, cyclists have priority (_fietsers in de voorrang_)

```
             bike path ring (one-way, anticlockwise, or two-way)
          ______________________________________
         /     car ring (one lane, anticlockwise)\
        |   ____                          ____    |
 bike ==|==|    |  <- crossing 5 m from  |    |===|== bike
        |  | D1 |     car ring edge      |    |   |
        |   ----                          ----    |
         \_______________________________________/
                 ^ arm: car enters, crosses bike ring, then joins car ring
```

- A separate bike path circles the roundabout outside the car ring; at each arm it crosses
  the car entry and exit with shark teeth and B6 facing the **cars** on both entry and exit.
- Bike crossing about 5 m from the circulating carriageway edge: room for one car between
  bike crossing and the ring (exiting car can stop for cyclists without blocking the ring;
  entering car crosses the bike path first, then waits at the ring).
- CROW default **inside the built-up area** since about 2002 (the "uniform priority rule").
  The bike ring is usually one-way in the same direction as the cars; two-way bike rings exist
  but are less safe.
- Rules: entering and exiting cars yield to cyclists on the crossing (`BR-15`); cyclists on
  the ring yield to nothing at the arms.

### RB-4 Separate bike path, cyclists yield (_fietsers uit de voorrang_)

- Same geometry as `RB-3`, but the shark teeth and B6 face the **cyclists**; the crossing has
  no priority marking for cars.
- CROW default **outside the built-up area** (higher car speeds, cars cannot be expected to
  stop). Often with a refuge island in the arm so cyclists cross one direction at a time.
- Rules: cyclists wait for a gap in entering and exiting car traffic (`BR-16`).

### RB-5 Turbo roundabout or multi-lane roundabout with grade separation

- Car traffic on several lanes; cyclists always on a separate path, crossing out of priority
  (`RB-4` rules) or by a tunnel/bridge. Never mixed, never a bike lane.
- Listed for completeness; out of scope until multi-lane roads exist.

### Roundabout summary

| ID     | Where cyclists ride    | Who goes first at the arms        | Default use              |
| ------ | ---------------------- | --------------------------------- | ------------------------ |
| `RB-1` | Car ring, mixed        | Circulating traffic (bike or car) | Small, quiet roundabouts |
| `RB-2` | Bike lane on car ring  | Cyclist on ring vs exiting car    | Residential, existing    |
| `RB-3` | Separate bike ring     | Cyclists                          | Inside built-up area     |
| `RB-4` | Separate bike ring     | Cars                              | Outside built-up area    |
| `RB-5` | Separate path / tunnel | Cars, or no conflict              | Turbo / multi-lane       |

## Traffic rules between cyclists and cars

Article numbers refer to the RVV 1990 ([wetten.overheid.nl/BWBR0004825](https://wetten.overheid.nl/BWBR0004825/)).
Where a rule is design practice rather than law, it says so. Signs, signals and markings
always come before the general rules (art. 62/63), so a traffic light or shark teeth decide
first, then these rules.

### Where cyclists ride

- **BR-01 Use the bike path.** Cyclists must use a compulsory bike path (G11, G12a) where one
  exists; an optional path (G13) may be used. Without a path they ride on the carriageway,
  on a bike lane if there is one. Wide cargo bikes and bike-trailer combinations wider than
  0.75 m may use the carriageway. (art. 5)
- **BR-02 Keep right, two abreast allowed.** Cyclists keep as far right as practicable and
  may ride two abreast, as long as they do not obstruct other traffic more than needed.
  (art. 3)
- **BR-03 One-way exceptions.** A one-way street can allow cyclists in both directions
  (exemption plate "uitgezonderd (brom)fietsers" under sign C2/C3). The opposite-direction
  cyclist then rides on the right of the street against car flow. (arts. 62, 67)

### Turning across cyclists

- **BR-04 Turning cars yield to cyclists going straight.** A car turning right or left yields
  to cyclists on the same road who go straight, whether they ride on a bike lane, a bike path
  beside the road (`BL-5`, `BL-7`) or the carriageway. This is the main car-bike conflict at
  every Intersection. (art. 18)
- **BR-05 Blind-spot risk (design, not law).** The classic crash is a right-turning lorry or
  car hitting a cyclist going straight on its right. In simulation, a right-turning Vehicle
  checks the bike Lane/path behind and beside it before entering the connector, not only in
  front. Advanced stop lines (_opgeplaatste fietsopstelstrook_) and separate signal phases
  exist to reduce it.

### Car use of bike lanes and paths

- **BR-06 Solid line: cars stay off.** Drivers may not cross a solid line, so cars do not
  drive on a `BL-2` bike lane except where the line is broken. Cyclists on the bike lane may
  cross it. (arts. 76–77)
- **BR-07 Dashed line: cars may use it, cyclists first.** On a `BL-1` bike lane or `BL-4`
  advisory strip a car may drive over the line when it needs the space, but must not
  endanger or hinder cyclists on it. Merging into the bike lane is a lane change: yield to
  all traffic in it. (arts. 54–55, general duty art. 5 WVW)
- **BR-08 No stopping on a bike lane.** Stopping is forbidden on a bike lane (`BL-1`,
  `BL-2`) and on a bike path. A `BL-3` advisory strip is normal carriageway, so normal
  stopping and parking rules apply. See
  [stopping-and-parking](dutch-traffic-rules/stopping-and-parking.md).
- **BR-09 Bike paths are closed to cars.** No motor vehicle (other than allowed mopeds and
  disability vehicles) may drive on a bike path (`BL-5`–`BL-7`). (arts. 5–7, signs G11–G13)

### Overtaking

- **BR-10 Overtaking a cyclist.** A car overtakes on the left with enough lateral space
  (guidance: at least about 1–1.5 m), only when there is no oncoming traffic far enough ahead.
  On a residential street (`BL-0`) this means pulling across the centre of the road and back.
  On narrow single-lane roads (`BL-0`, `BL-4`) a car often follows at bike speed for a while.
  (art. 11)
- **BR-11 Cyclists may pass on the right.** Cyclists overtake each other on the left, but may
  pass cars on the right, for example a queue at a red light. (art. 11)

### Priority at Intersections and crossings

- **BR-12 A bike path shares the priority of its road.** A bike path beside a Road belongs
  to that Road. At an Intersection where the main Road has priority (shark teeth or B6 on the
  side road), traffic from the side road also yields to cyclists on the main road's bike path.
  At an equal Intersection the right-hand rule applies to the cyclist as a driver. (arts. 15,
  80; RVV defines a cyclist as a driver, art. 1)
- **BR-13 Set-back crossings (design).** With a `BL-5` bike path bent out by 2–5 m, a car
  turning off the main road first leaves the main Lane, then waits for cyclists (BR-04) in the
  set-back space, then for pedestrians, so through traffic keeps moving. A car coming out of
  the side road first yields to cyclists on the path (BR-12), then waits again at the main
  road. Model this as two conflict points on the car's connector path.
- **BR-14 Right-hand rule includes cyclists.** At an unsigned equal Intersection a car yields
  to a cyclist coming from the right, like any driver. Traffic from an unpaved road yields to
  a cyclist on a paved road. (art. 15)
- **BR-15 Roundabout with cyclists in priority (`RB-3`).** Shark teeth and B6 before the bike
  crossing on both car entry and car exit: cars yield to cyclists on the bike ring. (arts. 62, 80)
- **BR-16 Roundabout with cyclists out of priority (`RB-4`).** Shark teeth and B6 face the
  cyclists: cyclists yield to cars entering and leaving the roundabout. (arts. 62, 80)
- **BR-17 Leaving a driveway or a "continued pavement" exit.** A car leaving or entering a
  driveway or an exit built as a continued footway and bike path (_uitritconstructie_)
  yields to all traffic, including cyclists on the bike lane or path. (art. 54)
- **BR-18 Mid-block bike crossings.** Where a bike path crosses a road between Intersections
  without a signal, the markings decide: shark teeth facing the cyclists (common) mean cars
  go first; a bike crossing with shark teeth facing the cars means cyclists go first. Without
  markings, cyclists coming from a bike path that ends or crosses yield, because joining the
  carriageway is a special manoeuvre. (arts. 54, 80)

### Traffic lights

- **BR-19 Bicycle signals.** A traffic light with a bicycle symbol applies to cyclists (and
  mopeds on the bike/moped path). Without a bicycle light, cyclists follow the general light.
  Common Dutch designs: a separate bike phase, an "all cyclists green at once" phase, and
  bike signals that start a few seconds before cars (head start). (arts. 68–69)
- **BR-20 Right turn on red for cyclists.** A sign under the light ("rechtsaf voor fietsers
  vrij") lets cyclists turn right on red or amber; they then yield to all other traffic.
  (art. 69)

## Examples

| #   | Situation                                                                                                                     | Types / rules            | Expected behaviour                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| E1  | 50 km/h town street with `BL-1`. Car wants to turn right into a side street; cyclist approaches from behind on the bike lane. | `BL-1`, `BR-04`          | Car indicates, slows, lets the cyclist pass on its right, then turns across the bike lane.                              |
| E2  | Same street, oncoming bus. Car moves right onto the dashed bike lane; a cyclist is there.                                     | `BL-1`, `BR-07`          | Car brakes and stays behind or beside the cyclist; it may not squeeze the cyclist. Bus and car pass slowly.             |
| E3  | Same street but `BL-2` (solid line). Same oncoming bus.                                                                       | `BL-2`, `BR-06`          | Car may not use the bike lane; car and bus pass within the car Lanes or the car waits.                                  |
| E4  | Delivery van wants to stop at a shop on a street with `BL-1`.                                                                 | `BR-08`                  | Not allowed on the bike lane; van must find another spot. On a `BL-3` advisory strip it would be allowed.               |
| E5  | Narrow rural `BL-4` road, car behind a cyclist, oncoming car.                                                                 | `BL-4`, `BR-07`, `BR-10` | Car follows at bike speed; once the oncoming car is past and the shared lane is clear, it overtakes with lateral space. |
| E6  | 50 km/h distributor road with `BL-5`, priority over side roads. Car leaves side road.                                         | `BL-5`, `BR-12`, `BR-13` | Car stops for cyclists on the main road's bike path, rolls into the set-back space, then yields to main-road cars.      |
| E7  | Same road, car on main road turns right into side road; the bike crossing is set back 5 m.                                    | `BL-5`, `BR-04`, `BR-13` | Car leaves the main Lane, waits in the set-back space for cyclists; main road traffic is not blocked.                   |
| E8  | Same as E7 but `BL-7` (kerb, no set-back).                                                                                    | `BL-7`, `BR-04`          | Car waits in the main Lane for cyclists; cars behind it queue. A candidate Intervention: rebuild as `BL-5`.             |
| E9  | Unsigned equal 30 km/h Intersection, `BL-0`. Cyclist from the right, car from the left.                                       | `BL-0`, `BR-14`          | Car yields to the cyclist.                                                                                              |
| E10 | Town roundabout `RB-3`. Car exits; cyclist on the bike ring approaches the exit crossing.                                     | `RB-3`, `BR-15`          | Car stops at the shark teeth between ring and crossing (room for one car), cyclist crosses, car leaves.                 |
| E11 | Rural roundabout `RB-4`. Cyclist on the bike ring reaches an arm with cars entering.                                          | `RB-4`, `BR-16`          | Cyclist waits for a gap, crosses to the refuge, then waits for a gap in exiting cars.                                   |
| E12 | Small roundabout `RB-1`. Cyclist circulating, car waiting to enter.                                                           | `RB-1`                   | Car yields to the circulating cyclist as to any circulating Vehicle, then follows it without overtaking.                |
| E13 | Red light, queue of cars, cyclists on `BL-1` with a "rechtsaf voor fietsers vrij" sign.                                       | `BR-11`, `BR-20`         | Cyclists ride past the queue on the right; those turning right go on red after yielding; others wait at the stop line.  |
| E14 | Car leaves a home driveway across a `BL-5` bike path.                                                                         | `BR-17`                  | Car yields to cyclists on the path and to pedestrians, then to traffic on the carriageway.                              |

## Notes for the simulation

These follow [ADR 0004](adr/0004-lane-graph-with-connectors-and-reservations.md) (lane graph
with connectors and reservations). They are suggestions for a future slice, not decisions;
record any decision as a new ADR.

- **Lane access.** Give each Lane an allowed-Vehicle set. `BL-1`/`BL-2`: bicycles only, but
  `BL-1` also allows cars as a temporary overflow (BR-07); `BL-3`/`BL-4` strips allow all.
  Bike paths `BL-5`–`BL-7`: bicycles only, as a separate Road.
- **Conflicts.** A car connector that crosses a bike Lane or bike path creates a conflict
  point. Priority at that point comes from the same per-control-type priority function, with
  inputs: is the bike path part of the priority Road (BR-12), is the car turning off the
  same Road (BR-04), and roundabout variant (BR-15/16).
- **Look behind.** For BR-04, a turning car must reserve or check the bike conflict point
  against cyclists approaching from behind on the same Road, not only oncoming traffic.
- **Set-back space.** For `BL-5` with set-back, the car's connector is split: main Lane ->
  short waiting segment (one car long) -> bike crossing -> side road. Room-for-the-Vehicle
  checks (ADR 0004) then stop a second car from blocking the main Lane.
- **Bicycle Vehicle.** Typical cruising speed 15–20 km/h (e-bike up to 25), much shorter length (~1.8 m) and
  width (~0.75 m), slower acceleration than cars, may ride two abreast and overtake each other on the bike path if it is
  wide enough (≥ 2.5 m).
- **Rule tests.** As in [rules-coverage](rules-coverage.md), name each test after its article
  and this doc's ID, for example `RVV art. 18 (BR-04): makes a right turn wait for a cyclist on the bike lane`.
