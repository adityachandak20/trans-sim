import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../experiments/catalog';
import { computeLatticeScaling } from '../../physics/units';
import { validateBeforeStart } from '../../physics/preValidation';
import { buildObstacleMask } from '../geometry/obstacleMask';
import { CpuLbmSolver } from '../lbm/cpuSolver';
import {
  runCylinderBenchmark,
  runHeatedCylinderBenchmark,
  runPoiseuilleBenchmark,
} from '../../physics/diagnostics/benchmarks';

describe('TRANS-SIM Numerical Validation Benchmarks', () => {
  it('validates Poiseuille channel flow against analytical parabolic profile', async () => {
    const res = await runPoiseuilleBenchmark(96, 48, 350);
    expect(res.status).toBe('passed');
  }, 15000);

  it('validates flow around cylinder drag and mass conservation', async () => {
    const res = await runCylinderBenchmark(128, 64, 220);
    expect(res.status).toBe('passed');
  }, 15000);

  it('validates coupled heated cylinder forced convection and thermal bounds', async () => {
    const res = await runHeatedCylinderBenchmark(128, 64, 220);
    expect(res.status).toBe('passed');
  }, 15000);

  it('validates default startup experiment calibration and multi-step stability', async () => {
    const exp = EXPERIMENTS[0];
    const scaling = computeLatticeScaling(exp.config);
    expect(scaling.estimatedMach).toBeLessThan(0.1);
    expect(scaling.tau).toBeGreaterThan(0.52);
    expect(scaling.warnings).toHaveLength(0);

    const { mask } = buildObstacleMask(
      scaling.nx,
      scaling.ny,
      exp.config.numerical.domainLengthM,
      exp.config.numerical.domainHeightM,
      exp.config.geometry
    );
    const solver = new CpuLbmSolver();
    solver.initialize(exp.config, scaling, mask);

    const pre = await validateBeforeStart(solver, exp.config, scaling);
    expect(pre.valid).toBe(true);

    await solver.step(200);
    const diag = solver.getDiagnostics();
    const metrics = solver.getMetrics();
    expect(diag.isStable).toBe(true);
    expect(diag.maxMach).toBeLessThan(0.25);
    expect(diag.minDensity).toBeGreaterThan(0.9);
    expect(metrics.nusseltSimulated).toBeGreaterThan(0);
  }, 15000);
});
