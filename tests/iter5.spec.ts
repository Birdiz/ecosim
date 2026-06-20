import { describe, it, expect } from "vitest";
import { createWorld, index } from "../src/sim/world";
import { restoreSubstrate } from "../src/actions/restoreSubstrate";
import { cellColor } from "../src/render/grid";
import { recognizedBiomes } from "../src/sim/metrics";
import { uniformWorld, run } from "./helpers";

/** Parse an "rgb(r,g,b)" string into [r,g,b]. */
function rgb(s: string): [number, number, number] {
  const m = s.match(/rgb\((\d+),(\d+),(\d+)\)/)!;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Dig a deep pond at (x,y) by repeated digging until it is open water. */
function digPond(w: ReturnType<typeof createWorld>, x: number, y: number, times = 4) {
  for (let i = 0; i < times; i++) restoreSubstrate(w, x, y, "water", 0);
}

describe("iteration 5 — structural, visible water", () => {
  // -- A1: open water excludes terrestrial plants ------------------------------
  it("A1: terrestrial plants drown in open water", () => {
    const w = uniformWorld({ soil: 0.6, moisture: 0.6, pops: { grass: 0.5 } });
    const i = index(w, 6, 6);
    w.cells[i].water = 0.8; // a deep pond cell, grass already growing
    w.cells[i].basin = 0.8;
    run(w, 200);
    expect(w.cells[i].pop.grass).toBeLessThan(0.05); // drowned to ~0
    // a dry control cell keeps its grass
    expect(w.cells[index(w, 0, 0)].pop.grass).toBeGreaterThan(0.2);
  });

  // -- A4: open water is not habitat for terrestrial animals either -----------
  it("A4: rabbits and foxes do not persist on open water", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      pops: { grass: 0.5, rabbit: 0.2, fox: 0.08 },
    });
    const i = index(w, 6, 6);
    w.cells[i].water = 0.85; // a deep pond surrounded by a living meadow
    w.cells[i].basin = 0.85;
    run(w, 200);
    expect(w.cells[i].pop.grass).toBeLessThan(0.05);
    expect(w.cells[i].pop.rabbit).toBeLessThan(0.05);
    expect(w.cells[i].pop.fox).toBeLessThan(0.05);
    // the surrounding meadow still carries its chain
    expect(w.cells[index(w, 0, 0)].pop.rabbit).toBeGreaterThan(0.05);
  });

  // -- A2: riparian halo — moisture decreases with distance from the pond ------
  it("A2: a pond raises soil-moisture in a halo that fades with distance", () => {
    const w = uniformWorld({ soil: 0.5, moisture: 0.42, pops: {} });
    const cx = 6;
    const cy = 6;
    digPond(w, cx, cy, 5);
    run(w, 120);
    const m = (dx: number) => w.cells[index(w, cx + dx, cy)].moisture;
    // Strictly decreasing as we step away from the pond along a row.
    expect(m(1)).toBeGreaterThan(m(2));
    expect(m(2)).toBeGreaterThan(m(3));
    expect(m(3)).toBeGreaterThan(m(5));
    // The far corner is essentially un-wetted (≈ base moisture).
    expect(m(1)).toBeGreaterThan(w.cells[index(w, 0, 0)].moisture + 0.05);
  });

  // -- A3: persistence — a dug pond holds; a bare puddle recedes ---------------
  it("A3: a deep vegetated pond persists; a shallow bare puddle dries up", () => {
    // Deep dug pond with vegetated banks.
    const pondW = uniformWorld({ soil: 0.6, moisture: 0.6, pops: { grass: 0.5 } });
    const pc = index(pondW, 6, 6);
    digPond(pondW, 6, 6, 5); // deep basin
    run(pondW, 300);
    expect(pondW.cells[pc].pop.grass).toBeLessThan(0.05); // it really is open water
    expect(pondW.cells[pc].water).toBeGreaterThan(0.5); // …and it persists

    // Shallow standing water with NO basin (a puddle on bare ground): recedes.
    const puddleW = uniformWorld({ soil: 0.4, moisture: 0.42, pops: {} });
    const qc = index(puddleW, 6, 6);
    puddleW.cells[qc].water = 0.25;
    puddleW.cells[qc].basin = 0; // not dug — nothing holds it
    run(puddleW, 200);
    expect(puddleW.cells[qc].water).toBeLessThan(0.1);
  });

  // -- B: the map is legible — open water reads blue ---------------------------
  it("B: cellColor renders open water as a legibly blue tile", () => {
    const w = createWorld(4, 4, 1);
    const i = index(w, 1, 1);
    w.cells[i].water = 0.8;
    const [r, g, b] = rgb(cellColor(w.cells[i]));
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
  });

  // -- C: wetland is a recognized biome ---------------------------------------
  it("C: a saturated, living patch is recognized as wetland", () => {
    const w = uniformWorld({ soil: 0.6, moisture: 0.7, pops: { grass: 0.3, rabbit: 0.1 } });
    for (const c of w.cells) {
      c.water = 0.35; // wetland band (0.2..0.55)
      c.basin = 0.35;
    }
    expect(recognizedBiomes(w)).toContain("wetland");
  });
});
