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
@group(0) @binding(4) var<storage, read_write> vortBuf: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.nx || y >= params.ny) {
    return;
  }
  let idx = y * params.nx + x;
  if (x == 0u || x == params.nx - 1u || y == 0u || y == params.ny - 1u || mask[idx] != 0u) {
    vortBuf[idx] = 0.0;
    return;
  }
  let dvdx = (uyBuf[idx + 1u] - uyBuf[idx - 1u]) * 0.5 * params.cu;
  let dudy = (uxBuf[idx + params.nx] - uxBuf[idx - params.nx]) * 0.5 * params.cu;
  vortBuf[idx] = (dvdx - dudy) / max(params.dx, 1e-8);
}
