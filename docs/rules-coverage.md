# Traffic rules coverage

[docs/dutch-traffic-rules](dutch-traffic-rules/README.md) is the specification for how traffic
behaves. This map links each rule to the test that checks it, or to the slice where it arrives
([roadmap](roadmap.md)). A rule counts as done only when a test named after its article passes.

Rule tests live in `src/plugins/core/sim/rules.rvv.test.ts`; run them alone with
`npx vitest run rules.rvv`.

## Implemented

| Rule                                                                                                          | Source                                                        | Test                                                                         |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Give way to drivers from the right at an unsigned junction                                                    | [art. 15](dutch-traffic-rules/priority-and-crossings.md)      | `RVV art. 15` (both directions)                                              |
| Turning drivers let oncoming traffic going straight go first                                                  | [art. 18](dutch-traffic-rules/priority-and-crossings.md)      | `RVV art. 18: makes a left turn wait for an oncoming car going straight`     |
| A left turn also waits for an oncoming right turn                                                             | [art. 18](dutch-traffic-rules/priority-and-crossings.md)      | `RVV art. 18: makes a left turn wait for an oncoming car turning right`      |
| Shark teeth (B6) and priority signs (B3–B5): side roads give way                                              | [arts. 62, 80](dutch-traffic-rules/priority-and-crossings.md) | `RVV arts. 62 and 80` (two tests); markings in `src/render/markings.test.ts` |
| Approach a junction where you may have to give way slowly enough to stop; keep the limit on the priority road | [art. 19](dutch-traffic-rules/safe-driving.md)                | `RVV art. 19` (three tests)                                                  |
| Get in the Lane for a turn before the Intersection; a Lane change gives way to the traffic in that Lane       | [arts. 54–55](dutch-traffic-rules/lanes-and-motorways.md)     | `RVV arts. 54–55` (three tests)                                              |
| Indicate before turning and changing Lane                                                                     | [arts. 17, 55](dutch-traffic-rules/lanes-and-motorways.md)    | `RVV arts. 17 and 55` (three tests)                                          |
| Do not enter a junction you would block                                                                       | [art. 14](dutch-traffic-rules/priority-and-crossings.md)      | Indirectly: `drains a saturated Intersection completely`                     |

## Deliberate deviations

| Behaviour                                                                                       | Why                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| After its patience runs out, a driver goes despite a priority driver who is also standing still | The RVV has no answer when four drivers all have someone on their right; real drivers wave each other on (docs/adr/0004). |
| About one driver in five never uses the indicators                                              | Real drivers forget; the puzzle should not let you read every intention. A Driver profile trait.                          |
| Two oncoming left turns: whoever is granted first goes first                                    | The RVV gives neither priority.                                                                                           |

## Planned

| Rule                                                                          | Source                                                                                                                                      | Slice              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Traffic lights; green means go only if the way is clear                       | [signs and signals](dutch-traffic-rules/signs-and-signals.md)                                                                               | 2. Traffic lights  |
| Keep right                                                                    | [art. 3](dutch-traffic-rules/lanes-and-motorways.md)                                                                                        | 3. Lanes           |
| Roundabout (D1): circulation, entry priority from signs or the junction rules | [D1](dutch-traffic-rules/priority-and-crossings.md)                                                                                         | 3. Lanes           |
| Bus lanes and access restrictions                                             | [speed and access](dutch-traffic-rules/speed-and-access.md)                                                                                 | 3. Lanes           |
| Vehicle speed caps (trucks 80 km/h, buses)                                    | [speed and access](dutch-traffic-rules/speed-and-access.md)                                                                                 | 4. More vehicles   |
| Let a bus pull out from a stop inside built-up areas                          | [arts. 52, 54, 56](dutch-traffic-rules/priority-and-crossings.md)                                                                           | 4. More vehicles   |
| Breakdowns and incident duties                                                | [incidents](dutch-traffic-rules/incidents-and-vehicles.md)                                                                                  | 5. Anomalies       |
| Cyclists: priority from the right, turning across a cycle track               | [arts. 15, 18](dutch-traffic-rules/priority-and-crossings.md), [road users](dutch-traffic-rules/road-users.md), [bike lanes](bike-lanes.md) | Later: bicycles    |
| Zebra crossings, pedestrians                                                  | [art. 49](dutch-traffic-rules/priority-and-crossings.md)                                                                                    | Later: pedestrians |

## Out of scope

Trams, priority vehicles with sirens, processions, parking and stopping detail, lighting,
licences and vehicle documents: the city has none of these yet.
