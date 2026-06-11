import type { Cell, World } from "../sim/types";

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Colour a cell by its ecological state: bare/degraded ground reads as dusty
 * brown (richer with soil), contamination tints it sickly grey-violet, and
 * vegetation paints over it — light green for grass, through to deep green for a
 * tree canopy. The result is a map you can read at a glance.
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
  return `rgb(${r | 0},${gg | 0},${b | 0})`;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function drawGrid(ctx: CanvasRenderingContext2D, world: World, px: number): void {
  const { width, height, cells } = world;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      ctx.fillStyle = cellColor(cells[y * width + x]);
      ctx.fillRect(x * px, y * px, px, px);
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
