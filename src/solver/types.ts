import type { LatticeScaling } from '../physics/units';
import type {
  BackendType,
  PhysicsMetrics,
  ProbeData,
  ProfileSample,
  SimulationConfig,
  StabilityDiagnostics,
  VisualizationMode,
} from '../types/simulation';

export interface FieldSnapshot {
  nx: number;
  ny: number;
  ux: Float32Array;
  uy: Float32Array;
  rho: Float32Array;
  temp: Float32Array;
  vorticity: Float32Array;
  heatFlux: Float32Array;
  mask: Uint8Array;
}

export interface ISimulationSolver {
  readonly backend: BackendType;
  readonly nx: number;
  readonly ny: number;

  initialize(config: SimulationConfig, scaling: LatticeScaling, mask: Uint8Array): void;
  updateParameters(config: SimulationConfig, scaling: LatticeScaling): void;
  updateMask(mask: Uint8Array, obstacleTempK: number): void;

  /** Advances the coupled fluid + thermal simulation by `steps` LBM timesteps */
  step(steps: number): Promise<void>;

  /** Updates tracer particles for visualization */
  stepParticles(dtFrame: number): void;

  /** Renders the selected field directly to a target canvas or returns field data */
  renderToCanvas?(
    canvas: HTMLCanvasElement,
    mode: VisualizationMode,
    options: {
      showStreamlines: boolean;
      showParticles: boolean;
      showVectors: boolean;
      panX: number;
      panY: number;
      zoom: number;
    }
  ): void;

  /** Reads back fields (throttled for CPU/telemetry/probe) */
  getFieldSnapshot(): Promise<FieldSnapshot>;

  /** Samples a single point via bilinear interpolation */
  probeAt(normX: number, normY: number): ProbeData | null;

  /** Computes global engineering metrics and stability diagnostics */
  getMetrics(): PhysicsMetrics;
  getDiagnostics(): StabilityDiagnostics;

  /** Samples a centerline or custom line profile in normalized domain coordinates */
  sampleCenterlineProfile(samples?: number): ProfileSample[];
  sampleLineProfile?(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    samples?: number
  ): ProfileSample[];

  dispose(): void;
}
