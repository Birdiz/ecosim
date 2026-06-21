import { describe, it, expect } from "vitest";
import { createWorld, index } from "../src/sim/world";
import { paintZone } from "../src/actions/manageZone";
import { MOW_CANOPY_IMMUNE } from "../src/sim/step";
import { meanPops, meanAbiotic, recognizedBiomes } from "../src/sim/metrics";
import { uniformWorld, run } from "./helpers";

describe("iteration 6 — persistent management zones", () => {
  // -- E1: a managed zone HOLDS a meadow open against woody succession ----------
  it("E1: mowing keeps woody down and grass up vs an unmanaged twin", () => {
    const opts = { soil: 0.6, moisture: 0.6, pops: { grass: 0.3, shrub: 0.1 } };
    const managed = uniformWorld(opts);
    const wild = uniformWorld(opts);
    for (const c of managed.cells) c.zone = "managed";

    run(managed, 200);
    run(wild, 200);

    const pm = meanPops(managed);
    const pw = meanPops(wild);
    // Mowing suppresses woody recruitment: the wild twin grows a thicket, the
    // managed one stays open.
    expect(pm.shrub + pm.tree).toBeLessThan(pw.shrub + pw.tree);
    // …and with the canopy held back, grass persists denser under management.
    expect(pm.grass).toBeGreaterThan(pw.grass);
  });

  // -- E2: a managed zone REOPENS an established taillis into a clearing --------
  it("E2: mowing an established shrubland knocks the woody back and grass returns", () => {
    const w = uniformWorld({ soil: 0.6, moisture: 0.6, pops: { shrub: 0.6, grass: 0.05 } });
    for (const c of w.cells) c.zone = "managed";
    const before = meanPops(w);

    run(w, 250);

    const after = meanPops(w);
    expect(after.shrub).toBeLessThan(before.shrub); // the thicket is cut back
    expect(after.grass).toBeGreaterThan(before.grass); // open ground re-greens
  });

  // -- E3: a buffer hedge phytoremediates — but ONLY when it is planted ---------
  it("E3: a wooded buffer decays pollution faster; a bare buffer is a no-op", () => {
    const base = { soil: 0.6, moisture: 0.6, contamination: 0.3 } as const;
    const control = uniformWorld({ ...base, pops: {} }); // zone none, bare
    const wooded = uniformWorld({ ...base, pops: { shrub: 0.8 } });
    const bare = uniformWorld({ ...base, pops: {} });
    for (const c of wooded.cells) c.zone = "buffer";
    for (const c of bare.cells) c.zone = "buffer";

    run(control, 100);
    run(wooded, 100);
    run(bare, 100);

    // The planted hedge is a real sink: much cleaner than the unmanaged control.
    expect(meanAbiotic(wooded).contamination).toBeLessThan(
      meanAbiotic(control).contamination - 0.02,
    );
    // A bare buffer designation does nothing on its own (woody≈0 ⇒ decayMult=1).
    expect(meanAbiotic(bare).contamination).toBeCloseTo(
      meanAbiotic(control).contamination,
      5,
    );
  });

  // -- E4: a hedge buffer protects the patch BEHIND it (diffusion sink) ---------
  it("E4: a planted buffer hedge near the town lowers contamination behind it", () => {
    const setup = () => {
      const w = createWorld(12, 12, 1);
      for (const c of w.cells) {
        c.soil = 0.6;
        c.moisture = 0.7;
      }
      // Plant the same hedge (woody + grass) on the two rows nearest the town in
      // BOTH worlds, so the only difference is the buffer DESIGNATION.
      for (let y = 0; y <= 1; y++) {
        for (let x = 0; x < 12; x++) {
          const c = w.cells[index(w, x, y)];
          c.pop.shrub = 0.8;
          c.pop.grass = 0.3;
        }
      }
      return w;
    };
    const control = setup();
    const hedged = setup();
    for (let y = 0; y <= 1; y++) {
      for (let x = 0; x < 12; x++) paintZone(hedged, x, y, "buffer", 0);
    }

    run(control, 150);
    run(hedged, 150);

    // Mean contamination across the rows BEHIND the hedge (rows 2..11).
    const behindMean = (w: ReturnType<typeof createWorld>) => {
      let sum = 0;
      let n = 0;
      for (let y = 2; y < 12; y++) {
        for (let x = 0; x < 12; x++) {
          sum += w.cells[index(w, x, y)].contamination;
          n++;
        }
      }
      return sum / n;
    };
    expect(behindMean(hedged)).toBeLessThan(behindMean(control));
  });

  // -- E6: mowing holds encroachment OUT but cannot fell an established forest --
  it("E6: you graze out young encroachment, you don't mow down a closed forest", () => {
    // A closed, established canopy (tree ≥ mowCanopyImmune) is immune to mowing.
    const forest = uniformWorld({
      soil: 0.7,
      moisture: 0.7,
      pops: { tree: 0.5, shrub: 0.1, grass: 0.1 },
    });
    for (const c of forest.cells) c.zone = "managed";
    const tree0 = meanPops(forest).tree;
    run(forest, 250);
    expect(meanPops(forest).tree).toBeGreaterThan(0.8 * tree0); // the futaie stands

    // Young encroachment — already labelled "forest" (tree ≥ 0.1) but NOT yet a
    // closed canopy — IS browsed back: a managed patch keeps the forest out.
    const encroaching = uniformWorld({
      soil: 0.7,
      moisture: 0.7,
      pops: { tree: 0.3, shrub: 0.1, grass: 0.1 },
    });
    for (const c of encroaching.cells) c.zone = "managed";
    const e0 = meanPops(encroaching).tree;
    run(encroaching, 250);
    expect(meanPops(encroaching).tree).toBeLessThan(e0); // encroachment suppressed
  });

  // -- E5: a zone designation persists across ticks ----------------------------
  it("E5: a painted zone survives stepping (it is player state, not sim state)", () => {
    const w = uniformWorld({ soil: 0.6, moisture: 0.6, pops: { grass: 0.3 } });
    paintZone(w, 6, 6, "managed", 1);
    paintZone(w, 2, 2, "buffer", 0);
    run(w, 50);
    expect(w.cells[index(w, 6, 6)].zone).toBe("managed");
    expect(w.cells[index(w, 2, 2)].zone).toBe("buffer");
  });

  // -- E7: the mow brush refuses an established forest (UX: reserve it for the
  //        future cut/prune tool) -------------------------------------------------
  it("E7: painting mow/graze skips a closed-forest cell but takes open ground", () => {
    const w = uniformWorld({ soil: 0.6, moisture: 0.6, pops: {} });
    const forest = index(w, 5, 5);
    const open = index(w, 8, 8);
    w.cells[forest].pop.tree = MOW_CANOPY_IMMUNE + 0.1; // an established canopy
    w.cells[open].pop.tree = 0.1; // young / still-open ground

    paintZone(w, 5, 5, "managed", 0);
    paintZone(w, 8, 8, "managed", 0);
    expect(w.cells[forest].zone).toBe("none"); // skipped — you don't mow a futaie
    expect(w.cells[open].zone).toBe("managed"); // open ground accepts it

    // The rule is mow-specific: a forest CAN still be designated a buffer/erased.
    paintZone(w, 5, 5, "buffer", 0);
    expect(w.cells[forest].zone).toBe("buffer");
  });

  // -- E8: the climax front woods an idle meadow over, but a mown one holds ------
  it("E8: past the climax horizon an unmanaged meadow woods over; a fully-mown one holds", () => {
    const opts = {
      soil: 0.6,
      moisture: 0.6,
      pops: { grass: 0.4, rabbit: 0.18, fox: 0.09 },
    };
    const wild = uniformWorld(opts);
    const mown = uniformWorld(opts);
    for (const c of mown.cells) c.zone = "managed"; // mowing everywhere stops the front

    run(wild, 2000);
    run(mown, 2000);

    // The unmanaged meadow has been wooded over by the climax front; mowing held
    // the other open as a living meadow.
    expect(meanPops(wild).tree).toBeGreaterThan(0.1);
    expect(meanPops(wild).grass).toBeLessThan(0.05);
    expect(meanPops(mown).tree).toBeLessThan(0.02);
    expect(recognizedBiomes(mown)).toContain("meadow");
    expect(recognizedBiomes(mown)).not.toContain("forest");
  });

  // -- D (Epic-D): the zone machinery is INERT on a default all-"none" world ----
  it("D: createWorld defaults every cell to none and dynamics stay deterministic", () => {
    const a = createWorld(12, 12, 7);
    const b = createWorld(12, 12, 7);
    // Default designation is none everywhere (the non-regression guard: with it,
    // every formula reduces to iter-5 — the prior 41 tests are the live proof).
    expect(a.cells.every((c) => c.zone === "none")).toBe(true);
    run(a, 150);
    run(b, 150);
    expect(meanPops(a)).toEqual(meanPops(b));
    expect(meanAbiotic(a)).toEqual(meanAbiotic(b));
  });
});
