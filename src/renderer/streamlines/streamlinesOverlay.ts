import { CELL_FLUID } from '../../solver/geometry/obstacleMask';
import type { FieldSnapshot } from '../../solver/types';
import type { ExtractionLine, PhysicsRegionId } from '../../types/simulation';

export interface CpuParticle {
  x: number;
  y: number;
  age: number;
}

export function createCpuParticles(count = 420): CpuParticle[] {
  const out: CpuParticle[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: Math.random() * 0.96,
      y: 0.04 + Math.random() * 0.92,
      age: Math.random() * 200,
    });
  }
  return out;
}

export function advanceCpuParticles(
  particles: CpuParticle[],
  snapshot: FieldSnapshot
): void {
  const { nx, ny, ux, uy, mask } = snapshot;
  if (nx === 0 || ny === 0) return;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const gx = Math.max(0, Math.min(nx - 2, p.x * (nx - 1)));
    const gy = Math.max(0, Math.min(ny - 2, p.y * (ny - 1)));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const tx = gx - x0;
    const ty = gy - y0;
    const i00 = y0 * nx + x0;

    const u =
      (ux[i00] * (1 - tx) + ux[i00 + 1] * tx) * (1 - ty) +
      (ux[i00 + nx] * (1 - tx) + ux[i00 + nx + 1] * tx) * ty;
    const v =
      (uy[i00] * (1 - tx) + uy[i00 + 1] * tx) * (1 - ty) +
      (uy[i00 + nx] * (1 - tx) + uy[i00 + nx + 1] * tx) * ty;

    p.x += (u * 2.4) / nx;
    p.y += (v * 2.4) / ny;
    p.age += 1;

    const ix = Math.max(0, Math.min(nx - 1, Math.round(p.x * (nx - 1))));
    const iy = Math.max(0, Math.min(ny - 1, Math.round(p.y * (ny - 1))));
    if (
      p.x >= 0.992 ||
      p.x <= 0.003 ||
      p.y <= 0.015 ||
      p.y >= 0.985 ||
      mask[iy * nx + ix] !== CELL_FLUID ||
      p.age > 700
    ) {
      p.x = 0.006;
      p.y = 0.04 + Math.random() * 0.92;
      p.age = 0;
    }
  }
}

/**
 * Draws coordinate grid, streamlines with direction indicators, velocity-aligned
 * particle trails, vector arrows, obstacle contour, line extraction probe,
 * and Physics Explorer region highlights on the high-DPI overlay canvas.
 */
