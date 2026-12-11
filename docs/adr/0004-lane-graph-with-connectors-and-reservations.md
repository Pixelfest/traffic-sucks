# Lane graph with connectors and intersection reservations

Roads join at Intersections. From the Scenario we build a lane graph once, in pure simulation code: every Lane is a segment, and every allowed movement across an Intersection is a curved _connector_ segment from an incoming Lane to an outgoing one. Vehicles always sit on exactly one segment, and the renderer, scenery and simulation all read their geometry from this one network.

A Vehicle must be _granted_ its next connector before it crosses the stop line. A grant reserves the connector until the Vehicle has left it, and is refused while:

- a conflicting connector (crossing, or merging into the same Lane) is reserved;
- a Vehicle with priority is about to use a conflicting connector within the Traveller's accepted gap;
- the Lane after the connector has no room for the Vehicle (so nobody blocks the Intersection).

Who has priority is answered by one function per Intersection control type, supplied by the active traffic rules Plugin (Dutch rules by default). Grants are processed in a fixed order (longest waiting first, then Traveller index), and each grant applies immediately, so the result is deterministic. A Traveller that has waited longer than its patience ignores priority Vehicles that are themselves standing still, which breaks the four-way "everyone yields to the right" deadlock the way real drivers do.

## Considered Options

- **Free-form collision avoidance at intersections** (vehicles steer around each other): realistic-looking but non-deterministic in practice, expensive, and hard to reason about for puzzles.
- **Intersections as single queues with a service rate** (queue model): cheap, but cannot show who waits for whom, which is the point of the game.

## Consequences

- Turn lanes and lane changes (milestone 1, later slice) become choosing the right incoming Lane for the next connector.
- Traffic lights become another reason to refuse a grant, not a separate system.
