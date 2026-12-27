import type { GeometryConfig } from '../../types/simulation';

export const CELL_FLUID = 0;
export const CELL_OBSTACLE = 1;
export const CELL_WALL = 2;

export interface MaskBuildResult {
  mask: Uint8Array;
  obstacleCellCount: number;
  effectiveDiameterM: number;
  obstacleOutline: Array<{ x: number; y: number }>;
}

/**
 * Generates the computational cell mask (0 = fluid, 1 = obstacle, 2 = channel wall)
 * for the given grid dimensions and geometry configuration.
 */
export function buildObstacleMask(
  nx: number,
  ny: number,
  domainLengthM: number,
  domainHeightM: number,
  geometry: GeometryConfig
): MaskBuildResult {
  const mask = new Uint8Array(nx * ny);
  const dx = domainLengthM / nx;
  const dy = domainHeightM / ny;

  // Channel top and bottom walls (y = 0 and y = ny - 1)
  for (let x = 0; x < nx; x++) {
    mask[x] = CELL_WALL;
    mask[(ny - 1) * nx + x] = CELL_WALL;
  }

  const cx = geometry.centerX * domainLengthM;
  const cy = geometry.centerY * domainHeightM;
  const angleRad = (geometry.angleDeg * Math.PI) / 180;
  const cosA = Math.cos(-angleRad);
  const sinA = Math.sin(-angleRad);

  let obstacleCellCount = 0;
  const outline: Array<{ x: number; y: number }> = [];

  if (geometry.type === 'cylinder') {
    const r = Math.max(geometry.sizeMeters * 0.5, dx * 2);
    const r2 = r * r;
    for (let y = 1; y < ny - 1; y++) {
      const py = (y + 0.5) * dy;
      const dyc = py - cy;
      if (Math.abs(dyc) > r + dy) continue;
      for (let x = 1; x < nx - 1; x++) {
        const px = (x + 0.5) * dx;
        const dxc = px - cx;
        if (dxc * dxc + dyc * dyc <= r2) {
          mask[y * nx + x] = CELL_OBSTACLE;
          obstacleCellCount++;
        }
      }
    }
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      outline.push({
        x: (cx + r * Math.cos(theta)) / domainLengthM,
        y: (cy + r * Math.sin(theta)) / domainHeightM,
      });
    }
  } else if (geometry.type === 'rock') {
    const baseR = Math.max(geometry.sizeMeters * 0.5, dx * 2.5);
    const rockRadius = (theta: number): number => {
      return (
        baseR *
        (1.0 +
          0.16 * Math.cos(2 * theta + 0.4) +
          0.11 * Math.sin(3 * theta - 0.7) +
          0.07 * Math.cos(5 * theta + 1.2) +
          0.04 * Math.sin(7 * theta + 0.3))
      );
    };
    const maxR = baseR * 1.4;
    for (let y = 1; y < ny - 1; y++) {
      const py = (y + 0.5) * dy;
      const dyc = py - cy;
      if (Math.abs(dyc) > maxR) continue;
      for (let x = 1; x < nx - 1; x++) {
        const px = (x + 0.5) * dx;
        const dxc = px - cx;
        const rx = dxc * cosA - dyc * sinA;
        const ry = dxc * sinA + dyc * cosA;
        const dist = Math.hypot(rx, ry);
        const theta = Math.atan2(ry, rx);
        if (dist <= rockRadius(theta)) {
          mask[y * nx + x] = CELL_OBSTACLE;
          obstacleCellCount++;
        }
      }
    }
    const steps = 72;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const rr = rockRadius(theta);
      const lx = rr * Math.cos(theta);
      const ly = rr * Math.sin(theta);
      const wx = cx + lx * Math.cos(angleRad) - ly * Math.sin(angleRad);
      const wy = cy + lx * Math.sin(angleRad) + ly * Math.cos(angleRad);
      outline.push({
        x: wx / domainLengthM,
        y: wy / domainHeightM,
      });
    }
  } else if (geometry.type === 'airfoil') {
    const chord = Math.max(geometry.sizeMeters, dx * 6);
    const poly = generateNaca4Polygon(geometry.nacaCode || '2412', chord, 60);
    // Transform polygon to world coordinates
    const worldPoly = poly.map((pt) => {
      const lx = pt.x - chord * 0.35; // pivot around 35% chord
      const ly = pt.y;
      return {
        x: cx + lx * Math.cos(angleRad) - ly * Math.sin(angleRad),
        y: cy + lx * Math.sin(angleRad) + ly * Math.cos(angleRad),
      };
    });
    for (const pt of worldPoly) {
      outline.push({ x: pt.x / domainLengthM, y: pt.y / domainHeightM });
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const pt of worldPoly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const x0 = Math.max(1, Math.floor(minX / dx) - 1);
    const x1 = Math.min(nx - 2, Math.ceil(maxX / dx) + 1);
    const y0 = Math.max(1, Math.floor(minY / dy) - 1);
    const y1 = Math.min(ny - 2, Math.ceil(maxY / dy) + 1);

    for (let y = y0; y <= y1; y++) {
      const py = (y + 0.5) * dy;
      for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5) * dx;
        if (pointInPolygon(px, py, worldPoly)) {
          mask[y * nx + x] = CELL_OBSTACLE;
          obstacleCellCount++;
        }
      }
    }
  } else if (geometry.type === 'custom') {
    for (const stroke of geometry.customStrokes) {
      const val = stroke.mode === 'draw' ? CELL_OBSTACLE : CELL_FLUID;
      const radPx = Math.max(1.5, stroke.radiusNorm * Math.min(nx, ny));
      const rad2 = radPx * radPx;
      for (let i = 0; i < stroke.points.length; i++) {
        const p1 = stroke.points[i];
        const p0 = i > 0 ? stroke.points[i - 1] : p1;
        const steps = Math.max(
          1,
          Math.ceil(
            Math.hypot((p1.x - p0.x) * nx, (p1.y - p0.y) * ny) / Math.max(1, radPx * 0.35)
          )
        );
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const gx = (p0.x + (p1.x - p0.x) * t) * nx;
          const gy = (p0.y + (p1.y - p0.y) * t) * ny;
          const ix0 = Math.max(1, Math.floor(gx - radPx));
          const ix1 = Math.min(nx - 2, Math.ceil(gx + radPx));
          const iy0 = Math.max(1, Math.floor(gy - radPx));
          const iy1 = Math.min(ny - 2, Math.ceil(gy + radPx));
          for (let y = iy0; y <= iy1; y++) {
            for (let x = ix0; x <= ix1; x++) {
              const d2 = (x + 0.5 - gx) ** 2 + (y + 0.5 - gy) ** 2;
              if (d2 <= rad2) {
                mask[y * nx + x] = val;
              }
            }
          }
        }
      }
    }
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        if (mask[y * nx + x] === CELL_OBSTACLE) obstacleCellCount++;
      }
    }
  }

  const area = obstacleCellCount * dx * dy;
  const effectiveDiameterM =
    obstacleCellCount > 0 ? Math.sqrt((4 * area) / Math.PI) : geometry.sizeMeters;

  return {
    mask,
    obstacleCellCount,
    effectiveDiameterM,
    obstacleOutline: outline,
  };
}

