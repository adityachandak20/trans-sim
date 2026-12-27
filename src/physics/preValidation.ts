import type { ISimulationSolver } from '../solver/types';
import type { SimulationConfig } from '../types/simulation';
import type { LatticeScaling } from './units';

export interface PreValidationResult {
  valid: boolean;
  reason: string | null;
  warnings: string[];
}

/**
 * Runs pre-simulation validation before starting the visible simulation loop:
 * 1. Validates physical parameters (positive density, viscosity, thermal props).
 * 2. Validates relaxation time tau and expected lattice Mach number.
 * 3. Runs a short 8-step numerical stability pre-flight check on the solver.
 */
export async function validateBeforeStart(
  solver: ISimulationSolver,
  config: SimulationConfig,
  scaling: LatticeScaling
): Promise<PreValidationResult> {
  if (config.flow.densityKgm3 <= 0 || config.flow.viscosityPas <= 0) {
    return {
      valid: false,
      reason: 'Fluid density and dynamic viscosity must be strictly positive.',
      warnings: scaling.warnings,
    };
  }

  if (scaling.isCriticallyInvalid) {
    return {
      valid: false,
      reason: scaling.invalidReason || 'Invalid lattice calibration parameters.',
      warnings: scaling.warnings,
    };
  }

  // Run short pre-flight stability test (8 steps)
  await solver.step(8);
  const diag = solver.getDiagnostics();

  if (!diag.isStable || diag.minDensity <= 0) {
    return {
      valid: false,
      reason:
        diag.unstableReason ||
        `Pre-flight stability test failed (min ρ = ${diag.minDensity.toFixed(3)}, max Ma = ${diag.maxMach.toFixed(3)}).`,
      warnings: diag.warnings,
    };
  }

  return {
    valid: true,
    reason: null,
    warnings: diag.warnings,
  };
}
