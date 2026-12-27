import type { SimulationConfig } from '../../types/simulation';

/**
 * Computes Reynolds number Re = rho * U * L / mu
 */
export function computeReynoldsNumber(
  densityKgm3: number,
  velocityMs: number,
  charLengthM: number,
  viscosityPas: number
): number {
  return (densityKgm3 * Math.abs(velocityMs) * charLengthM) / Math.max(viscosityPas, 1e-12);
}

/**
 * Computes Prandtl number Pr = nu / alpha = (mu * cp) / k
 */
export function computePrandtlNumber(config: SimulationConfig): number {
  const { flow, thermal } = config;
  const nu = flow.viscosityPas / Math.max(flow.densityKgm3, 1e-12);
  const alpha =
    thermal.thermalDiffusivityM2s > 0
      ? thermal.thermalDiffusivityM2s
      : thermal.conductivityWmK /
        Math.max(flow.densityKgm3 * thermal.specificHeatJkgK, 1e-12);
  return nu / Math.max(alpha, 1e-15);
}

/**
 * Empirical Churchill-Bernstein (1977) correlation for cross-flow over an isothermal cylinder:
 * Nu_D = 0.3 + [0.62 * Re^(1/2) * Pr^(1/3)] / [1 + (0.4/Pr)^(2/3)]^(1/4) * [1 + (Re/282000)^(5/8)]^(4/5)
 * Valid for Re * Pr >= 0.2.
 */
export function computeChurchillBernsteinNusselt(re: number, pr: number): number {
  if (re <= 0 || pr <= 0) return 0;
  const num = 0.62 * Math.pow(re, 0.5) * Math.pow(pr, 1 / 3);
  const den = Math.pow(1 + Math.pow(0.4 / pr, 2 / 3), 0.25);
  const corr = Math.pow(1 + Math.pow(re / 282000, 5 / 8), 0.8);
  return 0.3 + (num / den) * corr;
}

/**
 * Returns a concise Chemical Engineering flow-regime description based on Reynolds number
 * for external flow around a bluff obstacle.
 */
export function describeFlowRegime(re: number): string {
  if (re < 1) return 'Creeping / Stokes Flow (Re < 1)';
  if (re < 5) return 'Laminar Attached Flow (1 ≤ Re < 5)';
  if (re < 47) return 'Steady Laminar Wake with Twin Recirculation (5 ≤ Re < 47)';
  if (re < 190) return 'Laminar Vortex Shedding / von Kármán Street (47 ≤ Re < 190)';
  if (re < 1000) return '3D Wake Transition Regime (190 ≤ Re < 1000)';
  return 'Subcritical Turbulent Wake (Re ≥ 1000)';
}
