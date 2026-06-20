import type { World } from "../sim/types";
import { index } from "../sim/world";

export type RestoreKind = "soil" | "water" | "decontaminate";

const STRENGTH: Record<RestoreKind, number> = {
  soil: 0.22,
  water: 0.22,
  decontaminate: 0.35,
};

/**
 * Hero verb 2 — restore the substrate so life can take hold.
 *   soil          -> add fertility (decompact / amend)
 *   water         -> dig a pond/wetland (iter-5): raises surface water AND the
 *                    basin/water table it holds toward, so the dug water PERSISTS
 *                    as a real place instead of evaporating away
 *   decontaminate -> remove pollution bleeding in from the city edge
 *
 * Conditions, not organisms: this changes whether introductions will thrive.
 */
export function restoreSubstrate(
  world: World,
  x: number,
  y: number,
  kind: RestoreKind,
  brushRadius = 1,
): void {
  const s = STRENGTH[kind];
  for (let dy = -brushRadius; dy <= brushRadius; dy++) {
    for (let dx = -brushRadius; dx <= brushRadius; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
      const falloff = dx === 0 && dy === 0 ? 1 : 0.5;
      const cell = world.cells[index(world, nx, ny)];
      const delta = s * falloff;
      if (kind === "soil") cell.soil = Math.min(1, cell.soil + delta);
      else if (kind === "water") {
        // Dig: deepen both the standing water and the basin it self-refills to.
        cell.water = Math.min(1, cell.water + delta);
        cell.basin = Math.min(1, cell.basin + delta);
      } else cell.contamination = Math.max(0, cell.contamination - delta);
    }
  }
}
