# Roundabout catalogue

Every roundabout the game can build, with a code for each layout and an id for each rule, so that
a problem can be reported as `<layout code> <rule id>: what goes wrong`, for example:

> `R4-P-21.21.21.21-C2` **P-2**: the car for X3 leaves straight from the inner lane instead of
> moving to the outer lane first.

Terms follow [GLOSSARY.md](../../GLOSSARY.md). Traffic drives on the right, so Vehicles circulate
**anticlockwise**. The drawings are generated from the codes by `npm run docs:roundabouts`
([scripts/roundabout-diagrams.ts](../../scripts/roundabout-diagrams.ts)); fix a drawing there, not
in the SVG.

How to read the drawings: grey is asphalt, green the central island, white the splitter islands
and markings, red-brown a cycle track. White triangles are shark teeth (give way). Coloured lines
are the paths Vehicles take from one arm; a red circle marks where a path crosses a lane whose
traffic may carry on (a conflict).

> **Status:** this is a design reference, not a description of what the simulation does today.
> The Dutch practice notes are from general knowledge of the CROW guidelines and have not yet
> been checked against a source; check them before modelling a rule from them.

## Reading a code

```
R4-D-22.21.22.21-C2
│  │ │  │  │  │  └─ cycle facility: C0, C1, C2 or C3
│  │ └──┴──┴──┴──── arms in the order N.E.S.W: entry lanes, then exit lanes (00 = no arm)
│  └─────────────── ring: S single lane, D double lane, P spiral, T turbo
└────────────────── number of arms: R3 or R4
```

| Part   | Values                 | Meaning                                                                   |
| ------ | ---------------------- | ------------------------------------------------------------------------- |
| Arms   | `R3`, `R4`             | Three or four arms, always at compass points (N, E, S, W) on the grid.    |
| Ring   | `S`, `D`, `P`, `T`     | How many lanes the ring has and how Vehicles may use them (see below).    |
| Slot   | `11`, `12`, `21`, `22` | Per arm: number of entry lanes, then number of exit lanes.                |
| Slot   | `00`                   | No arm in that direction (only in an `R3` code, exactly once).            |
| Cycles | `C0`, `C1`, `C2`, `C3` | No cycle track, cycle track with priority, without priority, or a tunnel. |

A code describes one orientation: `R3-S-00.11.11.11-C0` (no N arm) and `R3-S-11.11.00.11-C0`
(no S arm) are different codes for the same design turned 180°.

### Names used in the rules

| Name                        | Meaning                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **X1, X2, X3**              | Leave at the first, second or third exit after the entry. With four arms: right, straight, left.                    |
| **XU**                      | Go all the way round and leave at the arm you came from (U-turn).                                                   |
| **left / right entry lane** | The two lanes of a two-lane entry, as seen by the approaching driver.                                               |
| **inner / outer lane**      | The two ring lanes: inner along the island, outer along the edge.                                                   |
| **inner / kerb exit lane**  | The two lanes of a two-lane exit: inner next to the splitter island, kerb on the outside.                           |
| **joint**                   | On P and T: the point at a two-lane exit where the outer lane ends and the inner lane carries on as the outer lane. |

## General rules (G)

- **G-1** Vehicles circulate anticlockwise and enter and leave to the right.
- **G-2** Every entry has shark teeth: entering traffic gives way to all traffic on the ring
  (D1 sign with B6 marking, the usual Dutch arrangement). Traffic on the ring never stops for
  entering traffic.
- **G-3** Exits give way to nothing, except to cyclists at a `C1` crossing (**CY-1**).
- **G-4** Indicate right before leaving. Indicating on entry is not required.
- **G-5** Every arm has a splitter island between its entry and exit lanes.
- **G-6** No stopping and no overtaking on a one-lane ring.

## Number of arms (R3, R4)

Four arms sit at N, E, S and W. A three-arm roundabout leaves one of them out (`00`), so it is
always T-shaped on the grid. With three arms there is no "straight": the movements are X1, X2 and
XU.

| ![R3-S-00.11.11.11-C0](img/r3-s.svg) | ![R3-D-00.21.22.21-C2](img/r3-d.svg) |
| ------------------------------------ | ------------------------------------ |

