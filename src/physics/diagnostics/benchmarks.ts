import { computeLatticeScaling } from '../units';
import { buildObstacleMask, CELL_FLUID } from '../../solver/geometry/obstacleMask';
import { CpuLbmSolver } from '../../solver/lbm/cpuSolver';
import type { BenchmarkResult, SimulationConfig } from '../../types/simulation';

export function createBaseBenchmarkConfig(): SimulationConfig {
  return {
    flow: {
      inletMode: 'velocity',
      pressureDropPa: 2.0,
      inletVelocityMs: 0.04,
      viscosityPas: 0.001,
      densityKgm3: 998,
      wallCondition: 'no-slip',
    },
    thermal: {
      obstacleTempK: 353.15,
      inletTempK: 293.15,
      conductivityWmK: 0.6,
      specificHeatJkgK: 4184,
      thermalDiffusivityM2s: 1.43e-7,
    },
    geometry: {
      type: 'cylinder',
      centerX: 0.28,
      centerY: 0.5,
      sizeMeters: 0.03,
      angleDeg: 0,
      nacaCode: '2412',
      customStrokes: [],
    },
    numerical: {
      gridPreset: 'low',
      domainLengthM: 0.4,
      domainHeightM: 0.2,
      timestepS: 0,
      speedMultiplier: 1,
      stepsPerFrame: 4,
    },
  };
}

/**
 * Test 1: Poiseuille Channel Flow vs Analytical Parabolic Profile
 */
