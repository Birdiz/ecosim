import type { SpeciesId, World } from "../sim/types";
import { SPECIES } from "../sim/species";
import { index } from "../sim/world";

/**
 * Hero verb 1 — introduce / reintroduce a species.
 * Seeds a cell and (with a soft brush) its immediate neighbours, so a single
 * click gives life a foothold large enough to take. Amount stacks onto whatever
 * is already there, capped at a sensible founding density.
 */
export function introduceSpecies(
  world: World,
  x: number,
  y: number,
  species: SpeciesId,
  brushRadius = 1,
): void {
  const def = SPECIES[species];
  const amount = def.introAmount;
  for (let dy = -brushRadius; dy <= brushRadius; dy++) {
    for (let dx = -brushRadius; dx <= brushRadius; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
      // Falloff: full at the centre, half on the ring.
      const falloff = dx === 0 && dy === 0 ? 1 : 0.5;
      const cell = world.cells[index(world, nx, ny)];
      cell.pop[species] = Math.min(1.2, cell.pop[species] + amount * falloff);
    }
  }
}
