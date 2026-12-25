/** The points of an area, by a thin line round them: it runs between the lines, so nothing on the board is tinted or covered. */
export function outlineArea(ctx, g, points, color) {
  const has = new Set(points.map((p) => p.x + "," + p.y));
  const line = Math.max(1, g.cell * 0.036);
  const w = g.cell / 2 - line;
  const h = g.cellY / 2 - line;
  ctx.beginPath();
  for (const { x, y } of points) {
    const cx = g.ox + x * g.cell;
    const cy = g.oy + y * g.cellY;
    const open = (dx, dy) => !has.has(x + dx + "," + (y + dy));
    // A side of the point that borders the outside; it runs on to the next point's, or round the corner between them.
    const side = (dx, dy) => {
      if (!open(dx, dy)) return;
      const reach = (sx, sy) => (open(sx, sy) ? -line : has.has(x + sx + dx + "," + (y + sy + dy)) ? line : 0);
      const [a, b] = dx ? [reach(0, -1), reach(0, 1)] : [reach(-1, 0), reach(1, 0)];
      if (dx) {
        ctx.moveTo(cx + dx * w, cy - g.cellY / 2 - a);
        ctx.lineTo(cx + dx * w, cy + g.cellY / 2 + b);
      } else {
        ctx.moveTo(cx - g.cell / 2 - a, cy + dy * h);
        ctx.lineTo(cx + g.cell / 2 + b, cy + dy * h);
      }
    };
    side(-1, 0);
    side(1, 0);
    side(0, -1);
    side(0, 1);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.lineCap = "round";
  ctx.globalAlpha = 0.75;
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.globalAlpha = 1;
}
