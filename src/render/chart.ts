export interface Series {
  color: string;
  data: number[];
}

/** Population-over-time line chart. Auto-scales the y axis to the data so
 *  oscillations and cascades stay visible. */
export function drawChart(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  series: Series[],
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0d0b0a";
  ctx.fillRect(0, 0, w, h);

  let max = 0.2;
  let len = 1;
  for (const s of series) {
    len = Math.max(len, s.data.length);
    for (const v of s.data) if (v > max) max = v;
  }
  max *= 1.1;

  // Faint horizontal gridlines.
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const span = Math.max(1, len - 1);
  for (const s of series) {
    if (s.data.length < 2) continue;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    s.data.forEach((v, i) => {
      const x = (i / span) * (w - 1);
      const y = h - 2 - (v / max) * (h - 6);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
