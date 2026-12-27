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

struct Particle {
  x: f32,
  y: f32,
  age: f32,
  seed: f32,
};

@group(0) @binding(0) var<uniform> params: SimParams;
@group(0) @binding(1) var<storage, read> mask: array<u32>;
@group(0) @binding(2) var<storage, read> uxBuf: array<f32>;
@group(0) @binding(3) var<storage, read> uyBuf: array<f32>;
@group(0) @binding(4) var<storage, read_write> particles: array<Particle>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= arrayLength(&particles)) {
    return;
  }
  var p = particles[i];
  let gx = clamp(p.x * f32(params.nx - 1u), 0.0, f32(params.nx - 2u));
  let gy = clamp(p.y * f32(params.ny - 1u), 0.0, f32(params.ny - 2u));
  let x0 = u32(gx);
  let y0 = u32(gy);
  let tx = gx - f32(x0);
  let ty = gy - f32(y0);

  let i00 = y0 * params.nx + x0;
  let i10 = i00 + 1u;
  let i01 = i00 + params.nx;
  let i11 = i01 + 1u;

  let u = mix(mix(uxBuf[i00], uxBuf[i10], tx), mix(uxBuf[i01], uxBuf[i11], tx), ty);
  let v = mix(mix(uyBuf[i00], uyBuf[i10], tx), mix(uyBuf[i01], uyBuf[i11], tx), ty);

  // Advance in normalized domain coordinates
  p.x = p.x + (u * 2.5) / f32(params.nx);
  p.y = p.y + (v * 2.5) / f32(params.ny);
  p.age = p.age + 1.0;

  let ix = u32(clamp(p.x * f32(params.nx - 1u), 0.0, f32(params.nx - 1u)));
  let iy = u32(clamp(p.y * f32(params.ny - 1u), 0.0, f32(params.ny - 1u)));
  let hitSolid = mask[iy * params.nx + ix] != 0u;

  if (p.x >= 0.995 || p.x <= 0.002 || p.y <= 0.015 || p.y >= 0.985 || hitSolid || p.age > 900.0) {
    p.x = 0.006;
    p.y = 0.05 + 0.90 * fract(p.seed + p.age * 0.0137);
    p.age = 0.0;
  }

  particles[i] = p;
}
