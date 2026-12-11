# Agent-based microscopic traffic simulation

Every Vehicle is simulated individually with its own position along a lane, and every Traveller makes its own decisions at three levels: Trip (when and where), route (which path) and driving (speed, gaps, patience from its Driver profile). We chose this over a cheaper queue-based (mesoscopic) model because the game depends on visible cause and effect on the street (brake lights, queues forming and shifting) and on realistic, varied behaviour.

## Consequences

- Route choice is the dominant cost in a large city, not vehicle movement. Re-routing happens only at intersections and only when the expected delay crosses a threshold.
- A large city will likely need level-of-detail simulation later: full microscopic simulation near the camera or puzzle area, a queue model elsewhere.
- Each Traveller gets its own seeded random stream, so one Traveller changing its choices after an Intervention does not reshuffle everyone else's randomness. This keeps Attempts comparable.