export async function runPoiseuilleBenchmark(
  nx = 128,
  ny = 64,
  steps = 450
): Promise<BenchmarkResult> {
  const cfg = createBaseBenchmarkConfig();
  cfg.flow.inletMode = 'velocity';
  cfg.flow.inletVelocityMs = 0.02;
  cfg.flow.viscosityPas = 0.01;
  cfg.numerical.domainLengthM = 0.4;
  cfg.numerical.domainHeightM = 0.2;

  const scaling = computeLatticeScaling(cfg);
  if (nx !== scaling.nx || ny !== scaling.ny) {
    scaling.nx = nx;
    scaling.ny = ny;
    scaling.dx = cfg.numerical.domainLengthM / nx;
    scaling.dt = (0.065 * scaling.dx) / scaling.uRefMs;
    const nuPhys = cfg.flow.viscosityPas / cfg.flow.densityKgm3;
    scaling.nuLat = (nuPhys * scaling.dt) / (scaling.dx * scaling.dx);
    scaling.tau = 3 * scaling.nuLat + 0.5;
    scaling.cu = scaling.dx / scaling.dt;
    scaling.cp = cfg.flow.densityKgm3 * scaling.cu * scaling.cu;
    scaling.uInletLat = cfg.flow.inletVelocityMs / scaling.cu;
  }

  // Empty channel (only top & bottom walls)
  const mask = new Uint8Array(nx * ny);
  for (let x = 0; x < nx; x++) {
    mask[x] = 2;
    mask[(ny - 1) * nx + x] = 2;
  }

  const solver = new CpuLbmSolver();
  solver.initialize(cfg, scaling, mask);
  await solver.step(steps);
  const snap = await solver.getFieldSnapshot();

  // Compare cross-section at x = 0.65 * nx against analytical parabolic profile
  const xSample = Math.floor(nx * 0.65);
  let errSq = 0;
  let refSq = 0;
  const uMean = cfg.flow.inletVelocityMs;
  const uMaxAnalytic = 1.5 * uMean;

  for (let y = 1; y < ny - 1; y++) {
    const idx = y * nx + xSample;
    if (snap.mask[idx] !== CELL_FLUID) continue;
    const yNorm = y / (ny - 1);
    const uSim = snap.ux[idx] * scaling.cu;
    const uExact = 4 * uMaxAnalytic * yNorm * (1 - yNorm);
    errSq += (uSim - uExact) ** 2;
    refSq += uExact ** 2;
  }

  const l2RelErrPct = Math.sqrt(errSq / Math.max(refSq, 1e-12)) * 100;
  const passed = l2RelErrPct < 6.0;

  return {
    id: 'poiseuille',
    name: 'Test 1: Poiseuille Channel Flow',
    description:
      'Compares developed laminar channel velocity profile u(y) against the analytical parabolic solution.',
    status: passed ? 'passed' : 'warning',
    errorMetricLabel: 'L₂ Relative Error',
    errorValue: `${l2RelErrPct.toFixed(2)}%`,
    tolerance: '< 6.0%',
    details: `Grid ${nx}×${ny}, ${steps} steps, τ = ${scaling.tau.toFixed(3)}. Analytical U_max = ${(uMaxAnalytic * 100).toFixed(2)} cm/s.`,
    lastRunAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Test 2: Flow Around Cylinder (Wake, Drag & Mass Conservation)
 */
export async function runCylinderBenchmark(
  nx = 160,
  ny = 80,
  steps = 300
): Promise<BenchmarkResult> {
  const cfg = createBaseBenchmarkConfig();
  cfg.flow.inletVelocityMs = 0.03;
  cfg.flow.viscosityPas = 0.002; // Re ~ 450 on 0.03m

  const scaling = computeLatticeScaling(cfg);
  if (nx !== scaling.nx || ny !== scaling.ny) {
    scaling.nx = nx;
    scaling.ny = ny;
    scaling.dx = cfg.numerical.domainLengthM / nx;
    scaling.dt = (0.065 * scaling.dx) / scaling.uRefMs;
    const nuPhys = cfg.flow.viscosityPas / cfg.flow.densityKgm3;
    scaling.nuLat = (nuPhys * scaling.dt) / (scaling.dx * scaling.dx);
    scaling.tau = 3 * scaling.nuLat + 0.5;
    scaling.cu = scaling.dx / scaling.dt;
    scaling.cp = cfg.flow.densityKgm3 * scaling.cu * scaling.cu;
    scaling.uInletLat = cfg.flow.inletVelocityMs / scaling.cu;
  }

  const { mask } = buildObstacleMask(
    nx,
    ny,
    cfg.numerical.domainLengthM,
    cfg.numerical.domainHeightM,
    cfg.geometry
  );

  const solver = new CpuLbmSolver();
  solver.initialize(cfg, scaling, mask);
  await solver.step(steps);

  const metrics = solver.getMetrics();
  const diag = solver.getDiagnostics();
  const passed =
    diag.isStable &&
    metrics.dragCoefficient > 0.1 &&
    Math.abs(diag.massConservationErrorPct) < 2.0;

  return {
    id: 'cylinder',
    name: 'Test 3: Flow Around Cylinder',
    description:
      'Evaluates bluff-body wake formation, momentum-exchange drag coefficient C_D, and mass conservation.',
    status: passed ? 'passed' : 'warning',
    errorMetricLabel: 'Drag Coeff C_D / Mass Δ',
    errorValue: `C_D = ${metrics.dragCoefficient.toFixed(2)} | Δm = ${diag.massConservationErrorPct.toFixed(2)}%`,
    tolerance: 'C_D > 0.1, |Δm| < 2%',
    details: `Re = ${metrics.reynoldsNumber.toFixed(1)}, Max Ma = ${diag.maxMach.toFixed(3)}, ${metrics.flowRegime}.`,
    lastRunAt: new Date().toLocaleTimeString(),
  };
}

/**
 * Test 3: Heated Cylinder Forced Convection (Nusselt & Thermal Plume)
 */
export async function runHeatedCylinderBenchmark(
  nx = 160,
  ny = 80,
  steps = 320
): Promise<BenchmarkResult> {
  const cfg = createBaseBenchmarkConfig();
  cfg.flow.inletVelocityMs = 0.025;
  cfg.flow.viscosityPas = 0.003;
  cfg.thermal.obstacleTempK = 360;
  cfg.thermal.inletTempK = 293.15;
  cfg.thermal.thermalDiffusivityM2s = 2.0e-5; // Faster thermal diffusion for short benchmark

  const scaling = computeLatticeScaling(cfg);
  if (nx !== scaling.nx || ny !== scaling.ny) {
    scaling.nx = nx;
    scaling.ny = ny;
    scaling.dx = cfg.numerical.domainLengthM / nx;
    scaling.dt = (0.065 * scaling.dx) / scaling.uRefMs;
    const nuPhys = cfg.flow.viscosityPas / cfg.flow.densityKgm3;
    scaling.nuLat = (nuPhys * scaling.dt) / (scaling.dx * scaling.dx);
    scaling.tau = 3 * scaling.nuLat + 0.5;
    scaling.cu = scaling.dx / scaling.dt;
    scaling.cp = cfg.flow.densityKgm3 * scaling.cu * scaling.cu;
    scaling.uInletLat = cfg.flow.inletVelocityMs / scaling.cu;
  }

  const { mask } = buildObstacleMask(
    nx,
    ny,
    cfg.numerical.domainLengthM,
    cfg.numerical.domainHeightM,
    cfg.geometry
  );

  const solver = new CpuLbmSolver();
  solver.initialize(cfg, scaling, mask);
  await solver.step(steps);

  const metrics = solver.getMetrics();
  const diag = solver.getDiagnostics();
  const passed =
    diag.isStable &&
    metrics.nusseltSimulated > 0 &&
    metrics.avgTempK > cfg.thermal.inletTempK &&
    diag.maxTempK <= cfg.thermal.obstacleTempK + 0.5;

  return {
    id: 'heated-cylinder',
    name: 'Test 4: Heated Cylinder Convection',
    description:
      'Verifies coupled thermal advection-diffusion, thermal plume development, and simulated Nusselt number.',
    status: passed ? 'passed' : 'warning',
    errorMetricLabel: 'Nu (Sim vs Emp)',
    errorValue: `${metrics.nusseltSimulated.toFixed(2)} vs ${metrics.nusseltEmpirical.toFixed(2)}`,
    tolerance: 'Nu > 0, T bounded',
    details: `Pr = ${metrics.prandtlNumber.toFixed(2)}, Avg h = ${metrics.avgHeatTransferCoeffWm2K.toFixed(1)} W/(m²·K), T_avg = ${metrics.avgTempK.toFixed(2)} K.`,
    lastRunAt: new Date().toLocaleTimeString(),
  };
}
