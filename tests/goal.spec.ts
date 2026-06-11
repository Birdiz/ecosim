import { describe, it, expect } from "vitest";
import {
  ecosystemHealth,
  healthBreakdown,
  LOSE_SCORE,
  SEASONS_TO_WIN,
  COLLAPSE_SEASONS,
} from "../src/sim/metrics";
import { createGoalState, applySeason, updateGoal } from "../src/sim/goal";
import { uniformWorld, run } from "./helpers";

const balancedWeb = () =>
  uniformWorld({
    soil: 0.6,
    moisture: 0.6,
    contamination: 0,
    pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1, wolf: 0.05 },
  });

describe("health calibration (against the real sim)", () => {
  it("a — a balanced, wolf-controlled web reaches Thriving", () => {
    const w = balancedWeb();
    run(w, 400);
    const b = healthBreakdown(w);
    expect(b.score).toBeGreaterThanOrEqual(75);
    expect(b.tier).toBe("thriving");
  });

  it("c — a deer-overbrowse plateau (no wolf) stalls in the middle, never wins or loses", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1 },
    });
    run(w, 300);
    const h = ecosystemHealth(w);
    expect(h).toBeGreaterThan(45);
    expect(h).toBeLessThan(60); // the cascade is mandatory to cross the win line

    const g = createGoalState();
    for (let s = 0; s < 30; s++) updateGoal(g, w);
    expect(g.phase).toBe("playing");
    expect(g.heldSeasons).toBe(0);
  });

  it("h — purity is ~0.66 at the natural 0.075 contamination floor", () => {
    const w = uniformWorld({ contamination: 0.075 });
    expect(healthBreakdown(w).purity).toBeCloseTo((0.22 - 0.075) / 0.22, 2);
  });

  it("g — sub-scores stay in [0,1], score in [0,100], balance finite with no deer", () => {
    const worlds = [
      uniformWorld({}),
      balancedWeb(),
      uniformWorld({ soil: 0.2, contamination: 0.5, pops: { deer: 0 } }),
    ];
    for (const w of worlds) {
      const b = healthBreakdown(w);
      for (const k of ["cover", "biodiversity", "soil", "purity", "balance"] as const) {
        expect(b[k]).toBeGreaterThanOrEqual(0);
        expect(b[k]).toBeLessThanOrEqual(1);
      }
      expect(b.score).toBeGreaterThanOrEqual(0);
      expect(b.score).toBeLessThanOrEqual(100);
      expect(Number.isFinite(b.balance)).toBe(true);
    }
  });
});

describe("win / lose state machine", () => {
  it("b — a degraded patch collapses and is lost within COLLAPSE_SEASONS", () => {
    const w = uniformWorld({
      soil: 0.2,
      moisture: 0.5,
      contamination: 0.2,
      pops: { tree: 0.12, shrub: 0.05 },
    });
    run(w, 120);
    expect(ecosystemHealth(w)).toBeLessThan(LOSE_SCORE);

    const g = createGoalState();
    for (let s = 0; s < COLLAPSE_SEASONS; s++) updateGoal(g, w);
    expect(g.phase).toBe("lost");
  });

  it("d — holding Thriving for SEASONS_TO_WIN wins; a single dip resets the streak", () => {
    const g = createGoalState();
    for (let i = 0; i < SEASONS_TO_WIN; i++) applySeason(g, 90);
    expect(g.phase).toBe("won");

    const g2 = createGoalState();
    for (let i = 0; i < 6; i++) applySeason(g2, 90);
    expect(g2.heldSeasons).toBe(6);
    applySeason(g2, 54); // below HOLD_FLOOR, above LOSE: streak resets, no collapse
    expect(g2.heldSeasons).toBe(0);
    expect(g2.phase).toBe("playing");
  });

  it("e — hysteresis: a score in [70,75) holds the streak; only <70 resets it", () => {
    const g = createGoalState();
    for (let i = 0; i < 5; i++) applySeason(g, 90);
    expect(g.heldSeasons).toBe(5);
    applySeason(g, 72); // in the hysteresis band: unchanged
    expect(g.heldSeasons).toBe(5);
    applySeason(g, 69); // below HOLD_FLOOR: reset
    expect(g.heldSeasons).toBe(0);
  });

  it("f — sustained collapse loses after COLLAPSE_SEASONS", () => {
    const g = createGoalState();
    for (let i = 0; i < COLLAPSE_SEASONS; i++) applySeason(g, 10);
    expect(g.phase).toBe("lost");
  });

  it("i — a transient collapsing dip is cancelled by recovery (no false loss)", () => {
    const g = createGoalState();
    applySeason(g, 10); // collapsing 1
    applySeason(g, 10); // collapsing 2
    expect(g.collapseSeasons).toBe(2);
    applySeason(g, 30); // recovered above LOSE_SCORE: countdown cancels
    expect(g.collapseSeasons).toBe(0);
    expect(g.phase).toBe("playing");
  });
});
