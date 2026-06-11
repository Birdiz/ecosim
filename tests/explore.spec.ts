import { describe, it } from "vitest";
import { meanPops, meanAbiotic } from "../src/sim/metrics";
import { step } from "../src/sim/step";
import { uniformWorld } from "./helpers";
import type { World } from "../src/sim/types";

const f = (n: number) => n.toFixed(3);

function trace(label: string, world: World, ticks: number, every: number): void {
  // eslint-disable-next-line no-console
  console.log(`\n=== ${label} ===`);
  for (let t = 0; t <= ticks; t++) {
    if (t % every === 0) {
      const p = meanPops(world);
      const a = meanAbiotic(world);
      // eslint-disable-next-line no-console
      console.log(
        `t=${String(t).padStart(3)} ` +
          `grass=${f(p.grass)} shrub=${f(p.shrub)} tree=${f(p.tree)} ` +
          `deer=${f(p.deer)} wolf=${f(p.wolf)} | ` +
          `soil=${f(a.soil)} moist=${f(a.moisture)} contam=${f(a.contamination)}`,
      );
    }
    step(world);
  }
}

// Manual trace only — flip `.skip` to `.only` to watch the dynamics print.
describe.skip("exploration (manual trace, not assertions)", () => {
  it("succession from a restored patch", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
      pops: { grass: 0.1, shrub: 0.08, tree: 0.06 },
    });
    trace("succession (no herbivores)", w, 300, 30);
  });

  it("deer with no predator", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1 },
    });
    trace("deer, NO wolf", w, 300, 30);
  });

  it("deer with wolf (cascade)", () => {
    const w = uniformWorld({
      soil: 0.6,
      moisture: 0.6,
      contamination: 0,
      pops: { grass: 0.3, shrub: 0.2, tree: 0.15, deer: 0.1, wolf: 0.05 },
    });
    trace("deer + wolf", w, 300, 30);
  });

  it("trees on degraded vs restored soil", () => {
    const degraded = uniformWorld({
      soil: 0.2,
      moisture: 0.5,
      contamination: 0.1,
      pops: { tree: 0.12, shrub: 0.05 },
    });
    trace("trees on DEGRADED soil", degraded, 120, 20);

    const restored = uniformWorld({
      soil: 0.7,
      moisture: 0.7,
      contamination: 0,
      pops: { tree: 0.12, shrub: 0.05 },
    });
    trace("trees on RESTORED soil", restored, 120, 20);
  });
});
