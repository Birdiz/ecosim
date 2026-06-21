import type { World, ZoneKind } from "../sim/types";
import { index } from "../sim/world";
import { MOW_CANOPY_IMMUNE } from "../sim/step";

/**
 * Hero verb 3 (iter-6) — paint a persistent management ZONE onto the land.
 * Unlike introduce/restore (one-shot brushes that nudge a stock), a zone is a
 * standing designation that keeps acting every tick until the player erases it:
 *   managed -> mow / graze: hold the cell open against woody succession
 *   buffer  -> a depolluting hedge: its woody cover phytoremediates pollution
 *   none    -> erase any zone here
 *
 * Painting is hard-edged (no falloff): a zone is a deliberate boundary the
 * player draws, not a diffuse nudge.
 */
export function paintZone(
  world: World,
  x: number,
  y: number,
  zone: ZoneKind,
  brushRadius = 1,
): void {
  for (let dy = -brushRadius; dy <= brushRadius; dy++) {
    for (let dx = -brushRadius; dx <= brushRadius; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= world.width || ny >= world.height) continue;
      const cell = world.cells[index(world, nx, ny)];
      // Mow/graze can't be painted onto an established, closed forest — you don't
      // mow a standing canopy (that's the future cut/prune tool's job). The brush
      // simply skips those cells, so dragging across a meadow→forest edge marks
      // only the still-open ground.
      if (zone === "managed" && cell.pop.tree >= MOW_CANOPY_IMMUNE) continue;
      cell.zone = zone;
    }
  }
}
