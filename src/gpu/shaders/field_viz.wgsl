struct SimParams {
  nx: u32,
  ny: u32,
  omega: f32,
  forceX: f32,
  uInlet: f32,
  isPressureMode: u32,
  isNoSlipWall: u32,
  dtSubRatio: f32,
  alphaSub: f32,
  tInlet: f32,
  tObstacle: f32,
  cu: f32,
  dx: f32,
  kCond: f32,
  vizMode: u32,
  fieldMin: f32,
  fieldMax: f32,
  zoom: f32,
  panX: f32,
  panY: f32,
};

@group(0) @binding(0) var<uniform> params: SimParams;
@group(0) @binding(1) var<storage, read> mask: array<u32>;
@group(0) @binding(2) var<storage, read> uxBuf: array<f32>;
@group(0) @binding(3) var<storage, read> uyBuf: array<f32>;
@group(0) @binding(4) var<storage, read> rhoBuf: array<f32>;
@group(0) @binding(5) var<storage, read> tempBuf: array<f32>;
@group(0) @binding(6) var<storage, read> vortBuf: array<f32>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var pts = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0)
  );
  var out: VsOut;
  let p = pts[vid];
  out.pos = vec4<f32>(p, 0.0, 1.0);
  // Flip Y so y=0 is bottom and y=1 is top in simulation coordinates
  out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

fn colormapVelocity(t: f32) -> vec3<f32> {
  let x = clamp(t, 0.0, 1.0);
  // Crisp scientific Viridis-Turbo hybrid
  let c0 = vec3<f32>(0.11, 0.16, 0.42);
  let c1 = vec3<f32>(0.05, 0.55, 0.72);
  let c2 = vec3<f32>(0.16, 0.78, 0.45);
  let c3 = vec3<f32>(0.96, 0.80, 0.18);
  let c4 = vec3<f32>(0.88, 0.22, 0.14);
  if (x < 0.25) { return mix(c0, c1, x * 4.0); }
  if (x < 0.50) { return mix(c1, c2, (x - 0.25) * 4.0); }
  if (x < 0.75) { return mix(c2, c3, (x - 0.50) * 4.0); }
  return mix(c3, c4, (x - 0.75) * 4.0);
}

fn colormapDiverging(t: f32) -> vec3<f32> {
  let x = clamp(t, 0.0, 1.0);
  let neg = vec3<f32>(0.09, 0.35, 0.82);
  let mid = vec3<f32>(0.97, 0.98, 0.99);
  let pos = vec3<f32>(0.85, 0.16, 0.16);
  if (x < 0.5) { return mix(neg, mid, x * 2.0); }
  return mix(mid, pos, (x - 0.5) * 2.0);
}

fn colormapThermal(t: f32) -> vec3<f32> {
  let x = clamp(t, 0.0, 1.0);
  let c0 = vec3<f32>(0.07, 0.14, 0.36);
  let c1 = vec3<f32>(0.52, 0.13, 0.48);
  let c2 = vec3<f32>(0.88, 0.31, 0.15);
  let c3 = vec3<f32>(0.99, 0.73, 0.16);
  let c4 = vec3<f32>(1.00, 0.96, 0.75);
  if (x < 0.25) { return mix(c0, c1, x * 4.0); }
  if (x < 0.50) { return mix(c1, c2, (x - 0.25) * 4.0); }
  if (x < 0.75) { return mix(c2, c3, (x - 0.50) * 4.0); }
  return mix(c3, c4, (x - 0.75) * 4.0);
}

fn sampleField(buf: ptr<storage, array<f32>, read>, gx: f32, gy: f32) -> f32 {
  let x0 = u32(clamp(floor(gx), 0.0, f32(params.nx - 1u)));
  let y0 = u32(clamp(floor(gy), 0.0, f32(params.ny - 1u)));
  let x1 = min(params.nx - 1u, x0 + 1u);
  let y1 = min(params.ny - 1u, y0 + 1u);
  let tx = gx - f32(x0);
  let ty = gy - f32(y0);
  let a = mix((*buf)[y0 * params.nx + x0], (*buf)[y0 * params.nx + x1], tx);
  let b = mix((*buf)[y1 * params.nx + x0], (*buf)[y1 * params.nx + x1], tx);
  return mix(a, b, ty);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  // Apply zoom and pan
  let uv = (in.uv - vec2<f32>(0.5, 0.5)) / max(params.zoom, 0.25) + vec2<f32>(0.5 - params.panX, 0.5 - params.panY);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4<f32>(0.96, 0.97, 0.98, 1.0);
  }

  let gx = uv.x * f32(params.nx - 1u);
  let gy = uv.y * f32(params.ny - 1u);
  let ix = u32(clamp(round(gx), 0.0, f32(params.nx - 1u)));
  let iy = u32(clamp(round(gy), 0.0, f32(params.ny - 1u)));
  let cell = mask[iy * params.nx + ix];

  if (cell == 1u) {
    // Solid obstacle: crisp slate-charcoal with subtle thermal tint if heated
    return vec4<f32>(0.18, 0.22, 0.29, 1.0);
  }
  if (cell == 2u) {
    // Channel wall
    return vec4<f32>(0.28, 0.33, 0.41, 1.0);
  }

  let range = max(params.fieldMax - params.fieldMin, 1e-6);
  var col = vec3<f32>(0.5);

  if (params.vizMode == 0u) {
    let u = sampleField(&uxBuf, gx, gy);
    let v = sampleField(&uyBuf, gx, gy);
    let mag = length(vec2<f32>(u, v)) * params.cu;
    let t = (mag - params.fieldMin) / range;
    col = colormapVelocity(t);
  } else if (params.vizMode == 1u) {
    let r = sampleField(&rhoBuf, gx, gy);
    let p = (r - 1.0) * 0.3333333;
    let t = (p - params.fieldMin) / range;
    col = colormapDiverging(t);
  } else if (params.vizMode == 2u) {
    let w = sampleField(&vortBuf, gx, gy);
    let t = (w - params.fieldMin) / range;
    col = colormapDiverging(t);
  } else if (params.vizMode == 3u) {
    let temp = sampleField(&tempBuf, gx, gy);
    let t = (temp - params.fieldMin) / range;
    col = colormapThermal(t);
  } else {
    // Combined: Temperature field + subtle vorticity & velocity iso-contours
    let temp = sampleField(&tempBuf, gx, gy);
    let t = (temp - params.fieldMin) / range;
    col = colormapThermal(t);
    let u = sampleField(&uxBuf, gx, gy);
    let v = sampleField(&uyBuf, gx, gy);
    let speed = length(vec2<f32>(u, v)) * params.cu;
    let contour = abs(fract(speed * 6.0) - 0.5);
    if (contour < 0.04) {
      col = mix(col, vec3<f32>(1.0, 1.0, 1.0), 0.25);
    }
  }

  return vec4<f32>(col, 1.0);
}
