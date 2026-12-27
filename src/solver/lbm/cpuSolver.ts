import {
  computeChurchillBernsteinNusselt,
  computePrandtlNumber,
  computeReynoldsNumber,
  describeFlowRegime,
} from '../../physics/dimensionless/numbers';
import type { LatticeScaling } from '../../physics/units';
import type {
  PhysicsMetrics,
  ProbeData,
  ProfileSample,
  SimulationConfig,
  StabilityDiagnostics,
} from '../../types/simulation';
import { CELL_FLUID, CELL_OBSTACLE, CELL_WALL } from '../geometry/obstacleMask';
import type { FieldSnapshot, ISimulationSolver } from '../types';

// D2Q9 lattice constants
const EX = new Int8Array([0, 1, 0, -1, 0, 1, -1, -1, 1]);
const EY = new Int8Array([0, 0, 1, 0, -1, 1, 1, -1, -1]);
const W = new Float32Array([
  4 / 9,
  1 / 9,
  1 / 9,
  1 / 9,
  1 / 9,
  1 / 36,
  1 / 36,
  1 / 36,
  1 / 36,
]);
const OPP = new Uint8Array([0, 3, 4, 1, 2, 7, 8, 5, 6]);

/**
 * Pure TypeScript D2Q9 Lattice Boltzmann + Coupled Thermal Advection-Diffusion Solver.
 * Serves as:
 *  1. The CPU fallback when WebGPU is unavailable.
 *  2. The headless numerical engine for automated validation benchmarks (Vitest).
 */
export class CpuLbmSolver implements ISimulationSolver {
  public readonly backend = 'cpu' as const;
  public nx = 0;
  public ny = 0;

  private fA!: Float32Array;
  private fB!: Float32Array;

  private ux!: Float32Array;
  private uy!: Float32Array;
  private rho!: Float32Array;
  private tempA!: Float32Array;
  private tempB!: Float32Array;
  private vorticity!: Float32Array;
  private heatFlux!: Float32Array;
  private mask!: Uint8Array;

  private config!: SimulationConfig;
  private scaling!: LatticeScaling;

  private stepCount = 0;
  private simTimeS = 0;
  private initialTotalMass = 0;
  private currentTotalMass = 0;

  private lastDragLat = 0;
  private lastLiftLat = 0;
  private avgNusselt = 0;
  private avgHeatFluxWm2 = 0;
  private avgHeatTransferCoeff = 0;

  // Lift history for Strouhal frequency estimation
  private liftHistory: Array<{ t: number; cl: number }> = [];
  private estimatedStrouhal: number | null = null;

  public initialize(
    config: SimulationConfig,
    scaling: LatticeScaling,
    mask: Uint8Array
  ): void {
    this.config = config;
    this.scaling = scaling;
    this.nx = scaling.nx;
    this.ny = scaling.ny;
    const n = this.nx * this.ny;

    this.fA = new Float32Array(n * 9);
    this.fB = new Float32Array(n * 9);
    this.ux = new Float32Array(n);
    this.uy = new Float32Array(n);
    this.rho = new Float32Array(n);
    this.tempA = new Float32Array(n);
    this.tempB = new Float32Array(n);
    this.vorticity = new Float32Array(n);
    this.heatFlux = new Float32Array(n);
    this.mask = new Uint8Array(mask);

    this.stepCount = 0;
    this.simTimeS = 0;
    this.liftHistory = [];
    this.estimatedStrouhal = null;

    const uInit = Math.min(scaling.uInletLat, 0.10);
    const tIn = config.thermal.inletTempK;
    const tObs = config.thermal.obstacleTempK;

    let massSum = 0;
    for (let y = 0; y < this.ny; y++) {
      const yNorm = (y - 0.5) / Math.max(1, this.ny - 2);
      const poiseuilleProfile = 6 * yNorm * (1 - yNorm);
      const ux0 =
        config.flow.wallCondition === 'no-slip' && y > 0 && y < this.ny - 1
          ? uInit * poiseuilleProfile
          : uInit;

      for (let x = 0; x < this.nx; x++) {
        const idx = y * this.nx + x;
        const cell = this.mask[idx];
        const u = cell === CELL_FLUID ? ux0 : 0;
        const v = 0;
        const r = 1.0;

        this.ux[idx] = u;
        this.uy[idx] = v;
        this.rho[idx] = r;
        this.tempA[idx] = cell === CELL_OBSTACLE ? tObs : tIn;
        this.tempB[idx] = this.tempA[idx];

        if (cell === CELL_FLUID) {
          massSum += r;
        }

        const u2 = u * u + v * v;
        const base = idx * 9;
        for (let q = 0; q < 9; q++) {
          const eu = EX[q] * u + EY[q] * v;
          const feq = W[q] * r * (1 + 3 * eu + 4.5 * eu * eu - 1.5 * u2);
          this.fA[base + q] = feq;
          this.fB[base + q] = feq;
        }
      }
    }

    this.initialTotalMass = massSum;
    this.currentTotalMass = massSum;
  }

