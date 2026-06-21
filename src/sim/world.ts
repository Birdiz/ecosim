import type { Cell, SpeciesId, World } from "./types";
import { SPECIES_IDS } from "./species";
import { makeRng } from "./rng";

export function emptyPop(): Record<SpeciesId, number> {
  const p = {} as Record<SpeciesId, number>;
  for (const id of SPECIES_IDS) p[id] = 0;
  return p;
}

export function index(world: World, x: number, y: number): number {
  return y * world.width + x;
}

/** Row of a cell index (0 = the city edge). */
export function rowOf(world: World, i: number): number {
  return Math.floor(i / world.width);
}

/** 1 at the city edge (top), 0 at the far (wild) edge (bottom). */
export function edgeProximity(height: number, row: number): number {
  return height > 1 ? 1 - row / (height - 1) : 1;
}

/**
 * Starting state: a clear-cut / brownfield patch at the edge of a town.
 * Degraded, compacted soil; only a sparse remnant of pioneer grass; a gradient
 * of contamination bleeding in from the city edge (top rows). Everything else
 * is up to the player to introduce and to the ecosystem to grow.
 */
export function createWorld(width = 16, height = 16, seed = 1): World {
  const rng = makeRng(seed);
  const cells: Cell[] = [];
  for (let y = 0; y < height; y++) {
    const ep = edgeProximity(height, y);
    for (let x = 0; x < width; x++) {
      const pop = emptyPop();
      pop.grass = 0.04 + rng() * 0.05; // sparse pioneer remnant
      cells.push({
        soil: 0.2 + rng() * 0.1,
        moisture: 0.42 + rng() * 0.12,
        contamination: 0.22 * ep + rng() * 0.04,
        water: 0, // iter-5: a dry brownfield; the player digs ponds/wetlands
        basin: 0,
        zone: "none", // iter-6: unmanaged until the player paints a zone
        pop,
      });
    }
  }
  return { width, height, cells, ticks: 0, season: 0 };
}