## Ring types

### S: single-lane ring

![R4-S-11.11.11.11-C0](img/ring-s.svg)

One lane around the island; every arm has one entry and one exit lane. The common roundabout in
Dutch towns, and the one on the roadmap (milestone 1, slice 3).

- **S-1** Every movement (X1–XU) uses the one ring lane; there is nothing to choose.
- **S-2** All arms are `11` (validity rule **V3**).

### D: two-lane ring

![R4-D-22.22.22.22-C2](img/ring-d.svg)

Two lanes around the island separated by a dashed line; drivers may change lanes anywhere. Exits
from the inner lane into a two-lane exit cross the outer lane, which is why the Netherlands has largely replaced this
type with turbo roundabouts. In the game it is the "bad" multilane roundabout that a player can
improve.

- **D-1** Two-lane entry: the right lane is for X1 and X2, the left lane for X2, X3 and XU. With
  three arms: right lane X1, left lane X2 and XU.
- **D-2** One-lane entry: the Vehicle joins the outer lane. For X3 and XU (with three arms: X2 and
  XU) it moves to the inner lane after entering, giving way to traffic in the inner lane.
- **D-3** Lane changes are allowed anywhere on the ring and give way to the traffic in the target
  lane (RVV art. 54).
- **D-4** Before a one-lane exit, inner-lane traffic moves to the outer lane right after the last
  exit before its own, giving way to outer-lane traffic (D-3), and leaves from the outer lane.
- **D-5** Leaving from the inner lane at a two-lane exit goes into the inner exit lane, but
  crosses the path of outer-lane traffic that carries on: the leaving Vehicle gives way to it.
- **D-6** Entering traffic gives way to both ring lanes.

![R4-D-21.21.21.21-C2](img/ring-d-single-exits.svg)

### P: spiral ring

![R4-P-21.21.21.21-C2](img/ring-p.svg)

A two-lane ring like D, but the markings guide inner-lane traffic to the outer lane **before** it
leaves, so nobody leaves across the outer lane. The guide arrows in the inner lane before each
one-lane exit show where.

- **P-1** Entry lane use as **D-1** and **D-2**.
- **P-2** Before a one-lane exit, inner-lane traffic for that exit moves to the outer lane in the
  guided zone, giving way to outer-lane traffic. It never leaves directly from the inner lane.
- **P-3** At a two-lane exit the outer lane is exit only: its marking runs into the kerb exit lane.
  Inner-lane traffic may leave into the inner exit lane, or carry on, and then becomes the outer
  lane without changing lanes (a joint).
- **P-4** Just after a joint a new inner lane opens, which the next entry's left lane joins.
- **P-5** Moving inwards (D-2) is still allowed where the divider is dashed.

![R4-P-22.21.22.21-C2](img/ring-p-two-lane-exits.svg)

### T: turbo ring

![R4-T-22.21.22.21-C2](img/ring-t.svg)

Two lanes separated by raised dividers (light grey in the drawing). Drivers choose their lane
before they enter and cannot change it on the ring. The lanes spiral outward, and at every
two-lane exit the outer lane ends in the exit while the inner lane carries on as the outer lane
(a joint). Which exits a lane reaches therefore follows from where the two-lane exits are.

- **T-1** No lane changes on the ring.
- **T-2** Every entry has two lanes (**V4**): the right lane joins the outer ring lane and gives
  way to it; the left lane crosses the outer lane to join the inner lane and gives way to both.
- **T-3** At a two-lane exit (a joint) the outer lane must leave into the kerb exit lane; the
  inner lane may leave into the inner exit lane or carry on as the outer lane.
- **T-4** At a one-lane exit only the outer lane can leave.
- **T-5** At least one exit has two lanes (**V5**); without a joint the inner lane could never
  leave.

Movements for `R4-T-22.21.22.21` (main road N–S, side roads E–W), which follow from T-3 and T-4:

| From      | Right lane | Left lane  |
| --------- | ---------- | ---------- |
| N, S main | X1, X2     | X2, X3, XU |
| E, W side | X1         | X1, X2, X3 |

![R4-T-22.21.22.21-C2 from the east](img/ring-t-side.svg)

