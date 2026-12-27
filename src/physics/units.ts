import { GRID_PRESETS, type SimulationConfig } from '../types/simulation';

export interface LatticeScaling {
  nx: number;
  ny: number;
  dx: number;
  dt: number;
  /** Velocity conversion: u_phys = u_lat * cu */
  cu: number;
  /** Pressure conversion: p_phys = (rho_lat - 1) * cs2 * cp */
  cp: number;
  /** Kinematic viscosity in lattice units */
  nuLat: number;
  /** LBM BGK relaxation time */
  tau: number;
  /** Thermal diffusivity in lattice units */
  alphaLat: number;
  /** Number of thermal substeps per LBM step */
  thermalSubsteps: number;
  /** Thermal diffusivity per substep */
  alphaLatSub: number;
  /** Body force in lattice units (for pressure-driven channel) */
  forceXLat: number;
  /** Target inlet velocity in lattice units */
  uInletLat: number;
  /** Inlet lattice density for pressure BC */
  rhoInletLat: number;
  /** Estimated characteristic velocity in m/s */
  uRefMs: number;
  /** Estimated inlet lattice Mach number */
  estimatedMach: number;
  /** Validation warnings */
  warnings: string[];
  /** True if parameters are critically unstable */
  isCriticallyInvalid: boolean;
  invalidReason: string | null;
}

const CS2 = 1 / 3;
const CS = Math.sqrt(CS2);

/**
 * Automatic Physical-to-Lattice LBM Calibration.
 *
 * Dimensionally consistent conversions:
 *   nu_phys = mu_phys / rho_phys
 *   U_lu    = U_phys * dt_phys / dx_phys
 *   nu_lu   = nu_phys * dt_phys / dx_phys^2
 *   tau     = 0.5 + 3 * nu_lu
 *   Ma      = U_lu / c_s,  where c_s = 1 / sqrt(3)
 *
 * Selects dt_phys to keep inlet Ma < 0.10 (U_lu <= 0.045) and tau safely > 0.50.
 */
export function computeLatticeScaling(config: SimulationConfig): LatticeScaling {
  const { nx, ny } = GRID_PRESETS[config.numerical.gridPreset];
  const { flow, thermal, numerical } = config;
  const dx = numerical.domainLengthM / nx;
  const nuPhys = flow.viscosityPas / Math.max(flow.densityKgm3, 1e-6);

  // Estimate characteristic physical velocity
  let uRefMs: number;
  if (flow.inletMode === 'velocity') {
    uRefMs = Math.max(Math.abs(flow.inletVelocityMs), 1e-4);
  } else {
    const H = numerical.domainHeightM;
    const L = numerical.domainLengthM;
    const uPois =
      (Math.abs(flow.pressureDropPa) * H * H) /
      (8 * Math.max(flow.viscosityPas, 1e-9) * L);
    uRefMs = Math.max(uPois, 1e-3);
  }

  // Target inlet Mach < 0.10 => U_lu <= 0.045 (c_s = 0.57735 => Ma <= 0.078)
  const targetULat = 0.043;
  const dtMachSafe = (targetULat * dx) / uRefMs;
  const dtMaxSafe = (0.055 * dx) / uRefMs; // Ma <= 0.095

  let dt = numerical.timestepS > 0 ? Math.min(numerical.timestepS, dtMaxSafe) : dtMachSafe;

  let nuLat = (nuPhys * dt) / (dx * dx);
  let tau = 0.5 + 3 * nuLat;

  const warnings: string[] = [];

  // If tau is close to 0.5, raise dt up to the low-Mach ceiling if possible
  if (tau < 0.52) {
    const dtForTau = ((0.525 - 0.5) / 3) * ((dx * dx) / Math.max(nuPhys, 1e-12));
    if (dtForTau <= dtMaxSafe) {
      dt = dtForTau;
      nuLat = (nuPhys * dt) / (dx * dx);
      tau = 0.5 + 3 * nuLat;
    } else {
      // Use max safe low-Mach dt; Smagorinsky LES stabilizes low-tau regions
      dt = dtMaxSafe;
      nuLat = (nuPhys * dt) / (dx * dx);
      tau = 0.5 + 3 * nuLat;
      if (tau < 0.508) {
        warnings.push(
          `High Reynolds number yields τ = ${tau.toFixed(4)} at ${nx}×${ny}; consider Medium/High grid resolution.`
        );
      }
    }
  }

  // Keep tau <= 2.0 for accurate BGK dynamics
  if (tau > 2.0) {
    const dtMaxTau = ((2.0 - 0.5) / 3) * ((dx * dx) / Math.max(nuPhys, 1e-12));
    dt = Math.min(dt, dtMaxTau);
    nuLat = (nuPhys * dt) / (dx * dx);
    tau = 0.5 + 3 * nuLat;
  }

  const cu = dx / dt;
  const cp = flow.densityKgm3 * cu * cu;

  const uInletLat =
    flow.inletMode === 'velocity' ? flow.inletVelocityMs / cu : uRefMs / cu;

  const dP = flow.inletMode === 'pressure' ? flow.pressureDropPa : 0;
  const forceXLat =
    (dP / (flow.densityKgm3 * numerical.domainLengthM)) * ((dt * dt) / dx);
  const rhoInletLat = 1.0 + dP / (cp * CS2);

  // Thermal diffusivity & explicit subcycling
  const alphaPhys =
    thermal.thermalDiffusivityM2s > 0
      ? thermal.thermalDiffusivityM2s
      : thermal.conductivityWmK /
        Math.max(flow.densityKgm3 * thermal.specificHeatJkgK, 1e-6);

  const alphaLat = (alphaPhys * dt) / (dx * dx);
  const maxULat = Math.max(Math.abs(uInletLat), 0.01);
  const subDiff = Math.ceil(alphaLat / 0.16);
  const subAdv = Math.ceil(maxULat / 0.4);
  const thermalSubsteps = Math.max(1, Math.min(24, Math.max(subDiff, subAdv)));
  const alphaLatSub = alphaLat / thermalSubsteps;

  if (alphaLatSub > 0.22) {
    warnings.push(
      `Thermal diffusivity is high (α_lat/sub = ${alphaLatSub.toFixed(3)} > 0.22); consider finer grid or smaller α.`
    );
  }

  const estimatedMach = maxULat / CS;
  if (estimatedMach > 0.15) {
    warnings.push(
      `Inlet Mach number (${estimatedMach.toFixed(3)}) exceeds 0.15; compressibility errors may appear.`
    );
  }

  let isCriticallyInvalid = false;
  let invalidReason: string | null = null;
  if (tau <= 0.501) {
    isCriticallyInvalid = true;
    invalidReason = `LBM relaxation time τ = ${tau.toFixed(4)} ≤ 0.501 causes BGK instability. Increase viscosity or grid resolution.`;
  } else if (estimatedMach > 0.35) {
    isCriticallyInvalid = true;
    invalidReason = `Lattice Mach number Ma = ${estimatedMach.toFixed(2)} > 0.35 violates incompressible LBM assumption.`;
  }

  return {
    nx,
    ny,
    dx,
    dt,
    cu,
    cp,
    nuLat,
    tau,
    alphaLat,
    thermalSubsteps,
    alphaLatSub,
    forceXLat,
    uInletLat,
    rhoInletLat,
    uRefMs,
    estimatedMach,
    warnings,
    isCriticallyInvalid,
    invalidReason,
  };
}
