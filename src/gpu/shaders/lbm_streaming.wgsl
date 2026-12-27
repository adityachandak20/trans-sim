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
@group(0) @binding(2) var<storage, read> fPost: array<f32>;
@group(0) @binding(3) var<storage, read_write> fNext: array<f32>;

const EX_I = array<i32, 9>(0, 1, 0, -1, 0, 1, -1, -1, 1);
const EY_I = array<i32, 9>(0, 0, 1, 0, -1, 1, 1, -1, -1);
const OPP = array<u32, 9>(0u, 3u, 4u, 1u, 2u, 7u, 8u, 5u, 6u);
const REFL_Y = array<u32, 9>(0u, 1u, 4u, 3u, 2u, 8u, 7u, 6u, 5u);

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
    return;
  }

  // Pull-streaming: for each direction q, pull from neighbor (x - ex, y - ey)
  for (var q: u32 = 0u; q < 9u; q = q + 1u) {
    var sx = i32(x) - EX_I[q];
    let sy = i32(y) - EY_I[q];

    if (params.isPressureMode == 1u) {
      if (sx < 0) {
        sx = i32(params.nx) - 1;
      } else if (sx >= i32(params.nx)) {
        sx = 0;
      }
    }

    if (sx >= 0 && sx < i32(params.nx) && sy >= 0 && sy < i32(params.ny)) {
      let sIdx = u32(sy) * params.nx + u32(sx);
      let sCell = mask[sIdx];
      if (sCell == 0u) {
        fNext[base + q] = fPost[sIdx * 9u + q];
      } else if (sCell == 1u) {
        // Half-way bounce-back from obstacle
        fNext[base + q] = fPost[base + OPP[q]];
      } else {
        // Channel wall
        if (params.isNoSlipWall == 1u) {
          fNext[base + q] = fPost[base + OPP[q]];
        } else {
          fNext[base + q] = fPost[base + REFL_Y[q]];
        }
      }
    } else {
      fNext[base + q] = fPost[base + q];
    }
  }

  // Zou-He inlet (x == 0) & outlet (x == nx - 1) in velocity mode
  if (params.isPressureMode == 0u && y > 0u && y < params.ny - 1u) {
    if (x == 0u) {
      let yNorm = f32(y) / f32(params.ny - 1u);
      let prof = select(1.0, 6.0 * yNorm * (1.0 - yNorm), params.isNoSlipWall == 1u);
      let uxIn = min(params.uInlet, 0.14) * prof;
      let f0 = fNext[base + 0u];
      let f2 = fNext[base + 2u];
      let f4 = fNext[base + 4u];
      let f3 = fNext[base + 3u];
      let f6 = fNext[base + 6u];
      let f7 = fNext[base + 7u];
      let rhoIn = (f0 + f2 + f4 + 2.0 * (f3 + f6 + f7)) / max(1.0 - uxIn, 0.2);
      fNext[base + 1u] = f3 + 0.6666667 * rhoIn * uxIn;
      fNext[base + 5u] = f7 - 0.5 * (f2 - f4) + 0.1666667 * rhoIn * uxIn;
      fNext[base + 8u] = f6 + 0.5 * (f2 - f4) + 0.1666667 * rhoIn * uxIn;
    } else if (x == params.nx - 1u) {
      let rhoOut = 1.0;
      let f0 = fNext[base + 0u];
      let f2 = fNext[base + 2u];
      let f4 = fNext[base + 4u];
      let f1 = fNext[base + 1u];
      let f5 = fNext[base + 5u];
      let f8 = fNext[base + 8u];
      let uxOut = -1.0 + (f0 + f2 + f4 + 2.0 * (f1 + f5 + f8)) / rhoOut;
      fNext[base + 3u] = f1 - 0.6666667 * rhoOut * uxOut;
      fNext[base + 7u] = f5 + 0.5 * (f2 - f4) - 0.1666667 * rhoOut * uxOut;
      fNext[base + 6u] = f8 - 0.5 * (f2 - f4) - 0.1666667 * rhoOut * uxOut;
    }
  }
}
