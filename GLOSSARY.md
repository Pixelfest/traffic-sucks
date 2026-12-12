# Traffic Sucks

A browser traffic puzzle set in a small, living miniature city. The player watches a Rush hour, finds where traffic gets stuck, makes an Intervention and replays the same Rush hour to compare.

Dutch terms from the original project brief are given in parentheses.

## Maps and play

**Map**:
The physical city: landscape, roads, intersections, buildings and destinations.
_Avoid_: Level, world

**Showcase map**:
A small sandbox Map that contains every road, intersection and vehicle type, used to see and test how each behaves. Has no goals.
_Avoid_: Test level, demo map

**Scenario** _(scenario)_:
A Map together with its Trips, Seed, Goals and allowed Interventions; the unit a puzzle is played on.
_Avoid_: Level, mission

**Rush hour** _(spits)_:
The time window of a Scenario during which its Trips depart and are simulated.
_Avoid_: Peak, wave

**Goal** _(doel)_:
A measurable condition a Scenario asks the player to meet, such as a Line arriving on time or a Trip staying under a travel time.
_Avoid_: Objective, target

**Intervention** _(ingreep)_:
A change the player makes to the road network, such as Turn lanes, a green-time change, a turn ban or a bus lane.
_Avoid_: Edit, modification, action

**Attempt** _(poging)_:
One play-through of a Scenario's Rush hour with a given set of Interventions. Attempts of the same Scenario are directly comparable.
_Avoid_: Run, try, replay

**Seed**:
The value from which all randomness in a Scenario is derived, so that the same Seed and Interventions always produce the same Rush hour.

## Road network

**Road**:
One direction of travel between two points, with one or more Lanes. A two-way street is two Roads side by side.
_Avoid_: Link, edge, segment

**Lane** _(rijstrook)_:
A single file of Vehicles within a Road.
_Avoid_: Track

**Turn lane** _(opstelstrook)_:
An extra Lane on the last stretch of a Road before an Intersection, only for turning left (by the centre line) or right (at the kerb), so turning traffic waits out of the way of through traffic. The player chooses them per approach, with their length, as an Intervention.
_Avoid_: Filter lane, pocket

**Through lane**:
A Lane of a Road that is not a Turn lane.

**Intersection** _(kruispunt)_:
A place where Roads meet and Vehicles may cross, merge or turn. Its control type (unmarked, priority road, traffic lights) decides who goes first.
_Avoid_: Junction, crossing, node

**Movement** _(afslagbeweging)_:
One way through an Intersection, from an incoming Road to an outgoing Road: left, straight or right.
_Avoid_: Turn, manoeuvre

**Priority road** _(voorrangsweg)_:
The Roads through an Intersection that do not yield; the other Roads there yield to them.
_Avoid_: Main road, major road

**Route** _(route)_:
The sequence of Roads a Trip follows from its origin to its destination.
_Avoid_: Path, itinerary

## Traffic

**Traveller**:
A person with a Trip who makes decisions: when to leave, which route to take and how to drive.
_Avoid_: Agent, driver, citizen

**Trip** _(rit)_:
A Traveller's journey from an origin to a destination with a departure time.
_Avoid_: Journey

**Vehicle**:
Anything that moves on the road network: car, bus, truck, bicycle. A car is driven by its Traveller; a bus follows its Line.
_Avoid_: Agent, car (as the general term)

**Vehicle category**:
A group of Vehicle types a Trip can ask for, such as Personal vehicle; each Traveller then gets one type from it, the common ones more often.
_Avoid_: Vehicle class

**Personal vehicle** _(personenauto)_:
The Vehicle category of private cars driven by their Traveller. Its types are body styles: hatchback, station wagon, MPV and coupé.
_Avoid_: Car (as a category), passenger car

**Line** _(lijn)_:
A fixed public transport route with stops and a timetable, served by buses.
_Avoid_: Route, service

**Driver profile**:
The set of driving traits a Traveller has, such as speed preference, gap acceptance and patience, varied randomly per Traveller.
_Avoid_: Personality, behaviour type

**Anomaly**:
A seeded unusual event during a Rush hour, such as a breakdown or a reckless driver. Repeats identically in every Attempt with the same Seed.
_Avoid_: Incident, random event

## Extension

**Plugin**:
A self-contained module that adds content or behaviour to the game, such as a Vehicle type or weather. The core road and vehicle types are Plugins too.
_Avoid_: Mod, extension, add-on
