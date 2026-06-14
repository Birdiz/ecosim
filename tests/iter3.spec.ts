import { describe, it, expect } from "vitest";
import { meanPops, ecosystemHealth, recognizedBiomes, WIN_SCORE } from "../src/sim/metrics";
import { uniformWorld, run } from "./helpers";
import { step } from "../src/sim/step";
import { createWorld } from "../src/sim/world";
import { introduceSpecies } from "../src/actions/introduceSpecies";
import { restoreSubstrate } from "../src/actions/restoreSubstrate";
import type { SpeciesId, World } from "../src/sim/types";

// ===========================================================================
// Iteration 3 — "feel & balance": make foxes and all food chains viable.
// These are the FIXED acceptance criteria. Implementation is tuned to satisfy
// them; they are not edited to match the implementation.
// ===========================================================================

/** A restored grassland — the canonical "meadow" substrate. */
const meadowGround = () => ({ soil: 0.6, moisture: 0.6, contamination: 0 });

/** Trace one species' mean density over `ticks`, sampling every tick. */
function series(w: World, id: SpeciesId, ticks: number): number[] {
  const out: number[] = [];
  for (let t = 0; t < ticks; t++) {
    out.push(meanPops(w)[id]);
    step(w);
  }
  return out;
}

describe("B — the rabbit→fox chain is viable", () => {
  it("B1 — foxes persist on a grass+rabbit meadow (prey dense enough to feed a predator)", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.2, fox: 0.1 } });
    run(w, 300);
    const p = meanPops(w);
    expect(p.rabbit).toBeGreaterThan(0.05); // prey not driven extinct
    expect(p.fox).toBeGreaterThan(0.04); // predator sustains itself — the iter-2 killer bug, fixed
  });

  it("B2 — mesopredator realism: a sustained wolf owns the chain and excludes the fox", () => {
    // With deer to sustain it, the generalist wolf drives the shared rabbit prey
    // so low that foxes cannot persist beside it. Wolves are the superior
    // predator; the fox's niche is the wolf-free meadow (B1/C1), not this patch.
    // (Spatial habitat partitioning — fox-in-meadow, wolf-in-forest on one map —
    //  is iteration 4; here the uniform patch belongs to the apex.)
    const w = uniformWorld({
      ...meadowGround(),
      pops: { grass: 0.4, shrub: 0.2, rabbit: 0.2, deer: 0.1, fox: 0.1, wolf: 0.05 },
    });
    run(w, 300);
    const p = meanPops(w);
    expect(p.wolf).toBeGreaterThan(0.05); // the apex persists, subsidized by deer + rabbit
    expect(p.fox).toBeLessThan(0.02); // and competitively excludes the mesopredator
  });

  it("B3 — the chain oscillates: a rabbit boom, a bust, then a recovery", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.45, rabbit: 0.05, fox: 0.03 } });
    const rabbit = series(w, "rabbit", 300);

    // boom: first prominent peak
    let peakI = 0;
    for (let i = 1; i < rabbit.length; i++) if (rabbit[i] > rabbit[peakI]) peakI = i;
    const peak = rabbit[peakI];
    expect(peak).toBeGreaterThan(0.08); // a real boom happened

    // bust: a trough after the peak that drops meaningfully below it
    let troughI = peakI;
    for (let i = peakI; i < rabbit.length; i++) if (rabbit[i] < rabbit[troughI]) troughI = i;
    const trough = rabbit[troughI];
    expect(trough).toBeLessThan(peak * 0.85);

    // recovery: rabbits climb back up after the trough (not a monotone crash to zero)
    const after = rabbit.slice(troughI);
    const recovered = Math.max(...after);
    expect(recovered).toBeGreaterThan(trough * 1.05);
  });
});