/**
 * Generates NACA 4-digit airfoil closed polygon coordinates in meters.
 */
export function generateNaca4Polygon(
  code: string,
  chord: number,
  samplesPerSide = 50
): Array<{ x: number; y: number }> {
  const clean = code.replace(/[^0-9]/g, '').padStart(4, '0').slice(0, 4);
  const m = parseInt(clean[0], 10) / 100; // max camber
  const p = parseInt(clean[1], 10) / 10; // location of max camber
  const t = parseInt(clean.slice(2, 4), 10) / 100; // max thickness

  const upper: Array<{ x: number; y: number }> = [];
  const lower: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= samplesPerSide; i++) {
    // Cosine spacing for smooth leading/trailing edge resolution
    const beta = (i / samplesPerSide) * Math.PI;
    const xc = 0.5 * (1 - Math.cos(beta));
    const yt =
      5 *
      t *
      (0.2969 * Math.sqrt(xc) -
        0.126 * xc -
        0.3516 * xc * xc +
        0.2843 * xc * xc * xc -
        0.1015 * xc * xc * xc * xc);

    let yc = 0;
    let dycDx = 0;
    if (m > 0 && p > 0) {
      if (xc < p) {
        yc = (m / (p * p)) * (2 * p * xc - xc * xc);
        dycDx = ((2 * m) / (p * p)) * (p - xc);
      } else {
        yc = (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * xc - xc * xc);
        dycDx = ((2 * m) / ((1 - p) * (1 - p))) * (p - xc);
      }
    }
    const theta = Math.atan(dycDx);
    upper.push({
      x: (xc - yt * Math.sin(theta)) * chord,
      y: (yc + yt * Math.cos(theta)) * chord,
    });
    lower.push({
      x: (xc + yt * Math.sin(theta)) * chord,
      y: (yc - yt * Math.cos(theta)) * chord,
    });
  }

  return [...upper, ...lower.slice(1, -1).reverse()];
}

function pointInPolygon(
  px: number,
  py: number,
  poly: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
