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
@group(0) @binding(2) var<storage, read> fCurr: array<f32>;
@group(0) @binding(3) var<storage, read_write> uxBuf: array<f32>;
@group(0) @binding(4) var<storage, read_write> uyBuf: array<f32>;
@group(0) @binding(5) var<storage, read_write> rhoBuf: array<f32>;

const EX = array<f32, 9>(0.0, 1.0, 0.0, -1.0, 0.0, 1.0, -1.0, -1.0, 1.0);
const EY = array<f32, 9>(0.0, 0.0, 1.0, 0.0, -1.0, 1.0, 1.0, -1.0, -1.0);

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.nx || y >= params.ny) {
    return;
  }
  let idx = y * params.nx + x;
  if (mask[idx] != 0u) {
    uxBuf[idx] = 0.0;
    uyBuf[idx] = 0.0;
    rhoBuf[idx] = 1.0;
    return;
  }
  let base = idx * 9u;
  var r: f32 = 0.0;
  var mx: f32 = 0.0;
  var my: f32 = 0.0;
  for (var q: u32 = 0u; q < 9u; q = q + 1u) {
    let fq = fCurr[base + q];
    r = r + fq;
    mx = mx + EX[q] * fq;
    my = my + EY[q] * fq;
  }
  if (r <= 1e-6) { r = 1.0; }
  let fxBody = select(0.0, r * params.forceX, params.isPressureMode == 1u);
  rhoBuf[idx] = r;
  uxBuf[idx] = (mx + 0.5 * fxBody) / r;
  uyBuf[idx] = my / r;
}
