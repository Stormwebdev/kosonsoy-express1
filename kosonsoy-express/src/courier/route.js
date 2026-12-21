/** Nuqtaning yo'l chizig'iga proyeksiyasi: chiziqdan uzoqligi va shu nuqtadan oxirigacha qolgan masofa (metr). */
export function progress(geometry, p) {
  const kx = Math.cos(p.lat * Math.PI / 180) * 111_320, ky = 110_540;
  const pts = geometry.map(([lat, lng]) => [(lng - p.lng) * kx, (lat - p.lat) * ky]);
  let best = { off: Infinity, i: 0, t: 0 };
  const len = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay, l2 = dx * dx + dy * dy;
    len.push(Math.sqrt(l2));
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    if (off < best.off) best = { off, i, t };
  }
  const sum = a => a.reduce((x, y) => x + y, 0);
  return { off: best.off, remaining: (len[best.i] ?? 0) * (1 - best.t) + sum(len.slice(best.i + 1)), total: sum(len) };
}
export const fmtDist = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;
