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
@group(0) @binding(2) var<storage, read> tempMid: array<f32>;
@group(0) @binding(3) var<storage, read_write> tempDst: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.nx || y >= params.ny) {
    return;
  }
  let idx = y * params.nx + x;
  let cell = mask[idx];
  if (cell == 1u) {
    tempDst[idx] = params.tObstacle;
    return;
  }
  if (x == 0u) {
    tempDst[idx] = params.tInlet;
    return;
  }
  if (x == params.nx - 1u) {
    tempDst[idx] = tempMid[y * params.nx + (params.nx - 2u)];
    return;
  }
  if (y == 0u) {
    tempDst[idx] = tempMid[params.nx + x];
    return;
  }
  if (y == params.ny - 1u) {
    tempDst[idx] = tempMid[(params.ny - 2u) * params.nx + x];
    return;
  }

  let tc = tempMid[idx];
  let tw = tempMid[idx - 1u];
  let te = tempMid[idx + 1u];
  let ts = tempMid[idx - params.nx];
  let tn = tempMid[idx + params.nx];

  let lapT = te + tw + tn + ts - 4.0 * tc;
  tempDst[idx] = tc + params.alphaSub * lapT;
}
