import { describe, it, expect } from "vitest";
import { createWorld, index } from "../src/sim/world";
import { meanPops, meanAbiotic, biodiversity } from "../src/sim/metrics";
import { introduceSpecies } from "../src/actions/introduceSpecies";
import { restoreSubstrate } from "../src/actions/restoreSubstrate";
import { uniformWorld, run } from "./helpers";

describe("determinism", () => {
  it("same seed + same inputs -> identical state", () => {
    const make = () => {
      const w = createWorld(10, 10, 42);
      introduceSpecies(w, 5, 5, "shrub");
      introduceSpecies(w, 5, 5, "tree");
      introduceSpecies(w, 4, 4, "deer");
      run(w, 60);
      return w;
    };
    const a = make();
    const b = make();
    expect(meanPops(a)).toEqual(meanPops(b));
    expect(a.cells[index(a, 5, 5)]).toEqual(b.cells[index(b, 5, 5)]);
  });
});

describe("ecological succession", () => {
  it("a restored, planted patch grows into a forest and builds soil", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
      pops: { grass: 0.1, shrub: 0.08, tree: 0.06 },
    });
    run(w, 220);
    const p = meanPops(w);
    const a = meanAbiotic(w);
    expect(p.tree).toBeGreaterThan(0.7); // trees become the climax stage
    expect(p.tree).toBeGreaterThan(p.grass); // forest, not grassland
    expect(a.soil).toBeGreaterThan(0.85); // vegetation rebuilt the soil
    expect(p.shrub).toBeGreaterThan(0.03); // shrub layer coexists under the canopy
    expect(biodiversity(w)).toBeGreaterThanOrEqual(2); // a layered web, not a monoculture
  });
});

describe("trees need restored substrate", () => {
  it("saplings die on degraded soil but thrive once it is restored", () => {
    const degraded = uniformWorld({
      soil: 0.2,
      moisture: 0.5,
      contamination: 0.1,
      pops: { tree: 0.12, shrub: 0.05 },
    });
    run(degraded, 120);

    const restored = uniformWorld({
      soil: 0.7,
      moisture: 0.7,
      contamination: 0,
      pops: { tree: 0.12, shrub: 0.05 },
    });
    run(restored, 120);

    const tDeg = meanPops(degraded).tree;
    const tRes = meanPops(restored).tree;
    expect(tDeg).toBeLessThan(0.02); // collapsed
    expect(tRes).toBeGreaterThan(0.5); // recovered
    expect(tRes).toBeGreaterThan(tDeg * 10);
  });
});

describe("deer overbrowsing", () => {
  it("unchecked herbivores keep the forest from establishing", () => {
    const base = () => ({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
    });

    const noDeer = uniformWorld({ ...base(), pops: { grass: 0.3, shrub: 0.2, tree: 0.15 } });
    run(noDeer, 200);

    const withDeer = uniformWorld({
      ...base(),
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1 },
    });
    run(withDeer, 200);

    const tNo = meanPops(noDeer).tree;
    const tDeer = meanPops(withDeer).tree;
    expect(tNo).toBeGreaterThan(0.6); // forest establishes when left alone
    expect(tDeer).toBeLessThan(0.05); // deer suppress it
    expect(tNo).toBeGreaterThan(tDeer * 5);
  });
});

describe("trophic cascade (the wolf story)", () => {
  it("reintroducing wolves releases the forest from deer pressure", () => {
    const seed = {
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
    };

    const deerOnly = uniformWorld({
      ...seed,
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1 },
    });
    run(deerOnly, 300);

    const withWolves = uniformWorld({
      ...seed,
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1, wolf: 0.05 },
    });
    run(withWolves, 300);

    const a = meanPops(deerOnly);
    const b = meanPops(withWolves);

    expect(b.wolf).toBeGreaterThan(0.05); // wolves persist
    expect(b.deer).toBeLessThan(a.deer); // and suppress deer
    expect(a.tree).toBeLessThan(0.02); // no wolves -> no forest
    expect(b.tree).toBeGreaterThan(0.08); // wolves -> forest recovers
    expect(b.tree).toBeGreaterThan(a.tree * 5);
  });
});

describe("city-edge pressure (future antagonist seed)", () => {
  it("contamination concentrates at the town edge, not the wild edge", () => {
    const w = createWorld(12, 12, 7);
    run(w, 40);
    const topRow = w.cells.slice(0, w.width);
    const bottomRow = w.cells.slice(w.cells.length - w.width);
    const mean = (cs: typeof topRow) =>
      cs.reduce((s, c) => s + c.contamination, 0) / cs.length;
    expect(mean(topRow)).toBeGreaterThan(mean(bottomRow) + 0.05);
  });
});

describe("hero verbs", () => {
  it("introduceSpecies seeds the clicked cell and its neighbours", () => {
    const w = uniformWorld({ pops: {} });
    introduceSpecies(w, 5, 5, "tree");
    expect(w.cells[index(w, 5, 5)].pop.tree).toBeGreaterThan(0); // centre
    expect(w.cells[index(w, 5, 4)].pop.tree).toBeGreaterThan(0); // neighbour
    expect(w.cells[index(w, 5, 5)].pop.tree).toBeGreaterThan(
      w.cells[index(w, 5, 4)].pop.tree,
    ); // centre gets more than the ring
  });

  it("restoreSubstrate raises soil, digs water/basin, and removes contamination", () => {
    const w = uniformWorld({ soil: 0.2, moisture: 0.3, contamination: 0.6 });
    const before = { ...w.cells[index(w, 3, 3)] };
    restoreSubstrate(w, 3, 3, "soil");
    restoreSubstrate(w, 3, 3, "water"); // iter-5: digs a basin, not transient moisture
    restoreSubstrate(w, 3, 3, "decontaminate");
    const after = w.cells[index(w, 3, 3)];
    expect(after.soil).toBeGreaterThan(before.soil);
    expect(after.water).toBeGreaterThan(before.water);
    expect(after.basin).toBeGreaterThan(before.basin);
    expect(after.contamination).toBeLessThan(before.contamination);
  });
});
