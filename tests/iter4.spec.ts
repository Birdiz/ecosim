import { describe, it, expect } from "vitest";
import { meanPops, ecosystemHealth, recognizedBiomes, WIN_SCORE } from "../src/sim/metrics";
import { uniformWorld, run } from "./helpers";
import { step } from "../src/sim/step";
import type { World } from "../src/sim/types";

// ===========================================================================
// Iteration 4 — "realistic succession". Introducing a woody species into a
// running grass→rabbit→fox meadow must trigger a SLOW, legible succession, not
// an instant collapse of the food chain. Design decisions locked with the
// player:
//   * Forced march to forest: once a woody species is present the climax is
//     forest; herbivory SLOWS the march but never permanently arrests it.
//   * Rabbits browse woody seedlings: a brake on shrub recruitment AND a
//     fallback food so the rabbit→fox chain bends instead of breaking.
//   * No spontaneous seed-rain: a woody-FREE meadow stays a meadow forever
//     (the iter-3 meadow win is preserved untouched).
// These are FIXED acceptance criteria; the sim is tuned to satisfy them.
// ===========================================================================

/** A restored grassland — the canonical "meadow" substrate (same as iter-3). */
const meadowGround = () => ({ soil: 0.6, moisture: 0.6, contamination: 0 });

/** Set a population on every cell (simulates a uniform introduction). */
function inject(w: World, pops: Record<string, number>): void {
  for (const c of w.cells) for (const k in pops) (c.pop as Record<string, number>)[k] = pops[k];
}

/** Run `ticks`, returning the minimum mean density `id` reaches along the way. */
function minDuring(w: World, id: "rabbit" | "fox", ticks: number): number {
  let lo = Infinity;
  for (let t = 0; t < ticks; t++) {
    step(w);
    const v = meanPops(w)[id];
    if (v < lo) lo = v;
  }
  return lo;
}

describe("S — succession is a transition, not a collapse", () => {
  it("S0 — introducing shrubs into a meadow does NOT collapse the rabbit→fox chain", () => {
    // A stable grass→rabbit→fox meadow.
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.18, fox: 0.09 } });
    run(w, 300);
    const before = meanPops(w);
    expect(before.rabbit).toBeGreaterThan(0.1); // the meadow is genuinely running

    // The player introduces shrubs across the patch.
    inject(w, { shrub: 0.2 });

    // Pre-iter-4 this was a CLIFF: rabbits fell to ~0.03 within ~40 ticks and to
    // 0 by ~t200, foxes right behind — the whole chain wiped, leaving bare
    // shrubland. Now the chain bends: rabbits never crash through the floor.
    const rabbitLow = minDuring(w, "rabbit", 250);
    expect(rabbitLow).toBeGreaterThan(0.06); // graceful decline, not extinction

    const after = meanPops(w);
    expect(after.rabbit).toBeGreaterThan(0.08); // chain settles into a new equilibrium
    expect(after.fox).toBeGreaterThan(0.04); // the predator survives the transition too
    // …and the patch has visibly transitioned meadow → shrubland.
    expect(recognizedBiomes(w)).toContain("shrubland");
    expect(recognizedBiomes(w)).not.toContain("meadow");
  });

  it("S1 — with woody propagules and no grazers, the march reaches forest (climax)", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4 } });
    run(w, 100);
    inject(w, { shrub: 0.2, tree: 0.05 }); // shrub + tree seed, no herbivores

    run(w, 100);
    // Early in the march all three strata coexist → the patch already reads forest.
    expect(recognizedBiomes(w)).toContain("forest");

    run(w, 300);
    const p = meanPops(w);
    expect(p.tree).toBeGreaterThan(0.5); // canopy closes
    expect(p.grass).toBeLessThan(0.05); // and fully shades out the grass — the climax
  });

  it("S2 — herbivory SLOWS the woody march but never permanently arrests it", () => {
    // Same shrub seed; one patch grazed by rabbits, one ungrazed. No tree seed,
    // so this isolates the grass↔shrub step (the deer→tree cascade is separate).
    const grazed = uniformWorld({ ...meadowGround(), pops: { grass: 0.4 } });
    const ungrazed = uniformWorld({ ...meadowGround(), pops: { grass: 0.4 } });
    run(grazed, 100);
    run(ungrazed, 100);
    inject(grazed, { shrub: 0.2, rabbit: 0.18 });
    inject(ungrazed, { shrub: 0.2 });

    run(grazed, 40);
    run(ungrazed, 40);
    // SLOWS: rabbits visibly hold the shrubs back early on.
    expect(meanPops(grazed).shrub).toBeLessThan(meanPops(ungrazed).shrub * 0.85);

    run(grazed, 360);
    run(ungrazed, 360);
    // NEVER STOPS: shrubs still escape to dominance even under sustained grazing
    // — there is no permanently held grassland (the forced-march invariant).
    expect(meanPops(grazed).shrub).toBeGreaterThan(0.5);
    expect(recognizedBiomes(grazed)).toContain("shrubland");
  });

  it("S3 — a woody-FREE meadow never succeeds on its own (iter-3 win preserved)", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.18, fox: 0.09 } });
    run(w, 1000); // a long horizon with no woody seed anywhere
    const p = meanPops(w);
    expect(p.shrub).toBe(0); // no spontaneous seed-rain
    expect(p.tree).toBe(0);
    expect(recognizedBiomes(w)).toContain("meadow");
    expect(recognizedBiomes(w)).not.toContain("forest");
    expect(p.rabbit).toBeGreaterThan(0.05);
    expect(p.fox).toBeGreaterThan(0.05);
    expect(ecosystemHealth(w)).toBeGreaterThanOrEqual(WIN_SCORE); // still a victory
  });

  it("S4 — woody browse is real fallback food: rabbits outlast starvation on shrubs alone", () => {
    // With grass at zero, the only difference between the two worlds is whether
    // shrubs are present to browse. The browsing world's rabbits decline slower.
    const withShrub = uniformWorld({ ...meadowGround(), pops: { shrub: 0.6, rabbit: 0.1 } });
    const noFood = uniformWorld({ ...meadowGround(), pops: { rabbit: 0.1 } });
    run(withShrub, 40);
    run(noFood, 40);
    expect(meanPops(withShrub).rabbit).toBeGreaterThan(meanPops(noFood).rabbit * 1.2);
  });
});