Three-arm turbo: ![R3-T-00.21.22.22-C2](img/r3-t.svg)

## Arms: entry and exit lanes (A)

![R4-D-11.12.21.22-C2](img/arms.svg)

| Slot | Entry   | Exit    | Allowed on |
| ---- | ------- | ------- | ---------- |
| `11` | 1 lane  | 1 lane  | S, D, P    |
| `12` | 1 lane  | 2 lanes | D, P       |
| `21` | 2 lanes | 1 lane  | D, P, T    |
| `22` | 2 lanes | 2 lanes | D, P, T    |

- **A-1** The first digit counts entry lanes, the second exit lanes; `00` means no arm.
- **A-2** A two-lane entry is two lanes all the way along the drawn arm. Where the road behind it
  has one lane, the second lane starts some distance before the roundabout, like a
  [Turn lane](../../GLOSSARY.md); its length is still to be decided.
- **A-3** A two-lane exit narrows back to the number of lanes of the road it feeds; where and how
  it merges is still to be decided.
- **A-4** Two entry lanes are separated by a dashed line: changing lanes on the approach is allowed
  until the shark teeth.

## Cycle facilities (CY)

| ![R4-S-11.11.11.11-C1](img/cycle-c1.svg) | ![R4-S-11.11.11.11-C2](img/cycle-c2.svg) | ![R4-D-22.22.22.22-C3](img/cycle-c3.svg) |
| ---------------------------------------- | ---------------------------------------- | ---------------------------------------- |

| Code | Facility                                           | Dutch practice (to verify)                         |
| ---- | -------------------------------------------------- | -------------------------------------------------- |
| `C0` | None: cyclists ride on the ring among the cars     | Small single-lane roundabouts with little traffic. |
| `C1` | One-way cycle track around, cyclists have priority | Single-lane roundabouts in built-up areas.         |
| `C2` | One-way cycle track around, cyclists give way      | Outside built-up areas, and every multilane ring.  |
| `C3` | Cycle track passes under (or over) the arms        | Busy turbo roundabouts.                            |

- **CY-1** `C1`: cars give way to cyclists on the crossing, both when entering and when leaving.
  The crossing sits about one car length (5 m) back from the ring, so a car leaving the ring can
  wait for cyclists without blocking it.
- **CY-2** `C2`: cyclists give way to cars at every crossing (shark teeth on the cycle track).
- **CY-3** `C3`: cyclists and cars never meet.
- **CY-4** The cycle track is one-way, anticlockwise like the cars.
- **CY-5** `C0`: cyclists are Vehicles on the ring and follow the ring's rules.
- **CY-6** Cycle tracks around the roundabout connect to the cycle paths along each arm; that
  connection is not drawn yet.

## Validity rules (V)

A code is valid only if all of these hold. `validate()` in `src/sim/roundabout.ts` checks them,
for the game and for these drawings.

- **V1** The number of arms in the code matches `R3` or `R4`.
- **V2** Each present arm has 1 or 2 entry lanes and 1 or 2 exit lanes. A one-way street gives an
  arm with 0 one way (`10` only in, `01` only out), never 0 both ways.
- **V3** On `S` every arm is `11` (or `10` or `01` on a one-way street).
- **V4** On `T` every entry has two lanes; an exit-only arm has none.
- **V5** On `T` at least one exit has two lanes.
- **V6** `C1` only on `S`: cyclist priority across a multilane entry or exit is unsafe.
- **V7** _Warning only_: `D`, `P` or `T` with `C0` puts cyclists on a multilane ring; allowed in
  the game as a bad design to improve, never on a model map.
- **V8** From every arm, drivers can reach every other arm (a U-turn may be impossible); with
  one-way arms, every entry reaches every exit. This
  rules out a `T` whose joints leave no lane to some exit, such as `R4-T-22.22.22.22`: there, the
  inner lane turns outer at every arm, so nobody gets past three exits.

### How many layouts there are

| Ring | R4            | R3                       | Cycle options      |
| ---- | ------------- | ------------------------ | ------------------ |
| S    | 1             | 4 (which arm is missing) | C0–C3              |
| D, P | 4⁴ = 256 each | 4 × 4³ = 256 each        | C2, C3 (C0 warned) |
| T    | 2⁴ − 1 = 15   | 4 × (2³ − 1) = 28        | C2, C3 (C0 warned) |

