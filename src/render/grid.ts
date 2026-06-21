import type { Cell, World, ZoneKind } from "../sim/types";
import { OPEN_WATER, WETLAND } from "../sim/step";

/** Iter-6: marker colours for the persistent management zones. Shared with the
 *  map legend in main.ts so the overlay and legend never disagree. Drawn as a
 *  hatch ON TOP of the ecological cell colour (the zone manages the land, it
 *  doesn't replace what's growing there). */
export const ZONE_COLORS: Record<Exclude<ZoneKind, "none">, string> = {
  managed: "rgb(228,188,84)", // amber — mown / grazed open land
  buffer: "rgb(208,118,176)", // magenta — depolluting hedge buffer
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Colour a cell by its ecological state, so the map reads at a glance:
 *   bare/degraded ground  → dusty brown (richer with soil)
 *   contamination         → sickly grey-violet tint
 *   vegetation            → light green (grass) through deep green (tree canopy)
 *   wetland (iter-5)      → land tinted toward marshy teal
 *   open water (iter-5)   → blue, darker as it deepens
 */
export function cellColor(cell: Cell): string {
  const g = cell.pop.grass;
  const s = cell.pop.shrub;
  const tr = cell.pop.tree;
  const total = g + s + tr;

  // Ground: dust -> rich earth with soil fertility.
  let r = lerp(124, 74, cell.soil);
  let gg = lerp(106, 61, cell.soil);
  let b = lerp(80, 42, cell.soil);

  // Contamination drains the colour toward a sickly grey-violet.
  const con = cell.contamination * 0.8;
  r = lerp(r, 96, con);
  gg = lerp(gg, 86, con);
  b = lerp(b, 104, con);

  if (total > 0.001) {
    const vr = (g * 166 + s * 95 + tr * 47) / total;
    const vg = (g * 196 + s * 158 + tr * 107) / total;
    const vb = (g * 103 + s * 88 + tr * 61) / total;
    const cover = Math.min(1, total);
    r = lerp(r, vr, cover);
    gg = lerp(gg, vg, cover);
    b = lerp(b, vb, cover);
  }

  // Iter-5: water paints over the land. A wetland tints the ground toward a
  // marshy teal; open water reads as a clear blue that darkens with depth.
  const w = cell.water;
  if (w >= OPEN_WATER) {
    const depth = clamp01((w - OPEN_WATER) / (1 - OPEN_WATER));
    r = lerp(74, 32, depth);
    gg = lerp(150, 86, depth);
    b = lerp(196, 150, depth);
  } else if (w >= WETLAND) {
    const t = (w - WETLAND) / (OPEN_WATER - WETLAND); // 0..1 across the band
    r = lerp(r, 78, 0.55 * t);
    gg = lerp(gg, 150, 0.55 * t);
    b = lerp(b, 150, 0.55 * t);
  }
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Iter-6: a hatched overlay marking a managed/buffer zone — diagonal lines plus
 *  an inset border, in the zone's marker colour, so the designation reads at a
 *  glance without hiding the ecology underneath. Buffer hatches the opposite
 *  diagonal from managed, so the two are distinguishable even when adjacent. */
function zoneOverlay(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  px: number,
  zone: Exclude<ZoneKind, "none">,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, px, px);
  ctx.clip();
  ctx.strokeStyle = ZONE_COLORS[zone];
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.5;
  const step = px / 3;
  ctx.beginPath();
  if (zone === "managed") {
    for (let o = -px; o < px; o += step) {
      ctx.moveTo(ox + o, oy);
      ctx.lineTo(ox + o + px, oy + px);
    }
  } else {
    for (let o = 0; o < px * 2; o += step) {
      ctx.moveTo(ox + o, oy);
      ctx.lineTo(ox + o - px, oy + px);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 0.85;
  ctx.strokeRect(ox + 1, oy + 1, px - 2, px - 2);
  ctx.restore();
}

export function drawGrid(ctx: CanvasRenderingContext2D, world: World, px: number): void {
  const { width, height, cells } = world;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      ctx.fillStyle = cellColor(cells[y * width + x]);
      ctx.fillRect(x * px, y * px, px, px);
    }
  }

  // Iter-6: management zones, hatched over the ecology they manage.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const zone = cells[y * width + x].zone;
      if (zone !== "none") zoneOverlay(ctx, x * px, y * px, px, zone);
    }
  }

  // Animals as dots, so predators/prey are visible spatially.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = cells[y * width + x];
      const cx = x * px + px / 2;
      const cy = y * px + px / 2;
      if (cell.pop.rabbit > 0.05) {
        ctx.fillStyle = "#e9d8bd";
        dot(ctx, cx + px * 0.2, cy + px * 0.2, Math.min(px * 0.12, 1.5 + cell.pop.rabbit * 3));
      }
      if (cell.pop.deer > 0.04) {
        ctx.fillStyle = "#c8772e";
        dot(ctx, cx, cy, Math.min(px * 0.2, 1.5 + cell.pop.deer * 4));
      }
      if (cell.pop.fox > 0.03) {
        ctx.fillStyle = "#e0612b";
        dot(ctx, cx + px * 0.22, cy - px * 0.22, Math.min(px * 0.13, 1.5 + cell.pop.fox * 5));
      }
      if (cell.pop.wolf > 0.02) {
        ctx.fillStyle = "#eef0f4";
        dot(ctx, cx - px * 0.2, cy - px * 0.2, Math.min(px * 0.16, 1.5 + cell.pop.wolf * 6));
      }
    }
  }

  // The town edge (top) — source of contamination pressure.
  ctx.fillStyle = "rgba(180,120,200,0.25)";
  ctx.fillRect(0, 0, width * px, 3);
}
