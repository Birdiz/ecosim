import type { World } from "./types";
import {
  ecosystemHealth,
  limitingFactor,
  WIN_SCORE,
  HOLD_FLOOR,
  LOSE_SCORE,
  SEASONS_TO_WIN,
  COLLAPSE_SEASONS,
} from "./metrics";

export type GoalPhase = "playing" | "won" | "lost";

export interface GoalState {
  phase: GoalPhase;
  /** Consecutive completed seasons at/above WIN_SCORE (with hysteresis). */
  heldSeasons: number;
  /** Consecutive completed seasons in the Collapsing tier (< LOSE_SCORE). */
  collapseSeasons: number;
  /** Why the held streak last broke, or why the patch is collapsing — for the UI. */
  lastDipReason?: string;
}

export function createGoalState(): GoalState {
  return { phase: "playing", heldSeasons: 0, collapseSeasons: 0 };
}

/**
 * Pure counter logic for ONE completed season, given a numeric health.
 *
 * - Win uses HYSTERESIS: the held streak counts up at/above WIN_SCORE and only
 *   resets when health drops below HOLD_FLOOR — so a score hovering at the line
 *   doesn't flicker the progress bar.
 * - Lose is a short COUNTDOWN of consecutive Collapsing-tier seasons
 *   (health < LOSE_SCORE), cancelled the instant health recovers — so a
 *   transient shock or the natural pre-cascade dip can't instakill.
 * - A stall between the two bands is intentionally neither a win nor a loss.
 */
export function applySeason(
  state: GoalState,
  health: number,
  dipReason = "the balance slipped",
): GoalState {
  if (state.phase !== "playing") return state;

  if (health >= WIN_SCORE) {
    state.heldSeasons += 1;
  } else if (health < HOLD_FLOOR) {
    if (state.heldSeasons > 0) state.lastDipReason = dipReason;
    state.heldSeasons = 0;
  } // between HOLD_FLOOR and WIN_SCORE: hold the streak unchanged

  if (health < LOSE_SCORE) {
    state.collapseSeasons += 1;
    state.lastDipReason = dipReason;
  } else {
    state.collapseSeasons = 0;
  }

  if (state.heldSeasons >= SEASONS_TO_WIN) state.phase = "won";
  else if (state.collapseSeasons >= COLLAPSE_SEASONS) state.phase = "lost";

  return state;
}

/** Advance the goal by one completed season using the live world. */
export function updateGoal(state: GoalState, world: World): GoalState {
  return applySeason(state, ecosystemHealth(world), limitingFactor(world).hint);
}