For `T` these are counts before **V8**, which rules some of them out.

## In the game

Tap an intersection of three or four two-way roads and choose **Roundabout**. The panel offers
the ring type, the entry and exit lanes of each arm and the cycle facility, shows the code and a
small drawing, and explains with the rule's id any choice the rules above do not allow. Only a
valid layout is built; the last valid one stays until then. Arms keep their lanes further out and
widen or narrow over a short taper before the ring.

- The ring is simulated as the rules here say: entries give way to the ring (**G-2**); on `D`, `P`
  and `T` drivers keep to the lanes of the tables above, and on `D` leaving from the inner lane
  gives way to the outer lane.
- A driver stuck in a lane that cannot take it where it is going goes round the way its lane can
  instead and finds another way from there.
- A new roundabout starts with each arm's lanes as the street has them, one or two each way: a
  single-lane ring where every street has one lane, else a two-lane ring with a cycle track.
- Where an entry has two lanes, arrows on each lane show the exits it may take: a quarter turn
  for the first exit (right), half for the second (straight on), three quarters for the third
  (left). A one-lane entry has none.
- Drivers wait right at the shark teeth. The cycle crossing lies one car length further out;
  three in four drivers stop before it in a queue rather than on it.
- The cycle facility is **drawn only**: there are no cyclists in the game yet, so no one stops at
  a cycle crossing.
- Debug: `?roundabout=<node>:<code>` builds a roundabout at a node when the game starts.

## Common layouts

| Code                  | What it is                                           | Drawing                                                |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| `R4-S-11.11.11.11-C0` | Quiet neighbourhood roundabout                       | [ring-s](img/ring-s.svg)                               |
| `R4-S-11.11.11.11-C1` | Town roundabout, cyclists first                      | [cycle-c1](img/cycle-c1.svg)                           |
| `R4-S-11.11.11.11-C2` | Roundabout outside town, cyclists give way           | [cycle-c2](img/cycle-c2.svg)                           |
| `R3-S-00.11.11.11-C0` | T-junction roundabout                                | [r3-s](img/r3-s.svg)                                   |
| `R4-D-22.22.22.22-C2` | Old two-lane roundabout, many conflicts              | [ring-d](img/ring-d.svg)                               |
| `R4-D-21.21.21.21-C2` | Two-lane ring with one-lane exits, many lane changes | [ring-d-single-exits](img/ring-d-single-exits.svg)     |
| `R4-P-21.21.21.21-C2` | Spiral markings with one-lane exits                  | [ring-p](img/ring-p.svg)                               |
| `R4-P-22.21.22.21-C2` | Spiral with a main road N–S                          | [ring-p-two-lane-exits](img/ring-p-two-lane-exits.svg) |
| `R4-T-22.21.22.21-C2` | Turbo with a main road N–S                           | [ring-t](img/ring-t.svg)                               |
| `R4-D-22.22.22.22-C3` | Busy multilane roundabout with a cycle tunnel        | [cycle-c3](img/cycle-c3.svg)                           |
| `R3-T-00.21.22.22-C2` | Three-arm turbo                                      | [r3-t](img/r3-t.svg)                                   |

## Not covered yet (reserved)

These are real designs the code does not describe yet. The codes are reserved so they will not
be used for something else.

| Reserved                    | For                                                                         |
| --------------------------- | --------------------------------------------------------------------------- |
| Ring `M`                    | Mini roundabout with a mountable island that trucks and buses drive over.   |
| Ring letters `E`, `K`, `O`  | Turbo variants: egg, knee and rotor turbos, with one-lane entries.          |
| Slot suffix `b`, e.g. `21b` | A right-turn bypass that leaves before the ring.                            |
| `C4`                        | Two-way cycle track around the roundabout.                                  |
| `C5`                        | Cycle lane painted on the ring itself (no longer built in the Netherlands). |
| Suffix `-L`                 | Traffic lights on the roundabout.                                           |
| Suffix `-Z`                 | Zebra crossings on the arms.                                                |
| `R5` and up, angled arms    | More than four arms, or arms not at compass points.                         |
