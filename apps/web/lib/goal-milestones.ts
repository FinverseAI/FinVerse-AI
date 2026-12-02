/**
 * Goal milestones (item: goals milestones). The progress bar carries
 * tick marks at 25/50/75% and a completion state at 100% — the same
 * marks on the dashboard's GoalProgress bar and on the goals page
 * cards, from this one helper.
 */

export const GOAL_MILESTONES = [25, 50, 75] as const;

export interface GoalMilestone {
  /** Percent along the bar. */
  at: number;
  /** True once the goal's progress has passed the mark. */
  reached: boolean;
}

/** Tick states for a progress percent (null while still loading). */
export function goalMilestones(percent: number | null): GoalMilestone[] {
  return GOAL_MILESTONES.map((at) => ({
    at,
    reached: percent !== null && percent >= at,
  }));
}

/** True once the goal is fully funded (100% or more). */
export function isGoalComplete(percent: number | null): boolean {
  return percent !== null && percent >= 100;
}
