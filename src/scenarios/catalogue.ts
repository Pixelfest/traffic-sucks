import type { ScenarioData } from '../sim/scenario';
import { crossingGoal, crossingScenario } from './crossing';
import { showcaseScenario } from './showcase';
import { twoWayGoal, twoWayScenario } from './twoWay';

/**
 * A puzzle's Goal: get every car of the Rush hour to its destination fast. Each threshold is the
 * most seconds, from the start of the Rush hour until the last car leaves the map, for that many
 * stars.
 */
export interface Goal {
  stars: { three: number; two: number; one: number };
}

/** A Scenario the player can open, with its Goal if it is a puzzle and where the camera starts. */
export interface CatalogueEntry {
  id: string;
  scenario: ScenarioData;
  goal?: Goal;
  focus?: { node: string; zoom: number };
}

export const CATALOGUE: CatalogueEntry[] = [
  { id: 'showcase', scenario: showcaseScenario },
  { id: 'crossing', scenario: crossingScenario, goal: crossingGoal, focus: { node: 'x', zoom: 2.5 } },
  { id: 'two-way', scenario: twoWayScenario, goal: twoWayGoal, focus: { node: 'x', zoom: 2.5 } },
];

/** Stars for finishing in `seconds`: 0 to 3. */
export function starsFor(goal: Goal, seconds: number): number {
  if (seconds <= goal.stars.three) return 3;
  if (seconds <= goal.stars.two) return 2;
  if (seconds <= goal.stars.one) return 1;
  return 0;
}
