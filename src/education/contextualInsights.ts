import type { PhysicsMetrics, SimulationConfig } from '../types/simulation';

export interface ContextualInsight {
  title: string;
  parameterTag: string;
  explanation: string;
  highlightZone: 'inlet' | 'stagnation' | 'wake' | 'boundary-layer';
}

/**
 * Generates live, state-aware educational insights based on the current
 * physical parameters and computed dimensionless numbers.
 */
export function generateContextualInsights(
  config: SimulationConfig,
  metrics: PhysicsMetrics
): ContextualInsight[] {
  const insights: ContextualInsight[] = [];
  const re = metrics.reynoldsNumber;
  const pr = metrics.prandtlNumber;
  const dT = config.thermal.obstacleTempK - config.thermal.inletTempK;

  // 1. Viscosity & Reynolds Regime Insight
  if (re < 5) {
    insights.push({
      title: 'Viscous-Dominated Creeping Regime',
      parameterTag: `Re = ${re.toFixed(1)} · μ = ${config.flow.viscosityPas.toExponential(2)} Pa·s`,
      explanation:
        'At low Reynolds number, viscous diffusion dominates inertia. Streamlines remain attached around the obstacle with minimal wake separation.',
      highlightZone: 'boundary-layer',
    });
  } else if (re < 47) {
    insights.push({
      title: 'Steady Separated Wake',
      parameterTag: `Re = ${re.toFixed(1)} · Steady Laminar`,
      explanation:
        'Inertia is strong enough to separate the boundary layer on the leeward side, forming a steady recirculation zone without periodic shedding.',
      highlightZone: 'wake',
    });
  } else {
    insights.push({
      title: 'Unsteady Wake & Vortex Shedding Regime',
      parameterTag: `Re = ${re.toFixed(1)} · Inertial`,
      explanation:
        'Inertial forces destabilize the wake shear layers, promoting alternating vortex shedding and enhanced convective mixing behind the obstacle.',
      highlightZone: 'wake',
    });
  }

  // 2. Pressure Gradient / Driving Force Insight
  if (config.flow.inletMode === 'pressure') {
    insights.push({
      title: 'Pressure-Driven Momentum Transport',
      parameterTag: `ΔP = ${config.flow.pressureDropPa.toFixed(2)} Pa`,
      explanation:
        'The streamwise pressure gradient balances wall and obstacle drag. Increasing ΔP linearly accelerates laminar flow until inertial form drag dominates.',
      highlightZone: 'inlet',
    });
  } else {
    insights.push({
      title: 'Stagnation Pressure & Acceleration',
      parameterTag: `U_max = ${metrics.maxVelocityMs.toFixed(3)} m/s`,
      explanation:
        'Fluid decelerates to zero at the windward stagnation point (converting kinetic energy to static pressure) and accelerates around the obstacle shoulders.',
      highlightZone: 'stagnation',
    });
  }

  // 3. Thermal Boundary Layer & Prandtl / Nusselt Insight
  insights.push({
    title: 'Convective Heat Transfer & Thermal Plume',
    parameterTag: `Pr = ${pr.toFixed(2)} · Nu = ${metrics.nusseltSimulated.toFixed(2)} · ΔT = ${dT.toFixed(1)} K`,
    explanation:
      pr > 1
        ? `Because Pr > 1, momentum diffuses faster than heat, producing a thin thermal boundary layer concentrated near the obstacle surface (q″ = ${metrics.avgHeatFluxKWm2.toFixed(2)} kW/m²).`
        : `Because Pr ≤ 1, thermal diffusion spreads rapidly relative to momentum, thickening the thermal boundary layer and widening the downstream plume.`,
    highlightZone: 'boundary-layer',
  });

  return insights;
}