  public updateParameters(config: SimulationConfig, scaling: LatticeScaling): void {
    this.config = config;
    this.scaling = scaling;
    // Update obstacle temperature immediately
    const tObs = config.thermal.obstacleTempK;
    const n = this.nx * this.ny;
    for (let i = 0; i < n; i++) {
      if (this.mask[i] === CELL_OBSTACLE) {
        this.tempA[i] = tObs;
        this.tempB[i] = tObs;
      }
    }
  }

  public updateMask(mask: Uint8Array, obstacleTempK: number): void {
    this.mask.set(mask);
    const n = this.nx * this.ny;
    for (let i = 0; i < n; i++) {
      if (this.mask[i] === CELL_OBSTACLE) {
        this.ux[i] = 0;
        this.uy[i] = 0;
        this.tempA[i] = obstacleTempK;
        this.tempB[i] = obstacleTempK;
      }
    }
  }

  public async step(steps: number): Promise<void> {
    for (let s = 0; s < steps; s++) {
      this.stepFluidOnce();
      this.stepThermalSubcycled();
      this.stepCount++;
      this.simTimeS += this.scaling.dt;
    }
    this.computeVorticityAndHeatFlux();
  }

  private stepFluidOnce(): void {
    const nx = this.nx;
    const ny = this.ny;
    const fCurr = this.fA;
    const fPost = this.fB;

    const tau = this.scaling.tau;
    const fx = this.scaling.forceXLat;
    const isPressureMode = this.config.flow.inletMode === 'pressure';
    const isNoSlipWall = this.config.flow.wallCondition === 'no-slip';

    // Pass 1: Macroscopic variables + BGK Collision (fA -> fB)
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const idx = y * nx + x;
        const cell = this.mask[idx];
        const base = idx * 9;

        if (cell !== CELL_FLUID) {
          this.ux[idx] = 0;
          this.uy[idx] = 0;
          continue;
        }

        let r = 0;
        let mx = 0;
        let my = 0;
        for (let q = 0; q < 9; q++) {
          const fq = fCurr[base + q];
          r += fq;
          mx += EX[q] * fq;
          my += EY[q] * fq;
        }

        if (r <= 1e-6 || !Number.isFinite(r)) {
          r = 1.0;
        }

        const forceBodyX = isPressureMode ? r * fx : 0;
        const u = (mx + 0.5 * forceBodyX) / r;
        const v = my / r;
        this.rho[idx] = r;
        this.ux[idx] = u;
        this.uy[idx] = v;

        const u2 = u * u + v * v;
        // Compute non-equilibrium stress tensor magnitude for Smagorinsky LES stability
        let qxx = 0;
        let qxy = 0;
        let qyy = 0;
        const feqArr = new Float64Array(9);
        for (let q = 0; q < 9; q++) {
          const eu = EX[q] * u + EY[q] * v;
          const feq = W[q] * r * (1 + 3 * eu + 4.5 * eu * eu - 1.5 * u2);
          feqArr[q] = feq;
          const fneq = fCurr[base + q] - feq;
          qxx += EX[q] * EX[q] * fneq;
          qxy += EX[q] * EY[q] * fneq;
          qyy += EY[q] * EY[q] * fneq;
        }
        const qMag = Math.sqrt(qxx * qxx + 2 * qxy * qxy + qyy * qyy);
        const cs2 = 0.025; // Smagorinsky constant C_s^2
        const tauEff = 0.5 * (tau + Math.sqrt(tau * tau + (18 * 1.41421356 * cs2 * qMag) / r));
        const omegaEff = 1.0 / tauEff;
        const oneMinusHalfOmegaEff = 1.0 - 0.5 * omegaEff;

        for (let q = 0; q < 9; q++) {
          const eu = EX[q] * u + EY[q] * v;
          const feq = feqArr[q];
          const si =
            oneMinusHalfOmegaEff *
            W[q] *
            ((3 * (EX[q] - u) + 9 * eu * EX[q]) * forceBodyX);
          fPost[base + q] = fCurr[base + q] - omegaEff * (fCurr[base + q] - feq) + si;
        }
      }
    }

    // Pass 2: Pull-Streaming + Half-way Bounce-Back (fB -> fA)
    let dragLat = 0;
    let liftLat = 0;

    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const idx = y * nx + x;
        if (this.mask[idx] !== CELL_FLUID) continue;
        const base = idx * 9;

        for (let q = 0; q < 9; q++) {
          let sx = x - EX[q];
          const sy = y - EY[q];

          if (isPressureMode) {
            if (sx < 0) sx = nx - 1;
            else if (sx >= nx) sx = 0;
          }

          if (sx >= 0 && sx < nx && sy >= 0 && sy < ny) {
            const sIdx = sy * nx + sx;
            const sCell = this.mask[sIdx];
            if (sCell === CELL_FLUID) {
              fCurr[base + q] = fPost[sIdx * 9 + q];
            } else if (sCell === CELL_OBSTACLE) {
              const bounced = fPost[base + OPP[q]];
              fCurr[base + q] = bounced;
              // Momentum transferred to obstacle along link direction -EX[q], -EY[q]
              dragLat += 2 * bounced * (-EX[q]);
              liftLat += 2 * bounced * (-EY[q]);
            } else {
              // Channel wall
              if (isNoSlipWall) {
                fCurr[base + q] = fPost[base + OPP[q]];
              } else {
                let reflQ = q;
                if (q === 2) reflQ = 4;
                else if (q === 4) reflQ = 2;
                else if (q === 5) reflQ = 8;
                else if (q === 8) reflQ = 5;
                else if (q === 6) reflQ = 7;
                else if (q === 7) reflQ = 6;
                fCurr[base + q] = fPost[base + reflQ];
              }
            }
          } else {
            fCurr[base + q] = fPost[base + q];
          }
        }
      }
    }

    // Pass 3: Zou-He Inlet (x = 0) & Outlet (x = nx - 1) in velocity mode
    if (!isPressureMode) {
      const uTarget = Math.min(this.scaling.uInletLat, 0.12);
      for (let y = 1; y < ny - 1; y++) {
        if (this.mask[y * nx] !== CELL_FLUID) continue;
        const base = y * nx * 9;
        const yNorm = (y - 0.5) / Math.max(1, ny - 2);
        const prof = isNoSlipWall ? 6 * yNorm * (1 - yNorm) : 1.0;
        const uxIn = uTarget * prof;

        const f0 = fCurr[base + 0];
        const f2 = fCurr[base + 2];
        const f4 = fCurr[base + 4];
        const f3 = fCurr[base + 3];
        const f6 = fCurr[base + 6];
        const f7 = fCurr[base + 7];

        const rhoIn = (f0 + f2 + f4 + 2 * (f3 + f6 + f7)) / Math.max(1 - uxIn, 0.2);
        fCurr[base + 1] = f3 + (2 / 3) * rhoIn * uxIn;
        fCurr[base + 5] = f7 - 0.5 * (f2 - f4) + (1 / 6) * rhoIn * uxIn;
        fCurr[base + 8] = f6 + 0.5 * (f2 - f4) + (1 / 6) * rhoIn * uxIn;
        this.rho[y * nx] = rhoIn;
        this.ux[y * nx] = uxIn;
        this.uy[y * nx] = 0;

        const outIdx = y * nx + (nx - 1);
        const outBase = outIdx * 9;
        const rhoOut = 1.0;
        const o0 = fCurr[outBase + 0];
        const o2 = fCurr[outBase + 2];
        const o4 = fCurr[outBase + 4];
        const o1 = fCurr[outBase + 1];
        const o5 = fCurr[outBase + 5];
        const o8 = fCurr[outBase + 8];
        const uxOut = -1 + (o0 + o2 + o4 + 2 * (o1 + o5 + o8)) / rhoOut;
        fCurr[outBase + 3] = o1 - (2 / 3) * rhoOut * uxOut;
        fCurr[outBase + 7] = o5 + 0.5 * (o2 - o4) - (1 / 6) * rhoOut * uxOut;
        fCurr[outBase + 6] = o8 - 0.5 * (o2 - o4) - (1 / 6) * rhoOut * uxOut;
        this.rho[outIdx] = rhoOut;
        this.ux[outIdx] = uxOut;
        this.uy[outIdx] = 0;
      }
    }

    this.lastDragLat = dragLat;
    this.lastLiftLat = liftLat;

    // Track lift history for Strouhal number estimation
    if (this.stepCount % 5 === 0) {
      const charLenLat = Math.max(1, this.config.geometry.sizeMeters / this.scaling.dx);
      const uRefLat = Math.max(this.scaling.uInletLat, 1e-4);
      const cl = liftLat / (0.5 * 1.0 * uRefLat * uRefLat * charLenLat);
      this.liftHistory.push({ t: this.simTimeS, cl });
      if (this.liftHistory.length > 240) {
        this.liftHistory.shift();
      }
      this.updateStrouhalEstimate();
    }
  }

  private stepThermalSubcycled(): void {
    const nx = this.nx;
    const ny = this.ny;
    const substeps = this.scaling.thermalSubsteps;
    const dtRatio = 1.0 / substeps;
    const alphaSub = this.scaling.alphaLatSub;
    const tIn = this.config.thermal.inletTempK;
    const tObs = this.config.thermal.obstacleTempK;

    for (let sub = 0; sub < substeps; sub++) {
      const tSrc = this.tempA;
      const tDst = this.tempB;

      for (let y = 1; y < ny - 1; y++) {
        for (let x = 1; x < nx - 1; x++) {
          const idx = y * nx + x;
          const cell = this.mask[idx];
          if (cell === CELL_OBSTACLE) {
            tDst[idx] = tObs;
            continue;
          }
          if (cell === CELL_WALL) {
            continue;
          }

          const tc = tSrc[idx];
          const tw = tSrc[idx - 1];
          const te = tSrc[idx + 1];
          const ts = tSrc[idx - nx];
          const tn = tSrc[idx + nx];

          const u = this.ux[idx];
          const v = this.uy[idx];

          // First-order upwind for advection stability
          const dTdx = u >= 0 ? tc - tw : te - tc;
          const dTdy = v >= 0 ? tc - ts : tn - tc;

          // Central difference Laplacian for diffusion
          const lapT = te + tw + tn + ts - 4 * tc;

          let tNew = tc - dtRatio * (u * dTdx + v * dTdy) + alphaSub * lapT;
          if (!Number.isFinite(tNew)) tNew = tIn;
          tDst[idx] = tNew;
        }
      }

      // Inlet Dirichlet (x = 0) & Outlet zero-gradient (x = nx - 1)
      for (let y = 1; y < ny - 1; y++) {
        tDst[y * nx] = tIn;
        tDst[y * nx + (nx - 1)] = tDst[y * nx + (nx - 2)];
      }
      // Adiabatic top & bottom walls (y = 0, y = ny - 1)
      for (let x = 0; x < nx; x++) {
        tDst[x] = tDst[nx + x];
        tDst[(ny - 1) * nx + x] = tDst[(ny - 2) * nx + x];
      }

      // Swap tempA and tempB
      this.tempA = tDst;
      this.tempB = tSrc;
    }
  }

  private computeVorticityAndHeatFlux(): void {
    const nx = this.nx;
    const ny = this.ny;
    const dx = this.scaling.dx;
    const cu = this.scaling.cu;
    const k = this.config.thermal.conductivityWmK;
    const tIn = this.config.thermal.inletTempK;
    const tObs = this.config.thermal.obstacleTempK;

    let massSum = 0;
    let fluxSum = 0;
    let fluxCount = 0;

    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const idx = y * nx + x;
        if (this.mask[idx] !== CELL_FLUID) {
          this.vorticity[idx] = 0;
          this.heatFlux[idx] = 0;
          continue;
        }

        massSum += this.rho[idx];

        const dvdx = (this.uy[idx + 1] - this.uy[idx - 1]) * 0.5 * cu;
        const dudy = (this.ux[idx + nx] - this.ux[idx - nx]) * 0.5 * cu;
        this.vorticity[idx] = (dvdx - dudy) / dx;

        // Check if adjacent to obstacle for local surface heat flux q'' = -k * dT/dn
        let maxFlux = 0;
        const neighbors = [idx - 1, idx + 1, idx - nx, idx + nx];
        for (let n = 0; n < 4; n++) {
          const nIdx = neighbors[n];
          if (this.mask[nIdx] === CELL_OBSTACLE) {
            const qLocal = (k * (this.tempA[nIdx] - this.tempA[idx])) / dx;
            if (Math.abs(qLocal) > Math.abs(maxFlux)) {
              maxFlux = qLocal;
            }
          }
        }
        this.heatFlux[idx] = maxFlux;
        if (maxFlux !== 0) {
          fluxSum += maxFlux;
          fluxCount++;
        }
      }
    }

    this.currentTotalMass = massSum;

    if (fluxCount > 0) {
      this.avgHeatFluxWm2 = fluxSum / fluxCount;
      const dT = tObs - tIn;
      if (Math.abs(dT) > 1e-4) {
        this.avgHeatTransferCoeff = Math.abs(this.avgHeatFluxWm2 / dT);
        this.avgNusselt =
          (this.avgHeatTransferCoeff * this.config.geometry.sizeMeters) /
          Math.max(k, 1e-6);
      } else {
        this.avgHeatTransferCoeff = 0;
        this.avgNusselt = 0;
      }
    }
  }

  private updateStrouhalEstimate(): void {
    if (this.liftHistory.length < 30) {
      this.estimatedStrouhal = null;
      return;
    }
    // Count positive-going zero crossings around mean Cl
    let meanCl = 0;
    for (const p of this.liftHistory) meanCl += p.cl;
    meanCl /= this.liftHistory.length;

    const crossings: number[] = [];
    for (let i = 1; i < this.liftHistory.length; i++) {
      const prev = this.liftHistory[i - 1].cl - meanCl;
      const curr = this.liftHistory[i].cl - meanCl;
      if (prev <= 0 && curr > 0 && Math.abs(curr - prev) > 1e-5) {
        crossings.push(this.liftHistory[i].t);
      }
    }
    if (crossings.length >= 2) {
      const periods = crossings[crossings.length - 1] - crossings[0];
      const freq = (crossings.length - 1) / Math.max(periods, 1e-9);
      const st =
        (freq * this.config.geometry.sizeMeters) /
        Math.max(this.scaling.uRefMs, 1e-6);
      this.estimatedStrouhal = st > 0.02 && st < 1.0 ? st : null;
    }
  }

  public stepParticles(_dtFrame: number): void {
    // Handled in renderer overlay for CPU mode
  }

  public async getFieldSnapshot(): Promise<FieldSnapshot> {
    return {
      nx: this.nx,
      ny: this.ny,
      ux: this.ux,
      uy: this.uy,
      rho: this.rho,
      temp: this.tempA,
      vorticity: this.vorticity,
      heatFlux: this.heatFlux,
      mask: this.mask,
    };
  }

  public probeAt(normX: number, normY: number): ProbeData | null {
    if (normX < 0 || normX > 1 || normY < 0 || normY > 1) return null;
    const gx = Math.min(this.nx - 1.001, Math.max(0, normX * (this.nx - 1)));
    const gy = Math.min(this.ny - 1.001, Math.max(0, normY * (this.ny - 1)));

    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(this.nx - 1, x0 + 1);
    const y1 = Math.min(this.ny - 1, y0 + 1);
    const tx = gx - x0;
    const ty = gy - y0;

    const i00 = y0 * this.nx + x0;
    const i10 = y0 * this.nx + x1;
    const i01 = y1 * this.nx + x0;
    const i11 = y1 * this.nx + x1;

    const bilerp = (arr: Float32Array): number => {
      const a = arr[i00] * (1 - tx) + arr[i10] * tx;
      const b = arr[i01] * (1 - tx) + arr[i11] * tx;
      return a * (1 - ty) + b * ty;
    };

    const cu = this.scaling.cu;
    const cp = this.scaling.cp;
    const uMs = bilerp(this.ux) * cu;
    const vMs = bilerp(this.uy) * cu;
    const rhoLat = bilerp(this.rho);
    const pressurePa = (rhoLat - 1.0) * (1 / 3) * cp;
    const tempK = bilerp(this.tempA);
    const vort = bilerp(this.vorticity);
    const qWm2 = bilerp(this.heatFlux);

    return {
      active: true,
      gridX: Math.round(gx),
      gridY: Math.round(gy),
      xMeters: normX * this.config.numerical.domainLengthM,
      yMeters: normY * this.config.numerical.domainHeightM,
      isSolid: this.mask[i00] !== CELL_FLUID,
      pressurePa,
      velocityMagMs: Math.hypot(uMs, vMs),
      uMs,
      vMs,
      vorticityS1: vort,
      temperatureK: tempK,
      heatFluxKWm2: qWm2 / 1000,
    };
  }

  public getMetrics(): PhysicsMetrics {
    const n = this.nx * this.ny;
    let maxU = 0;
    let sumU = 0;
    let sumT = 0;
    let fluidCount = 0;
    let inletRhoSum = 0;
    let inletCount = 0;
    let outletRhoSum = 0;
    let outletCount = 0;

    for (let y = 1; y < this.ny - 1; y++) {
      const inIdx = y * this.nx + 1;
      if (this.mask[inIdx] === CELL_FLUID) {
        inletRhoSum += this.rho[inIdx];
        inletCount++;
      }
      const outIdx = y * this.nx + (this.nx - 2);
      if (this.mask[outIdx] === CELL_FLUID) {
        outletRhoSum += this.rho[outIdx];
        outletCount++;
      }
    }

    for (let i = 0; i < n; i++) {
      if (this.mask[i] === CELL_FLUID) {
        const mag = Math.hypot(this.ux[i], this.uy[i]);
        if (mag > maxU) maxU = mag;
        sumU += mag;
        sumT += this.tempA[i];
        fluidCount++;
      }
    }

    const cu = this.scaling.cu;
    const maxVelocityMs = maxU * cu;
    const avgVelocityMs = fluidCount > 0 ? (sumU / fluidCount) * cu : 0;
    const avgTempK = fluidCount > 0 ? sumT / fluidCount : this.config.thermal.inletTempK;

    const avgInRho = inletCount > 0 ? inletRhoSum / inletCount : 1;
    const avgOutRho = outletCount > 0 ? outletRhoSum / outletCount : 1;
    const pressureDropActualPa = (avgInRho - avgOutRho) * (1 / 3) * this.scaling.cp;

    const re = computeReynoldsNumber(
      this.config.flow.densityKgm3,
      Math.max(avgVelocityMs, this.scaling.uRefMs),
      this.config.geometry.sizeMeters,
      this.config.flow.viscosityPas
    );
    const pr = computePrandtlNumber(this.config);
    const nuEmp = computeChurchillBernsteinNusselt(re, pr);

    const charLenLat = Math.max(1, this.config.geometry.sizeMeters / this.scaling.dx);
    const uRefLat = Math.max(this.scaling.uInletLat, 1e-4);
    const denom = 0.5 * 1.0 * uRefLat * uRefLat * charLenLat;
    const dragCoefficient = this.lastDragLat / Math.max(denom, 1e-9);
    const liftCoefficient = this.lastLiftLat / Math.max(denom, 1e-9);

    return {
      simTimeS: this.simTimeS,
      stepCount: this.stepCount,
      reynoldsNumber: re,
      prandtlNumber: pr,
      nusseltSimulated: this.avgNusselt,
      nusseltEmpirical: nuEmp,
      strouhalNumber: this.estimatedStrouhal,
      dragCoefficient,
      liftCoefficient,
      maxVelocityMs,
      avgVelocityMs,
      pressureDropActualPa,
      avgHeatTransferCoeffWm2K: this.avgHeatTransferCoeff,
      avgHeatFluxKWm2: this.avgHeatFluxWm2 / 1000,
      avgTempK,
      flowRegime: describeFlowRegime(re),
    };
  }

  public getDiagnostics(): StabilityDiagnostics {
    const n = this.nx * this.ny;
    let maxU = 0;
    let minRho = Infinity;
    let maxRho = -Infinity;
    let minT = Infinity;
    let maxT = -Infinity;
    let hasNan = false;

    for (let i = 0; i < n; i++) {
      if (this.mask[i] !== CELL_FLUID) continue;
      const u = this.ux[i];
      const v = this.uy[i];
      const r = this.rho[i];
      const t = this.tempA[i];
      if (!Number.isFinite(u) || !Number.isFinite(v) || !Number.isFinite(r) || !Number.isFinite(t)) {
        hasNan = true;
        break;
      }
      const mag = Math.hypot(u, v);
      if (mag > maxU) maxU = mag;
      if (r < minRho) minRho = r;
      if (r > maxRho) maxRho = r;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
    }

    const maxMach = maxU * Math.sqrt(3);
    const massErr =
      this.initialTotalMass > 0
        ? ((this.currentTotalMass - this.initialTotalMass) / this.initialTotalMass) * 100
        : 0;

    let isStable = !hasNan && !this.scaling.isCriticallyInvalid;
    let unstableReason: string | null = this.scaling.invalidReason;

    if (hasNan) {
      isStable = false;
      unstableReason = 'Numerical NaN/Infinity detected in field values.';
    } else if (maxMach > 0.5) {
      isStable = false;
      unstableReason = `Lattice Mach number Ma = ${maxMach.toFixed(2)} exceeded stability threshold (0.50).`;
    } else if (minRho < 0.2 || maxRho > 3.0) {
      isStable = false;
      unstableReason = `Lattice density diverged (${minRho.toFixed(2)} – ${maxRho.toFixed(2)}).`;
    }

    return {
      tau: this.scaling.tau,
      maxMach,
      thermalCfl: this.scaling.alphaLatSub,
      thermalSubsteps: this.scaling.thermalSubsteps,
      minDensity: Number.isFinite(minRho) ? minRho : 1,
      maxDensity: Number.isFinite(maxRho) ? maxRho : 1,
      minTempK: Number.isFinite(minT) ? minT : this.config.thermal.inletTempK,
      maxTempK: Number.isFinite(maxT) ? maxT : this.config.thermal.obstacleTempK,
      massConservationErrorPct: massErr,
      isStable,
      unstableReason,
      warnings: this.scaling.warnings,
    };
  }

  public sampleCenterlineProfile(samples = 64): ProfileSample[] {
    return this.sampleLineProfile(0, 0.5, 1, 0.5, samples);
  }

  public sampleLineProfile(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    samples = 64
  ): ProfileSample[] {
    const out: ProfileSample[] = [];
    const lenM = Math.hypot(
      (x1 - x0) * this.config.numerical.domainLengthM,
      (y1 - y0) * this.config.numerical.domainHeightM
    );

    for (let i = 0; i < samples; i++) {
      const t = i / Math.max(1, samples - 1);
      const nxPos = Math.max(0, Math.min(1, x0 + (x1 - x0) * t));
      const nyPos = Math.max(0, Math.min(1, y0 + (y1 - y0) * t));
      const p = this.probeAt(nxPos, nyPos);
      out.push({
        positionM: t * lenM,
        pressurePa: p?.pressurePa ?? 0,
        velocityMs: p?.velocityMagMs ?? 0,
        temperatureK: p?.temperatureK ?? this.config.thermal.inletTempK,
        vorticityS1: p?.vorticityS1 ?? 0,
        heatFluxKWm2: p?.heatFluxKWm2 ?? 0,
      });
    }
    return out;
  }

  public dispose(): void {
    // TypedArrays will be GC'd
  }
}
