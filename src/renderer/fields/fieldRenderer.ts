import type { LatticeScaling } from '../../physics/units';
import { CELL_OBSTACLE, CELL_WALL } from '../../solver/geometry/obstacleMask';
import type { FieldSnapshot } from '../../solver/types';
import type { SimulationConfig, VisualizationMode } from '../../types/simulation';
import { buildColormapLut } from '../colormaps/colormaps';

export interface FieldRange {
  min: number;
  max: number;
  unit: string;
  label: string;
}

export function computeFieldRange(
  mode: VisualizationMode,
  config: SimulationConfig,
  scaling: LatticeScaling,
  snapshot: FieldSnapshot | null
): FieldRange {
  if (mode === 'velocity') {
    let maxV = Math.max(scaling.uRefMs * 1.8, 0.01);
    if (snapshot) {
      let localMax = 0;
      const step = Math.max(1, Math.floor(snapshot.ux.length / 4096));
      for (let i = 0; i < snapshot.ux.length; i += step) {
        if (snapshot.mask[i] !== 0) continue;
        const m = Math.hypot(snapshot.ux[i], snapshot.uy[i]) * scaling.cu;
        if (m > localMax) localMax = m;
      }
      if (localMax > 1e-5) maxV = Math.max(localMax * 1.05, scaling.uRefMs);
    }
    return { min: 0, max: maxV, unit: 'm/s', label: 'Velocity Magnitude |u|' };
  }

  if (mode === 'pressure') {
    const pSpan = Math.max(
      Math.abs(config.flow.pressureDropPa),
      0.5 * config.flow.densityKgm3 * scaling.uRefMs * scaling.uRefMs * 2.5,
      0.5
    );
    return { min: -pSpan, max: pSpan, unit: 'Pa', label: 'Gauge Pressure Δp' };
  }

  if (mode === 'vorticity') {
    const wSpan = Math.max(
      (scaling.uRefMs / Math.max(config.geometry.sizeMeters, 0.01)) * 4.5,
      5.0
    );
    return { min: -wSpan, max: wSpan, unit: 's⁻¹', label: 'Vorticity ω' };
  }

  // temperature or combined
  const tMin = Math.min(config.thermal.inletTempK, config.thermal.obstacleTempK);
  const tMax = Math.max(
    config.thermal.inletTempK,
    config.thermal.obstacleTempK,
    tMin + 1
  );
  return {
    min: tMin,
    max: tMax,
    unit: 'K',
    label: mode === 'combined' ? 'Temperature T + Contours' : 'Temperature T',
  };
}

const lutCache = new Map<VisualizationMode, Uint8ClampedArray>();
let offscreenCanvas: HTMLCanvasElement | null = null;
let offscreenImageData: ImageData | null = null;

/**
 * Renders a FieldSnapshot onto a 2D canvas with smooth bilinear upscaling,
 * pan/zoom support, and scientific colormaps.
 */
export function renderCpuFieldToCanvas(
  canvas: HTMLCanvasElement,
  snapshot: FieldSnapshot,
  mode: VisualizationMode,
  range: FieldRange,
  scaling: LatticeScaling,
  zoom: number,
  panX: number,
  panY: number
): void {
  const { nx, ny, ux, uy, rho, temp, vorticity, mask } = snapshot;
  if (nx === 0 || ny === 0) return;

  let lut = lutCache.get(mode);
  if (!lut) {
    lut = buildColormapLut(mode);
    lutCache.set(mode, lut);
  }

  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas');
  }
  if (offscreenCanvas.width !== nx || offscreenCanvas.height !== ny) {
    offscreenCanvas.width = nx;
    offscreenCanvas.height = ny;
    offscreenImageData = null;
  }
  const octx = offscreenCanvas.getContext('2d');
  if (!octx) return;

  if (!offscreenImageData) {
    offscreenImageData = octx.createImageData(nx, ny);
  }
  const data = offscreenImageData.data;
  const span = Math.max(range.max - range.min, 1e-6);

  for (let y = 0; y < ny; y++) {
    // Flip Y for canvas top-down coordinates
    const simY = ny - 1 - y;
    for (let x = 0; x < nx; x++) {
      const simIdx = simY * nx + x;
      const pxIdx = (y * nx + x) * 4;
      const cell = mask[simIdx];

      if (cell === CELL_OBSTACLE) {
        data[pxIdx] = 46;
        data[pxIdx + 1] = 56;
        data[pxIdx + 2] = 74;
        data[pxIdx + 3] = 255;
        continue;
      }
      if (cell === CELL_WALL) {
        data[pxIdx] = 71;
        data[pxIdx + 1] = 85;
        data[pxIdx + 2] = 105;
        data[pxIdx + 3] = 255;
        continue;
      }

      let val = 0;
      if (mode === 'velocity') {
        val = Math.hypot(ux[simIdx], uy[simIdx]) * scaling.cu;
      } else if (mode === 'pressure') {
        val = (rho[simIdx] - 1.0) * (1 / 3) * scaling.cp;
      } else if (mode === 'vorticity') {
        val = vorticity[simIdx];
      } else {
        val = temp[simIdx];
      }

      const norm = Math.max(0, Math.min(1, (val - range.min) / span));
      const lutIdx = Math.round(norm * 255) * 3;
      let r = lut[lutIdx];
      let g = lut[lutIdx + 1];
      let b = lut[lutIdx + 2];

      if (mode === 'combined') {
        const speed = Math.hypot(ux[simIdx], uy[simIdx]) * scaling.cu;
        const frac = Math.abs(((speed * 6) % 1) - 0.5);
        if (frac < 0.04) {
          r = Math.round(r * 0.75 + 255 * 0.25);
          g = Math.round(g * 0.75 + 255 * 0.25);
          b = Math.round(b * 0.75 + 255 * 0.25);
        }
      }

      data[pxIdx] = r;
      data[pxIdx + 1] = g;
      data[pxIdx + 2] = b;
      data[pxIdx + 3] = 255;
    }
  }

  octx.putImageData(offscreenImageData, 0, 0);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.fillStyle = '#F5F7FA';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const w = canvas.width;
  const h = canvas.height;
  ctx.translate(w * 0.5 + panX * w * zoom, h * 0.5 + panY * h * zoom);
  ctx.scale(zoom, zoom);
  ctx.drawImage(offscreenCanvas, -w * 0.5, -h * 0.5, w, h);
  ctx.restore();
}
