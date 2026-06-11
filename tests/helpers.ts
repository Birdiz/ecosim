import type { SpeciesId, World } from "../src/sim/types";
import { createWorld } from "../src/sim/world";
import { SPECIES_IDS } from "../src/sim/species";
import { step } from "../src/sim/step";

export interface UniformOpts {
  size?: number;
  seed?: number;
  soil?: number;
  moisture?: number;
  contamination?: number;
  pops?: Partial<Record<SpeciesId, number>>;
}

/** A uniform world for controlled experiments: every cell identical, pops zeroed
 *  unless explicitly provided. */
export function uniformWorld(opts: UniformOpts = {}): World {
  const size = opts.size ?? 12;
  const w = createWorld(size, size, opts.seed ?? 1);
  for (const c of w.cells) {
    if (opts.soil !== undefined) c.soil = opts.soil;
    if (opts.moisture !== undefined) c.moisture = opts.moisture;
    if (opts.contamination !== undefined) c.contamination = opts.contamination;
    for (const id of SPECIES_IDS) {
      c.pop[id] = opts.pops?.[id] ?? 0;
    }
  }
  return w;
}

export function run(world: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) step(world);
}
