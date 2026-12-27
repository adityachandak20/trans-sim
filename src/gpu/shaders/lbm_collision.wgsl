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
@group(0) @binding(2) var<storage, read> fSrc: array<f32>;
@group(0) @binding(3) var<storage, read_write> fPost: array<f32>;
@group(0) @binding(4) var<storage, read_write> uxBuf: array<f32>;
@group(0) @binding(5) var<storage, read_write> uyBuf: array<f32>;
@group(0) @binding(6) var<storage, read_write> rhoBuf: array<f32>;

const EX = array<f32, 9>(0.0, 1.0, 0.0, -1.0, 0.0, 1.0, -1.0, -1.0, 1.0);
const EY = array<f32, 9>(0.0, 0.0, 1.0, 0.0, -1.0, 1.0, 1.0, -1.0, -1.0);
const W = array<f32, 9>(
  0.44444444, 0.11111111, 0.11111111, 0.11111111, 0.11111111,
  0.02777778, 0.02777778, 0.02777778, 0.02777778
);

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let x = gid.x;
  let y = gid.y;
  if (x >= params.nx || y >= params.ny) {
    return;
  }
  let idx = y * params.nx + x;
  let cell = mask[idx];
  let base = idx * 9u;

  if (cell != 0u) {
    uxBuf[idx] = 0.0;
    uyBuf[idx] = 0.0;
    for (var q: u32 = 0u; q < 9u; q = q + 1u) {
      fPost[base + q] = fSrc[base + q];
    }
    return;
  }

  var r: f32 = 0.0;
  var mx: f32 = 0.0;
  var my: f32 = 0.0;
  for (var q: u32 = 0u; q < 9u; q = q + 1u) {
    let fq = fSrc[base + q];
    r = r + fq;
    mx = mx + EX[q] * fq;
    my = my + EY[q] * fq;
  }
  if (r <= 1e-6) {
    r = 1.0;
  }

  let fxBody = select(0.0, r * params.forceX, params.isPressureMode == 1u);
  let u = (mx + 0.5 * fxBody) / r;
  let v = my / r;

  rhoBuf[idx] = r;
  uxBuf[idx] = u;
  uyBuf[idx] = v;

  let u2 = u * u + v * v;
  var qxx: f32 = 0.0;
  var qxy: f32 = 0.0;
  var qyy: f32 = 0.0;
  var feqArr: array<f32, 9>;

  for (var q: u32 = 0u; q < 9u; q = q + 1u) {
    let eu = EX[q] * u + EY[q] * v;
    let feq = W[q] * r * (1.0 + 3.0 * eu + 4.5 * eu * eu - 1.5 * u2);
    feqArr[q] = feq;
    let fneq = fSrc[base + q] - feq;
    qxx = qxx + EX[q] * EX[q] * fneq;
    qxy = qxy + EX[q] * EY[q] * fneq;
    qyy = qyy + EY[q] * EY[q] * fneq;
  }

  let tau0 = 1.0 / max(params.omega, 1e-4);
  let qMag = sqrt(qxx * qxx + 2.0 * qxy * qxy + qyy * qyy);
  let cs2 = 0.025;
  let tauEff = 0.5 * (tau0 + sqrt(tau0 * tau0 + (18.0 * 1.41421356 * cs2 * qMag) / r));
  let omegaEff = 1.0 / tauEff;
  let oneMinusHalfOmega = 1.0 - 0.5 * omegaEff;

  for (var q: u32 = 0u; q < 9u; q = q + 1u) {
    let eu = EX[q] * u + EY[q] * v;
    let feq = feqArr[q];
    let si = oneMinusHalfOmega * W[q] * ((3.0 * (EX[q] - u) + 9.0 * eu * EX[q]) * fxBody);
    fPost[base + q] = fSrc[base + q] - omegaEff * (fSrc[base + q] - feq) + si;
  }
}
