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
@group(0) @binding(2) var<storage, read> tempBuf: array<f32>;
@group(0) @binding(3) var<storage, read_write> fluxBuf: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.nx || y >= params.ny) {
    return;
  }
  let idx = y * params.nx + x;
  if (x == 0u || x == params.nx - 1u || y == 0u || y == params.ny - 1u || mask[idx] != 0u) {
    fluxBuf[idx] = 0.0;
    return;
  }
  var maxFlux: f32 = 0.0;
  let tc = tempBuf[idx];
  let nIndices = array<u32, 4>(idx - 1u, idx + 1u, idx - params.nx, idx + params.nx);
  for (var i: u32 = 0u; i < 4u; i = i + 1u) {
    let nIdx = nIndices[i];
    if (mask[nIdx] == 1u) {
      let qLocal = params.kCond * (tempBuf[nIdx] - tc) / max(params.dx, 1e-8);
      if (abs(qLocal) > abs(maxFlux)) {
        maxFlux = qLocal;
      }
    }
  }
  fluxBuf[idx] = maxFlux;
}
