import type { VisualizationMode } from '../../types/simulation';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixRgb(
  c0: [number, number, number],
  c1: [number, number, number],
  t: number
): [number, number, number] {
  return [
    Math.round(lerp(c0[0], c1[0], t)),
    Math.round(lerp(c0[1], c1[1], t)),
    Math.round(lerp(c0[2], c1[2], t)),
  ];
}

function sampleStops(
  stops: Array<[number, number, number]>,
  t: number
): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  const seg = (stops.length - 1) * x;
  const idx = Math.min(stops.length - 2, Math.floor(seg));
  const frac = seg - idx;
  return mixRgb(stops[idx], stops[idx + 1], frac);
}

const VELOCITY_STOPS: Array<[number, number, number]> = [
  [28, 41, 107],
  [13, 140, 184],
  [41, 199, 115],
  [245, 204, 46],
  [224, 56, 36],
];

const DIVERGING_STOPS: Array<[number, number, number]> = [
  [23, 89, 209],
  [247, 250, 252],
  [217, 41, 41],
];

const THERMAL_STOPS: Array<[number, number, number]> = [
  [18, 36, 92],
  [133, 33, 122],
  [224, 79, 38],
  [252, 186, 41],
  [255, 245, 191],
];

export function buildColormapLut(
  mode: VisualizationMode
): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  const stops =
    mode === 'pressure' || mode === 'vorticity'
      ? DIVERGING_STOPS
      : mode === 'temperature' || mode === 'combined'
        ? THERMAL_STOPS
        : VELOCITY_STOPS;

  for (let i = 0; i < 256; i++) {
    const [r, g, b] = sampleStops(stops, i / 255);
    lut[i * 3 + 0] = r;
    lut[i * 3 + 1] = g;
    lut[i * 3 + 2] = b;
  }
  return lut;
}

export function getColormapCssGradient(mode: VisualizationMode): string {
  const stops =
    mode === 'pressure' || mode === 'vorticity'
      ? DIVERGING_STOPS
      : mode === 'temperature' || mode === 'combined'
        ? THERMAL_STOPS
        : VELOCITY_STOPS;
  const parts = stops.map(
    (c, i) => `rgb(${c[0]}, ${c[1]}, ${c[2]}) ${Math.round((i / (stops.length - 1)) * 100)}%`
  );
  return `linear-gradient(to top, ${parts.join(', ')})`;
}
