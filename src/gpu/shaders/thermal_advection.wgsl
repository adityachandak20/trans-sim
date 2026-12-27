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
@group(0) @binding(4) var<storage, read> tempSrc: array<f32>;
@group(0) @binding(5) var<storage, read_write> tempMid: array<f32>;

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
    tempMid[idx] = params.tObstacle;
    return;
  }
  if (x == 0u) {
    tempMid[idx] = params.tInlet;
    return;
  }
  if (x == params.nx - 1u || y == 0u || y == params.ny - 1u || cell == 2u) {
    tempMid[idx] = tempSrc[idx];
    return;
  }

  let tc = tempSrc[idx];
  let tw = tempSrc[idx - 1u];
  let te = tempSrc[idx + 1u];
  let ts = tempSrc[idx - params.nx];
  let tn = tempSrc[idx + params.nx];

  let u = uxBuf[idx];
  let v = uyBuf[idx];

  let dTdx = select(te - tc, tc - tw, u >= 0.0);
  let dTdy = select(tn - tc, tc - ts, v >= 0.0);

  tempMid[idx] = tc - params.dtSubRatio * (u * dTdx + v * dTdy);
}
