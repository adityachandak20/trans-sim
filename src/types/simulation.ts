export type BackendType = 'webgpu' | 'cpu';

export type GridPreset = 'low' | 'medium' | 'high';

export interface GridDimensions {
  nx: number;
  ny: number;
  label: string;
}

export const GRID_PRESETS: Record<GridPreset, GridDimensions> = {
  low: { nx: 256, ny: 128, label: '256 × 128' },
  medium: { nx: 512, ny: 256, label: '512 × 256' },
  high: { nx: 1024, ny: 512, label: '1024 × 512' },
};

export type InletMode = 'pressure' | 'velocity';
export type BoundaryConditionType = 'no-slip' | 'free-slip';

export type ObstacleType = 'rock' | 'cylinder' | 'airfoil' | 'custom';

export interface GeometryConfig {
  type: ObstacleType;
  /** Normalized center X in [0, 1] of domain length */
  centerX: number;
  /** Normalized center Y in [0, 1] of domain height */
  centerY: number;
  /** Characteristic size in meters (diameter for cylinder, chord for airfoil, effective diameter for rock) */
  sizeMeters: number;
  /** Angle of attack in degrees (used for airfoil and rock orientation) */
  angleDeg: number;
  /** NACA 4-digit code (e.g. "2412") for airfoil */
  nacaCode: string;
  /** Custom drawn mask (1 = solid, 0 = fluid) at current grid resolution, or normalized stroke points */
  customStrokes: CustomStroke[];
}

export interface CustomStroke {
  points: Array<{ x: number; y: number }>;
  radiusNorm: number;
  mode: 'draw' | 'erase';
}

export interface FlowConfig {
  inletMode: InletMode;
  /** Pressure drop across channel in Pa (used when inletMode === 'pressure') */
  pressureDropPa: number;
  /** Mean inlet velocity in m/s (used when inletMode === 'velocity') */
  inletVelocityMs: number;
  /** Dynamic viscosity in Pa·s */
  viscosityPas: number;
  /** Fluid density in kg/m³ */
  densityKgm3: number;
  /** Channel wall boundary condition */
  wallCondition: BoundaryConditionType;
}

export interface ThermalConfig {
  /** Obstacle surface temperature in K */
  obstacleTempK: number;
  /** Inlet fluid temperature in K */
  inletTempK: number;
  /** Thermal conductivity k in W/(m·K) */
  conductivityWmK: number;
  /** Specific heat capacity cp in J/(kg·K) */
  specificHeatJkgK: number;
  /** Thermal diffusivity alpha = k / (rho * cp) in m²/s */
  thermalDiffusivityM2s: number;
}

export interface NumericalConfig {
  gridPreset: GridPreset;
  /** Physical domain length in meters */
  domainLengthM: number;
  /** Physical domain height in meters */
  domainHeightM: number;
  /** User-requested timestep multiplier or explicit dt (0 = auto-optimal) */
  timestepS: number;
  /** Playback speed multiplier (1 or 2) */
  speedMultiplier: 1 | 2;
  /** Steps per animation frame base */
  stepsPerFrame: number;
}

export interface SimulationConfig {
  flow: FlowConfig;
  thermal: ThermalConfig;
  geometry: GeometryConfig;
  numerical: NumericalConfig;
}

export type VisualizationMode =
  | 'velocity'
  | 'pressure'
  | 'vorticity'
  | 'temperature'
  | 'combined';

export interface VisualizationOptions {
  mode: VisualizationMode;
  showStreamlines: boolean;
  showParticles: boolean;
  showVectors: boolean;
  showGrid: boolean;
}

export interface ProbeData {
  active: boolean;
  gridX: number;
  gridY: number;
  xMeters: number;
  yMeters: number;
  isSolid: boolean;
  pressurePa: number;
  velocityMagMs: number;
  uMs: number;
  vMs: number;
  vorticityS1: number;
  temperatureK: number;
  heatFluxKWm2: number;
}

export interface PhysicsMetrics {
  simTimeS: number;
  stepCount: number;
  reynoldsNumber: number;
  prandtlNumber: number;
  nusseltSimulated: number;
  nusseltEmpirical: number;
  strouhalNumber: number | null;
  dragCoefficient: number;
  liftCoefficient: number;
  maxVelocityMs: number;
  avgVelocityMs: number;
  pressureDropActualPa: number;
  avgHeatTransferCoeffWm2K: number;
  avgHeatFluxKWm2: number;
  avgTempK: number;
  flowRegime: string;
}

export interface StabilityDiagnostics {
  tau: number;
  maxMach: number;
  thermalCfl: number;
  thermalSubsteps: number;
  minDensity: number;
  maxDensity: number;
  minTempK: number;
  maxTempK: number;
  massConservationErrorPct: number;
  isStable: boolean;
  unstableReason: string | null;
  warnings: string[];
}

export interface TelemetryPoint {
  timeS: number;
  reynolds: number;
  nusselt: number;
  avgTempK: number;
  maxVelocityMs: number;
  dragCoeff: number;
  liftCoeff: number;
}

export interface ProfileSample {
  positionM: number;
  pressurePa: number;
  velocityMs: number;
  temperatureK: number;
  vorticityS1: number;
  heatFluxKWm2: number;
}

export interface ExtractionLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type PhysicsRegionId =
  | 'stagnation'
  | 'boundary-layer'
  | 'vortex-core'
  | 'separation'
  | 'thermal-plume';

export type NavSection =
  | 'simulation'
  | 'experiments'
  | 'learning'
  | 'benchmarks'
  | 'saved';

export type BottomTab = 'results' | 'insight' | 'equations';

export interface ExperimentDefinition {
  id: string;
  title: string;
  category: 'External Flow' | 'Internal Flow' | 'Heat Transfer' | 'Mass Transfer';
  status: 'active' | 'coming-soon';
  summary: string;
  config: SimulationConfig;
  defaultVizMode: VisualizationMode;
  education: {
    objective: string;
    physicalExplanation: string;
    initialConditions: string;
    boundaryConditions: string;
    procedure: string[];
    expectedObservations: string[];
    engineeringInterpretation: string;
  };
}

export interface SavedCase {
  id: string;
  name: string;
  experimentId: string;
  createdAt: string;
  config: SimulationConfig;
  vizMode: VisualizationMode;
  metricsSnapshot?: PhysicsMetrics;
  notes?: string;
}

export interface BenchmarkResult {
  id: string;
  name: string;
  description: string;
  status: 'idle' | 'running' | 'passed' | 'warning' | 'failed';
  errorMetricLabel: string;
  errorValue: string;
  tolerance: string;
  details: string;
  lastRunAt?: string;
}
