// Smoke clouds: a ball nobody sees through. terrain.lineOfSight asks here, so bots lose sight exactly like a person does.
export interface Cloud { x: number; y: number; z: number; r: number; t: number; life: number; floor?: number; ceil?: number }
export const clouds: Cloud[] = [];
/** does the line from a to b pass through a cloud for more than a metre and a half? */
export function smokeBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  for (const c of clouds) {
    const r = c.r * Math.min(1, c.t * 1.6) * Math.min(1, (c.life - c.t) / 2); if (r < 1) continue;
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1, fx = ax - c.x, fy = ay - c.y, fz = az - c.z;
    const b = (fx * dx + fy * dy + fz * dz) / L, q = b * b - (fx * fx + fy * fy + fz * fz - r * r); if (q <= 0) continue;
    const s = Math.sqrt(q); if (Math.min(L, -b + s) - Math.max(0, -b - s) > 1.5) return true;
  }
  return false;
}