describe("B4 — fox viability from the ACTUAL game path (regression guard)", () => {
  // The uniform-world ACs above seed a full-map meadow, where diffusion is a
  // no-op and soil is high everywhere — so foxes are self-limited, not
  // efficiency-limited, and looked fine even when real play was broken. This
  // test plays the way a PLAYER does: a degraded patch, restored locally, then
  // grass → rabbits → a single fox seed. Foxes must establish, not dwindle.
  function playMeadow(restoreR: number): World {
    const w = createWorld(16, 16, 1);
    const C = 8;
    for (let y = C - restoreR; y <= C + restoreR; y++) {
      for (let x = C - restoreR; x <= C + restoreR; x++) {
        restoreSubstrate(w, x, y, "soil", 0);
        restoreSubstrate(w, x, y, "soil", 0); // two passes, as an attentive player would
        restoreSubstrate(w, x, y, "water", 0);
      }
    }
    introduceSpecies(w, C, C, "grass", restoreR);
    introduceSpecies(w, C, C, "rabbit", Math.max(1, restoreR - 1));
    introduceSpecies(w, C, C, "fox", 1); // a single small fox seed (introAmount 0.06)
    run(w, 500);
    return w;
  }

  it("a single fox seed on a restored patch establishes instead of dying out", () => {
    const w = playMeadow(3); // a 7×7 restored area
    const p = meanPops(w);
    // Before the 3b fix this sat at ~0.018 (reads as 'dying'); now ~0.11.
    expect(p.fox).toBeGreaterThan(0.05);
    expect(p.rabbit).toBeGreaterThan(0.05); // and it doesn't wipe out its prey
    const foxCells = w.cells.filter((c) => c.pop.fox > 0.02).length;
    expect(foxCells).toBeGreaterThan(40); // genuinely colonized, not a shrinking remnant
  });

  it("even a minimal 5×5 restoration keeps a fox population alive", () => {
    expect(meanPops(playMeadow(2)).fox).toBeGreaterThan(0.04);
  });
});

describe("A — the food web is an open graph (generalist predators)", () => {
  it("A1 — wolves predate rabbits too (the open link, isolated over a short horizon)", () => {
    // Over a few ticks, before grass-competition feedback can confound the
    // equilibrium, a wolf must directly crop the rabbit population.
    const noWolf = uniformWorld({ ...meadowGround(), pops: { grass: 0.5, rabbit: 0.3 } });
    const withWolf = uniformWorld({ ...meadowGround(), pops: { grass: 0.5, rabbit: 0.3, wolf: 0.2 } });
    run(noWolf, 5);
    run(withWolf, 5);
    expect(meanPops(withWolf).rabbit).toBeLessThan(meanPops(noWolf).rabbit * 0.85);
  });

  it("A2 — a generalist wolf is subsidized by rabbits when deer are also present", () => {
    const w = uniformWorld({
      ...meadowGround(),
      pops: { grass: 0.4, shrub: 0.2, rabbit: 0.2, deer: 0.1, wolf: 0.05 },
    });
    run(w, 300);
    expect(meanPops(w).wolf).toBeGreaterThan(0.03); // apex persists on the combined prey base
  });
});

describe("C — health rewards any functioning web, gated on a real predator–prey balance", () => {
  it("C1 — a balanced grass+rabbit+fox meadow can WIN on its own merits", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.18, fox: 0.09 } });
    run(w, 300);
    expect(ecosystemHealth(w)).toBeGreaterThanOrEqual(WIN_SCORE);
  });

  it("C2 — the win gate: a herbivore lawn with no predator CANNOT win", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.18 } });
    run(w, 300);
    expect(ecosystemHealth(w)).toBeLessThan(WIN_SCORE); // grass + rabbits, no apex → not a victory
  });

  it("C2b — the same gate on plants alone: a pure lawn cannot win", () => {
    const w = uniformWorld({ ...meadowGround(), pops: { grass: 0.5 } });
    run(w, 300);
    expect(ecosystemHealth(w)).toBeLessThan(WIN_SCORE);
  });

  it("C4 — the forest path does NOT regress: a wolf-controlled forest still thrives", () => {
    const w = uniformWorld({
      ...meadowGround(),
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1, wolf: 0.05 },
    });
    run(w, 400);
    expect(ecosystemHealth(w)).toBeGreaterThanOrEqual(85); // baseline was ~88.5; must not slip
  });
});

describe("D — emergent biome recognition", () => {
  it("D1 — a grass-dominant balanced patch is recognized as a meadow; a canopy patch as forest", () => {
    const meadow = uniformWorld({ ...meadowGround(), pops: { grass: 0.4, rabbit: 0.18, fox: 0.09 } });
    run(meadow, 300);
    expect(recognizedBiomes(meadow)).toContain("meadow");
    expect(recognizedBiomes(meadow)).not.toContain("forest");

    const forest = uniformWorld({
      ...meadowGround(),
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1, wolf: 0.05 },
    });
    run(forest, 400);
    expect(recognizedBiomes(forest)).toContain("forest");
  });

  it("D2 — a bare, lifeless patch earns no biome", () => {
    const w = uniformWorld({ soil: 0.2, moisture: 0.45, contamination: 0.1, pops: { grass: 0.04 } });
    run(w, 100);
    expect(recognizedBiomes(w).length).toBe(0);
  });
});