export function renderScientificOverlay(
  canvas: HTMLCanvasElement,
  snapshot: FieldSnapshot | null,
  options: {
    showStreamlines: boolean;
    showParticles: boolean;
    showVectors: boolean;
    showGrid: boolean;
    zoom: number;
    panX: number;
    panY: number;
    domainLengthM: number;
    domainHeightM: number;
    obstacleCenterX: number;
    obstacleCenterY: number;
    obstacleSizeM: number;
    obstacleOutline: Array<{ x: number; y: number }>;
    extractionLine: ExtractionLine | null;
    highlightedRegion: PhysicsRegionId | null;
    gpuParticles?: Float32Array;
    cpuParticles?: CpuParticle[];
  }
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.clearRect(0, 0, w, h);

  if (!snapshot || snapshot.nx === 0) return;
  const { nx, ny, ux, uy, mask } = snapshot;

  const toScreenX = (normX: number) =>
    w * 0.5 + (normX - 0.5 + options.panX) * w * options.zoom;
  const toScreenY = (normY: number) =>
    h * 0.5 + (0.5 - normY + options.panY) * h * options.zoom;

  // 0. Coordinate Grid Overlay
  if (options.showGrid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = Math.max(1, dpr * 0.6);
    ctx.font = `${Math.round(9 * dpr)}px "JetBrains Mono", monospace`;

    const xDivs = 8;
    const yDivs = 4;
    for (let i = 1; i < xDivs; i++) {
      const nxNorm = i / xDivs;
      const sx = toScreenX(nxNorm);
      ctx.beginPath();
      ctx.moveTo(sx, toScreenY(0));
      ctx.lineTo(sx, toScreenY(1));
      ctx.stroke();
      ctx.fillText(
        `${(nxNorm * options.domainLengthM).toFixed(2)}m`,
        sx + 3 * dpr,
        toScreenY(0.03)
      );
    }
    for (let j = 1; j < yDivs; j++) {
      const nyNorm = j / yDivs;
      const sy = toScreenY(nyNorm);
      ctx.beginPath();
      ctx.moveTo(toScreenX(0), sy);
      ctx.lineTo(toScreenX(1), sy);
      ctx.stroke();
      ctx.fillText(
        `${(nyNorm * options.domainHeightM).toFixed(2)}m`,
        toScreenX(0.01),
        sy - 3 * dpr
      );
    }
    ctx.restore();
  }

  // 1. Streamlines via RK2 integration + directional arrowheads
  if (options.showStreamlines) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.lineWidth = Math.max(1, dpr * 0.8);
    const seedRows = 14;
    const maxSteps = 100;
    const ds = 1.6;

    for (let r = 1; r < seedRows; r++) {
      let gx = 2;
      let gy = (r / seedRows) * (ny - 2) + 0.5;
      ctx.beginPath();
      ctx.moveTo(toScreenX(gx / (nx - 1)), toScreenY(gy / (ny - 1)));

      for (let step = 0; step < maxSteps; step++) {
        const ix = Math.floor(gx);
        const iy = Math.floor(gy);
        if (ix < 1 || ix >= nx - 2 || iy < 1 || iy >= ny - 2) break;
        const idx = iy * nx + ix;
        if (mask[idx] !== CELL_FLUID) break;

        const u1 = ux[idx];
        const v1 = uy[idx];
        const mag1 = Math.hypot(u1, v1);
        if (mag1 < 1e-6) break;

        const mx = gx + (u1 / mag1) * ds * 0.5;
        const my = gy + (v1 / mag1) * ds * 0.5;
        const mixIdx =
          Math.max(1, Math.min(ny - 2, Math.floor(my))) * nx +
          Math.max(1, Math.min(nx - 2, Math.floor(mx)));
        const u2 = ux[mixIdx];
        const v2 = uy[mixIdx];
        const mag2 = Math.hypot(u2, v2);
        if (mag2 < 1e-6) break;

        gx += (u2 / mag2) * ds;
        gy += (v2 / mag2) * ds;
        const sx = toScreenX(gx / (nx - 1));
        const sy = toScreenY(gy / (ny - 1));
        ctx.lineTo(sx, sy);

        // Subtle direction indicator every 32 steps
        if (step > 0 && step % 34 === 0 && r % 2 === 1) {
          const ang = Math.atan2(-(v2 / mag2), u2 / mag2);
          const aLen = 4.5 * dpr;
          ctx.moveTo(sx, sy);
          ctx.lineTo(
            sx - aLen * Math.cos(ang - 0.45),
            sy - aLen * Math.sin(ang - 0.45)
          );
          ctx.moveTo(sx, sy);
          ctx.lineTo(
            sx - aLen * Math.cos(ang + 0.45),
            sy - aLen * Math.sin(ang + 0.45)
          );
          ctx.moveTo(sx, sy);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Velocity vector arrows
  if (options.showVectors) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1, dpr * 0.75);
    const stepX = Math.max(8, Math.floor(nx / 28));
    const stepY = Math.max(6, Math.floor(ny / 14));

    for (let y = stepY; y < ny - 2; y += stepY) {
      for (let x = stepX; x < nx - 2; x += stepX) {
        const idx = y * nx + x;
        if (mask[idx] !== CELL_FLUID) continue;
        const u = ux[idx];
        const v = uy[idx];
        const mag = Math.hypot(u, v);
        if (mag < 1e-5) continue;
        const sx = toScreenX(x / (nx - 1));
        const sy = toScreenY(y / (ny - 1));
        const len = Math.min(18 * options.zoom, Math.max(5, mag * 260 * options.zoom));
        const dx = (u / mag) * len;
        const dy = -(v / mag) * len;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dx, sy + dy);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 3. Tracer Particle Trails (velocity-aligned streaks from live solver velocity)
  if (options.showParticles) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = Math.max(1.2, dpr * 1.15);
    ctx.lineCap = 'round';
    const radius = Math.max(1.2, dpr * 0.95);

    const drawTrail = (px: number, py: number) => {
      const ix = Math.max(0, Math.min(nx - 1, Math.round(px * (nx - 1))));
      const iy = Math.max(0, Math.min(ny - 1, Math.round(py * (ny - 1))));
      const idx = iy * nx + ix;
      const u = ux[idx];
      const v = uy[idx];
      const sx = toScreenX(px);
      const sy = toScreenY(py);
      const trailScale = 140 * dpr * options.zoom;
      const tx = sx - u * trailScale;
      const ty = sy + v * trailScale;

      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    if (options.gpuParticles && options.gpuParticles.length >= 4) {
      for (let i = 0; i < options.gpuParticles.length; i += 4) {
        drawTrail(options.gpuParticles[i], options.gpuParticles[i + 1]);
      }
    } else if (options.cpuParticles) {
      for (const p of options.cpuParticles) {
        drawTrail(p.x, p.y);
      }
    }
    ctx.restore();
  }

  // 4. Crisp obstacle outline
  if (options.obstacleOutline.length > 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(1.5, dpr * 1.1);
    ctx.beginPath();
    options.obstacleOutline.forEach((pt, idx) => {
      const sx = toScreenX(pt.x);
      const sy = toScreenY(pt.y);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // 5. Interactive Line Extraction Probe
  if (options.extractionLine) {
    const { x0, y0, x1, y1 } = options.extractionLine;
    const sx0 = toScreenX(x0);
    const sy0 = toScreenY(y0);
    const sx1 = toScreenX(x1);
    const sy1 = toScreenY(y1);
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2 * dpr;
    ctx.setLineDash([5 * dpr, 4 * dpr]);
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.lineTo(sx1, sy1);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#155EEF';
    ctx.lineWidth = 1.5 * dpr;
    for (const [px, py] of [
      [sx0, sy0],
      [sx1, sy1],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 4 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Physics Explorer Highlight Callout
  if (options.highlightedRegion) {
    const rNormX = options.obstacleSizeM / options.domainLengthM;
    const rNormY = options.obstacleSizeM / options.domainHeightM;
    let hx = options.obstacleCenterX;
    let hy = options.obstacleCenterY;
    let label = '';

    if (options.highlightedRegion === 'stagnation') {
      hx = options.obstacleCenterX - rNormX * 0.55;
      hy = options.obstacleCenterY;
      label = 'Stagnation Point';
    } else if (options.highlightedRegion === 'boundary-layer') {
      hx = options.obstacleCenterX;
      hy = options.obstacleCenterY + rNormY * 0.62;
      label = 'Boundary Layer';
    } else if (options.highlightedRegion === 'separation') {
      hx = options.obstacleCenterX + rNormX * 0.55;
      hy = options.obstacleCenterY + rNormY * 0.42;
      label = 'Separation Region';
    } else if (options.highlightedRegion === 'vortex-core') {
      hx = options.obstacleCenterX + rNormX * 1.8;
      hy = options.obstacleCenterY;
      label = 'Vortex Core';
    } else if (options.highlightedRegion === 'thermal-plume') {
      hx = options.obstacleCenterX + rNormX * 2.4;
      hy = options.obstacleCenterY;
      label = 'Thermal Plume';
    }

    const sx = toScreenX(Math.max(0.05, Math.min(0.95, hx)));
    const sy = toScreenY(Math.max(0.08, Math.min(0.92, hy)));
    const rad = Math.max(18 * dpr, rNormX * w * 0.45 * options.zoom);

    ctx.save();
    ctx.strokeStyle = '#FACC15';
    ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
    ctx.lineWidth = 2 * dpr;
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `600 ${Math.round(10 * dpr)}px Inter, sans-serif`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(23, 32, 51, 0.9)';
    ctx.fillRect(sx - tw * 0.5 - 6 * dpr, sy - rad - 22 * dpr, tw + 12 * dpr, 16 * dpr);
    ctx.fillStyle = '#FACC15';
    ctx.fillText(label, sx - tw * 0.5, sy - rad - 10 * dpr);
    ctx.restore();
  }
}
