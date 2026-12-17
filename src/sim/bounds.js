/**
 * Skating area shapes. `boundsInfo` returns how far a point is inside the edge
 * (negative when outside) and the unit normal pointing back into the ice.
 */

/** Shoreline radius of the pond at polar angle `a` (an irregular, natural outline). */
export function pondRadius(bounds, a) {
  return bounds.radius * (1 + 0.07 * Math.sin(3 * a + 1.1) + 0.045 * Math.sin(5 * a + 0.4) + 0.03 * Math.sin(2 * a + 2.0));
}

export function boundsInfo(bounds, x, z) {
  if (bounds.type === 'pond') {
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const R = pondRadius(bounds, a);
    const inv = r > 1e-6 ? 1 / r : 0;
    return { dist: R - r, nx: -x * inv, nz: -z * inv };
  }
  // Rounded rectangle (an ice rink).
  const { halfL, halfW, cornerR } = bounds;
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const qx = ax - (halfL - cornerR);
  const qz = az - (halfW - cornerR);
  const sx = x < 0 ? -1 : 1;
  const sz = z < 0 ? -1 : 1;
  if (qx > 0 && qz > 0) {
    const d = Math.hypot(qx, qz);
    return { dist: cornerR - d, nx: (-sx * qx) / d, nz: (-sz * qz) / d };
  }
  const dx = halfL - ax;
  const dz = halfW - az;
  if (dx < dz) return { dist: dx, nx: -sx, nz: 0 };
  return { dist: dz, nx: 0, nz: -sz };
}

/** Sample the outline as a closed list of [x, z] points (for drawing boards or shores). */
export function boundsOutline(bounds, n = 128) {
  const pts = [];
  if (bounds.type === 'pond') {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const R = pondRadius(bounds, a);
      pts.push([Math.cos(a) * R, Math.sin(a) * R]);
    }
    return pts;
  }
  const { halfL, halfW, cornerR } = bounds;
  const per = Math.max(4, Math.floor(n / 4));
  const corners = [
    [halfL - cornerR, halfW - cornerR, 0],
    [-(halfL - cornerR), halfW - cornerR, Math.PI / 2],
    [-(halfL - cornerR), -(halfW - cornerR), Math.PI],
    [halfL - cornerR, -(halfW - cornerR), (3 * Math.PI) / 2],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= per; i++) {
      const a = a0 + (i / per) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * cornerR, cz + Math.sin(a) * cornerR]);
    }
  }
  return pts;
}
