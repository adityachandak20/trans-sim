import lbmCollisionWgsl from './shaders/lbm_collision.wgsl?raw';
import lbmStreamingWgsl from './shaders/lbm_streaming.wgsl?raw';
import macroscopicWgsl from './shaders/macroscopic.wgsl?raw';
import thermalAdvectionWgsl from './shaders/thermal_advection.wgsl?raw';
import thermalDiffusionWgsl from './shaders/thermal_diffusion.wgsl?raw';
import vorticityWgsl from './shaders/vorticity.wgsl?raw';
import heatFluxWgsl from './shaders/heat_flux.wgsl?raw';
import particleAdvectionWgsl from './shaders/particle_advection.wgsl?raw';
import fieldVizWgsl from './shaders/field_viz.wgsl?raw';

import {
  computeChurchillBernsteinNusselt,
  computePrandtlNumber,
  computeReynoldsNumber,
  describeFlowRegime,
} from '../physics/dimensionless/numbers';
import type { LatticeScaling } from '../physics/units';
import type {
  PhysicsMetrics,
  ProbeData,
  ProfileSample,
  SimulationConfig,
  StabilityDiagnostics,
  VisualizationMode,
} from '../types/simulation';
import { CELL_FLUID, CELL_OBSTACLE } from '../solver/geometry/obstacleMask';
import type { FieldSnapshot, ISimulationSolver } from '../solver/types';

const PARTICLE_COUNT = 640;

const VIZ_MODE_INDEX: Record<VisualizationMode, number> = {
  velocity: 0,
  pressure: 1,
  vorticity: 2,
  temperature: 3,
  combined: 4,
};

/**
 * WebGPU-accelerated D2Q9 LBM + Thermal Advection-Diffusion Solver.
 * Keeps all 9-population, macroscopic, thermal, vorticity, heat-flux, and particle
 * buffers resident on the GPU. Reads back throttled snapshots only for diagnostics/probe.
 */
export class WebGPUSolver implements ISimulationSolver {
  public readonly backend = 'webgpu' as const;
  public nx = 0;
  public ny = 0;

  private device: GPUDevice;
  private config!: SimulationConfig;
  private scaling!: LatticeScaling;

  private stepCount = 0;
  private simTimeS = 0;
  private initialTotalMass = 0;

  // GPU buffers
  private paramsBuffer!: GPUBuffer;
  private maskBuffer!: GPUBuffer;
  private fABuffer!: GPUBuffer;
  private fBBuffer!: GPUBuffer;
  private uxBuffer!: GPUBuffer;
  private uyBuffer!: GPUBuffer;
  private rhoBuffer!: GPUBuffer;
  private tempABuffer!: GPUBuffer;
  private tempBBuffer!: GPUBuffer;
  private vortBuffer!: GPUBuffer;
  private fluxBuffer!: GPUBuffer;
  private particleBuffer!: GPUBuffer;

  // Staging buffers for async readback
  private stagingUx!: GPUBuffer;
  private stagingUy!: GPUBuffer;
  private stagingRho!: GPUBuffer;
  private stagingTemp!: GPUBuffer;
  private stagingVort!: GPUBuffer;
  private stagingFlux!: GPUBuffer;
  private stagingParticles!: GPUBuffer;
  private isMapping = false;

  // Latest CPU-cached snapshot for probe/metrics/overlays
  private cachedUx = new Float32Array(0);
  private cachedUy = new Float32Array(0);
  private cachedRho = new Float32Array(0);
  private cachedTemp = new Float32Array(0);
  private cachedVort = new Float32Array(0);
  private cachedFlux = new Float32Array(0);
  private cachedMask = new Uint8Array(0);
  public cachedParticles = new Float32Array(PARTICLE_COUNT * 4);

  // Compute pipelines
  private collisionPipeline!: GPUComputePipeline;
  private streamingPipeline!: GPUComputePipeline;
  private macroscopicPipeline!: GPUComputePipeline;
  private thermalAdvPipeline!: GPUComputePipeline;
  private thermalDiffPipeline!: GPUComputePipeline;
  private vorticityPipeline!: GPUComputePipeline;
  private heatFluxPipeline!: GPUComputePipeline;
  private particlePipeline!: GPUComputePipeline;

  // Render pipeline (for direct WebGPU canvas rendering if attached)
  private vizPipeline: GPURenderPipeline | null = null;
  private vizFormat: GPUTextureFormat | null = null;

  // Bind groups
  private collisionBG_A!: GPUBindGroup;
  private collisionBG_B!: GPUBindGroup;
  private streamingBG_A!: GPUBindGroup;
  private streamingBG_B!: GPUBindGroup;
  private macroBG!: GPUBindGroup;
  private thermalAdvBG_A!: GPUBindGroup;
  private thermalDiffBG_A!: GPUBindGroup;
  private vortBG!: GPUBindGroup;
  private fluxBG!: GPUBindGroup;
  private particleBG!: GPUBindGroup;
  private vizBG: GPUBindGroup | null = null;

  private useAAsSource = true;
  private disposed = false;

  constructor(device: GPUDevice) {
    this.device = device;
    this.createPipelines();
  }

  private createPipelines(): void {
    const makeCompute = (code: string, label: string) =>
      this.device.createComputePipeline({
        label,
        layout: 'auto',
        compute: {
          module: this.device.createShaderModule({ label, code }),
          entryPoint: 'main',
        },
      });

    this.collisionPipeline = makeCompute(lbmCollisionWgsl, 'lbm_collision');
    this.streamingPipeline = makeCompute(lbmStreamingWgsl, 'lbm_streaming');
    this.macroscopicPipeline = makeCompute(macroscopicWgsl, 'macroscopic');
    this.thermalAdvPipeline = makeCompute(thermalAdvectionWgsl, 'thermal_advection');
    this.thermalDiffPipeline = makeCompute(thermalDiffusionWgsl, 'thermal_diffusion');
    this.vorticityPipeline = makeCompute(vorticityWgsl, 'vorticity');
    this.heatFluxPipeline = makeCompute(heatFluxWgsl, 'heat_flux');
    this.particlePipeline = makeCompute(particleAdvectionWgsl, 'particle_advection');
  }

  public initialize(
    config: SimulationConfig,
    scaling: LatticeScaling,
    mask: Uint8Array
  ): void {
    this.destroyBuffers();
    this.config = config;
    this.scaling = scaling;
    this.nx = scaling.nx;
    this.ny = scaling.ny;
    this.stepCount = 0;
    this.simTimeS = 0;
    this.useAAsSource = true;

    const n = this.nx * this.ny;
    const scalarBytes = n * 4;
    const popBytes = n * 9 * 4;

    const storageUsage =
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;

    this.paramsBuffer = this.device.createBuffer({
      size: 80, // 20 x 4-byte fields
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.maskBuffer = this.device.createBuffer({
      size: scalarBytes,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.fABuffer = this.device.createBuffer({ size: popBytes, usage: storageUsage });
    this.fBBuffer = this.device.createBuffer({ size: popBytes, usage: storageUsage });
    this.uxBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.uyBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.rhoBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.tempABuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.tempBBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.vortBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });
    this.fluxBuffer = this.device.createBuffer({ size: scalarBytes, usage: storageUsage });

    const pBytes = PARTICLE_COUNT * 16;
    this.particleBuffer = this.device.createBuffer({ size: pBytes, usage: storageUsage });

    const readUsage = GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST;
    this.stagingUx = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingUy = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingRho = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingTemp = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingVort = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingFlux = this.device.createBuffer({ size: scalarBytes, usage: readUsage });
    this.stagingParticles = this.device.createBuffer({ size: pBytes, usage: readUsage });

    // Initialize initial fields on CPU and upload once
    const fInit = new Float32Array(n * 9);
    const uxInit = new Float32Array(n);
    const uyInit = new Float32Array(n);
    const rhoInit = new Float32Array(n);
    const tempInit = new Float32Array(n);
    const maskU32 = new Uint32Array(n);

    const ex = [0, 1, 0, -1, 0, 1, -1, -1, 1];
    const w = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];

    const uInit = Math.min(scaling.uInletLat * 0.5, 0.04);
    const tIn = config.thermal.inletTempK;
    const tObs = config.thermal.obstacleTempK;
    let massSum = 0;

    for (let y = 0; y < this.ny; y++) {
      const yNorm = y / Math.max(1, this.ny - 1);
      const prof = 4 * yNorm * (1 - yNorm);
      const ux0 = config.flow.wallCondition === 'no-slip' ? uInit * prof : uInit;
      for (let x = 0; x < this.nx; x++) {
        const idx = y * this.nx + x;
        const cell = mask[idx];
        maskU32[idx] = cell;
        const u = cell === CELL_FLUID ? ux0 : 0;
        const r = 1.0;
        uxInit[idx] = u;
        uyInit[idx] = 0;
        rhoInit[idx] = r;
        tempInit[idx] = cell === CELL_OBSTACLE ? tObs : tIn;
        if (cell === CELL_FLUID) massSum += r;
        const u2 = u * u;
        const base = idx * 9;
        for (let q = 0; q < 9; q++) {
          const eu = ex[q] * u;
          fInit[base + q] = w[q] * r * (1 + 3 * eu + 4.5 * eu * eu - 1.5 * u2);
        }
      }
    }

    this.initialTotalMass = massSum;
    this.cachedUx = uxInit;
    this.cachedUy = uyInit;
    this.cachedRho = rhoInit;
    this.cachedTemp = tempInit;
    this.cachedVort = new Float32Array(n);
    this.cachedFlux = new Float32Array(n);
    this.cachedMask = new Uint8Array(mask);

    const pInit = new Float32Array(PARTICLE_COUNT * 4);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pInit[i * 4 + 0] = Math.random() * 0.95;
      pInit[i * 4 + 1] = 0.05 + Math.random() * 0.9;
      pInit[i * 4 + 2] = Math.random() * 200;
      pInit[i * 4 + 3] = Math.random();
    }
    this.cachedParticles = pInit;

    this.device.queue.writeBuffer(this.maskBuffer, 0, maskU32);
    this.device.queue.writeBuffer(this.fABuffer, 0, fInit);
    this.device.queue.writeBuffer(this.fBBuffer, 0, fInit);
    this.device.queue.writeBuffer(this.uxBuffer, 0, uxInit);
    this.device.queue.writeBuffer(this.uyBuffer, 0, uyInit);
    this.device.queue.writeBuffer(this.rhoBuffer, 0, rhoInit);
    this.device.queue.writeBuffer(this.tempABuffer, 0, tempInit);
    this.device.queue.writeBuffer(this.tempBBuffer, 0, tempInit);
    this.device.queue.writeBuffer(this.particleBuffer, 0, pInit);

    this.writeUniforms('velocity', 0, 1, 1, 0, 0);
    this.rebuildBindGroups();
  }

  private rebuildBindGroups(): void {
    const mk = (pipeline: GPUComputePipeline, entries: GPUBindGroupEntry[]) =>
      this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries,
      });

    this.collisionBG_A = mk(this.collisionPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.fABuffer } },
      { binding: 3, resource: { buffer: this.fBBuffer } },
      { binding: 4, resource: { buffer: this.uxBuffer } },
      { binding: 5, resource: { buffer: this.uyBuffer } },
      { binding: 6, resource: { buffer: this.rhoBuffer } },
    ]);
    this.collisionBG_B = mk(this.collisionPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.fBBuffer } },
      { binding: 3, resource: { buffer: this.fABuffer } },
      { binding: 4, resource: { buffer: this.uxBuffer } },
      { binding: 5, resource: { buffer: this.uyBuffer } },
      { binding: 6, resource: { buffer: this.rhoBuffer } },
    ]);

    this.streamingBG_A = mk(this.streamingPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.fBBuffer } },
      { binding: 3, resource: { buffer: this.fABuffer } },
    ]);
    this.streamingBG_B = mk(this.streamingPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.fABuffer } },
      { binding: 3, resource: { buffer: this.fBBuffer } },
    ]);

    this.macroBG = mk(this.macroscopicPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.fABuffer } },
      { binding: 3, resource: { buffer: this.uxBuffer } },
      { binding: 4, resource: { buffer: this.uyBuffer } },
      { binding: 5, resource: { buffer: this.rhoBuffer } },
    ]);

    this.thermalAdvBG_A = mk(this.thermalAdvPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.uxBuffer } },
      { binding: 3, resource: { buffer: this.uyBuffer } },
      { binding: 4, resource: { buffer: this.tempABuffer } },
      { binding: 5, resource: { buffer: this.tempBBuffer } },
    ]);

    this.thermalDiffBG_A = mk(this.thermalDiffPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.tempBBuffer } },
      { binding: 3, resource: { buffer: this.tempABuffer } },
    ]);

    this.vortBG = mk(this.vorticityPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.uxBuffer } },
      { binding: 3, resource: { buffer: this.uyBuffer } },
      { binding: 4, resource: { buffer: this.vortBuffer } },
    ]);

    this.fluxBG = mk(this.heatFluxPipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.tempABuffer } },
      { binding: 3, resource: { buffer: this.fluxBuffer } },
    ]);

    this.particleBG = mk(this.particlePipeline, [
      { binding: 0, resource: { buffer: this.paramsBuffer } },
      { binding: 1, resource: { buffer: this.maskBuffer } },
      { binding: 2, resource: { buffer: this.uxBuffer } },
      { binding: 3, resource: { buffer: this.uyBuffer } },
      { binding: 4, resource: { buffer: this.particleBuffer } },
    ]);

    this.vizBG = null;
  }

  private writeUniforms(
    vizMode: VisualizationMode,
    fieldMin: number,
    fieldMax: number,
    zoom: number,
    panX: number,
    panY: number
  ): void {
    const buf = new ArrayBuffer(80);
    const u32 = new Uint32Array(buf);
    const f32 = new Float32Array(buf);

    u32[0] = this.nx;
    u32[1] = this.ny;
    f32[2] = 1.0 / this.scaling.tau;
    f32[3] = this.scaling.forceXLat;
    f32[4] = this.scaling.uInletLat;
    u32[5] = this.config.flow.inletMode === 'pressure' ? 1 : 0;
    u32[6] = this.config.flow.wallCondition === 'no-slip' ? 1 : 0;
    f32[7] = 1.0 / this.scaling.thermalSubsteps;
    f32[8] = this.scaling.alphaLatSub;
    f32[9] = this.config.thermal.inletTempK;
    f32[10] = this.config.thermal.obstacleTempK;
    f32[11] = this.scaling.cu;
    f32[12] = this.scaling.dx;
    f32[13] = this.config.thermal.conductivityWmK;
    u32[14] = VIZ_MODE_INDEX[vizMode];
    f32[15] = fieldMin;
    f32[16] = fieldMax;
    f32[17] = zoom;
    f32[18] = panX;
    f32[19] = panY;

    this.device.queue.writeBuffer(this.paramsBuffer, 0, buf);
  }

  public updateParameters(config: SimulationConfig, scaling: LatticeScaling): void {
    this.config = config;
    this.scaling = scaling;
    this.writeUniforms('velocity', 0, 1, 1, 0, 0);
  }

  public updateMask(mask: Uint8Array, _obstacleTempK: number): void {
    this.cachedMask = new Uint8Array(mask);
    const maskU32 = new Uint32Array(mask.length);
    for (let i = 0; i < mask.length; i++) maskU32[i] = mask[i];
    this.device.queue.writeBuffer(this.maskBuffer, 0, maskU32);
  }

  public async step(steps: number): Promise<void> {
    if (this.disposed) return;
    this.writeUniforms('velocity', 0, 1, 1, 0, 0);

    const wgX = Math.ceil(this.nx / 16);
    const wgY = Math.ceil(this.ny / 16);

    const encoder = this.device.createCommandEncoder();
    for (let s = 0; s < steps; s++) {
      // LBM collision: fA -> fB (or fB -> fA)
      const cPass = encoder.beginComputePass();
      cPass.setPipeline(this.collisionPipeline);
      cPass.setBindGroup(0, this.useAAsSource ? this.collisionBG_A : this.collisionBG_B);
      cPass.dispatchWorkgroups(wgX, wgY);
      cPass.end();

      // LBM streaming + BCs: fB -> fA (back into source buffer)
      const sPass = encoder.beginComputePass();
      sPass.setPipeline(this.streamingPipeline);
      sPass.setBindGroup(0, this.useAAsSource ? this.streamingBG_A : this.streamingBG_B);
      sPass.dispatchWorkgroups(wgX, wgY);
      sPass.end();

      // Thermal subcycling
      for (let sub = 0; sub < this.scaling.thermalSubsteps; sub++) {
        const taPass = encoder.beginComputePass();
        taPass.setPipeline(this.thermalAdvPipeline);
        taPass.setBindGroup(0, this.thermalAdvBG_A);
        taPass.dispatchWorkgroups(wgX, wgY);
        taPass.end();

        const tdPass = encoder.beginComputePass();
        tdPass.setPipeline(this.thermalDiffPipeline);
        tdPass.setBindGroup(0, this.thermalDiffBG_A);
        tdPass.dispatchWorkgroups(wgX, wgY);
        tdPass.end();
      }

      this.stepCount++;
      this.simTimeS += this.scaling.dt;
    }

    // Extract macroscopic, vorticity, heat flux, and advect particles
    const mPass = encoder.beginComputePass();
    mPass.setPipeline(this.macroscopicPipeline);
    mPass.setBindGroup(0, this.macroBG);
    mPass.dispatchWorkgroups(wgX, wgY);
    mPass.end();

    const vPass = encoder.beginComputePass();
    vPass.setPipeline(this.vorticityPipeline);
    vPass.setBindGroup(0, this.vortBG);
    vPass.dispatchWorkgroups(wgX, wgY);
    vPass.end();

    const fPass = encoder.beginComputePass();
    fPass.setPipeline(this.heatFluxPipeline);
    fPass.setBindGroup(0, this.fluxBG);
    fPass.dispatchWorkgroups(wgX, wgY);
    fPass.end();

    const pPass = encoder.beginComputePass();
    pPass.setPipeline(this.particlePipeline);
    pPass.setBindGroup(0, this.particleBG);
    pPass.dispatchWorkgroups(Math.ceil(PARTICLE_COUNT / 64));
    pPass.end();

    this.device.queue.submit([encoder.finish()]);

    // Trigger non-blocking readback if not already mapping
    void this.syncReadback();
  }

  private async syncReadback(): Promise<void> {
    if (this.isMapping || this.disposed) return;
    this.isMapping = true;
    try {
      const n = this.nx * this.ny;
      const scalarBytes = n * 4;
      const pBytes = PARTICLE_COUNT * 16;
      const enc = this.device.createCommandEncoder();
      enc.copyBufferToBuffer(this.uxBuffer, 0, this.stagingUx, 0, scalarBytes);
      enc.copyBufferToBuffer(this.uyBuffer, 0, this.stagingUy, 0, scalarBytes);
      enc.copyBufferToBuffer(this.rhoBuffer, 0, this.stagingRho, 0, scalarBytes);
      enc.copyBufferToBuffer(this.tempABuffer, 0, this.stagingTemp, 0, scalarBytes);
      enc.copyBufferToBuffer(this.vortBuffer, 0, this.stagingVort, 0, scalarBytes);
      enc.copyBufferToBuffer(this.fluxBuffer, 0, this.stagingFlux, 0, scalarBytes);
      enc.copyBufferToBuffer(this.particleBuffer, 0, this.stagingParticles, 0, pBytes);
      this.device.queue.submit([enc.finish()]);

      await Promise.all([
        this.stagingUx.mapAsync(GPUMapMode.READ),
        this.stagingUy.mapAsync(GPUMapMode.READ),
        this.stagingRho.mapAsync(GPUMapMode.READ),
        this.stagingTemp.mapAsync(GPUMapMode.READ),
        this.stagingVort.mapAsync(GPUMapMode.READ),
        this.stagingFlux.mapAsync(GPUMapMode.READ),
        this.stagingParticles.mapAsync(GPUMapMode.READ),
      ]);

      if (!this.disposed) {
        this.cachedUx.set(new Float32Array(this.stagingUx.getMappedRange()));
        this.cachedUy.set(new Float32Array(this.stagingUy.getMappedRange()));
        this.cachedRho.set(new Float32Array(this.stagingRho.getMappedRange()));
        this.cachedTemp.set(new Float32Array(this.stagingTemp.getMappedRange()));
        this.cachedVort.set(new Float32Array(this.stagingVort.getMappedRange()));
        this.cachedFlux.set(new Float32Array(this.stagingFlux.getMappedRange()));
        this.cachedParticles.set(new Float32Array(this.stagingParticles.getMappedRange()));
      }

      this.stagingUx.unmap();
      this.stagingUy.unmap();
      this.stagingRho.unmap();
      this.stagingTemp.unmap();
      this.stagingVort.unmap();
      this.stagingFlux.unmap();
      this.stagingParticles.unmap();
    } catch {
      // Ignore transient unmap errors on reset/dispose
    } finally {
      this.isMapping = false;
    }
  }

  public renderGpuCanvas(
    ctx: GPUCanvasContext,
    format: GPUTextureFormat,
    mode: VisualizationMode,
    fieldMin: number,
    fieldMax: number,
    zoom: number,
    panX: number,
    panY: number
  ): void {
    if (this.disposed) return;
    if (!this.vizPipeline || this.vizFormat !== format) {
      this.vizFormat = format;
      const mod = this.device.createShaderModule({
        label: 'field_viz',
        code: fieldVizWgsl,
      });
      this.vizPipeline = this.device.createRenderPipeline({
        label: 'field_viz_pipeline',
        layout: 'auto',
        vertex: { module: mod, entryPoint: 'vs_main' },
        fragment: {
          module: mod,
          entryPoint: 'fs_main',
          targets: [{ format }],
        },
        primitive: { topology: 'triangle-list' },
      });
      this.vizBG = null;
    }

    if (!this.vizBG) {
      this.vizBG = this.device.createBindGroup({
        layout: this.vizPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.paramsBuffer } },
          { binding: 1, resource: { buffer: this.maskBuffer } },
          { binding: 2, resource: { buffer: this.uxBuffer } },
          { binding: 3, resource: { buffer: this.uyBuffer } },
          { binding: 4, resource: { buffer: this.rhoBuffer } },
          { binding: 5, resource: { buffer: this.tempABuffer } },
          { binding: 6, resource: { buffer: this.vortBuffer } },
        ],
      });
    }

    this.writeUniforms(mode, fieldMin, fieldMax, zoom, panX, panY);
    const enc = this.device.createCommandEncoder();
    const view = ctx.getCurrentTexture().createView();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: 0.96, g: 0.97, b: 0.98, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(this.vizPipeline);
    pass.setBindGroup(0, this.vizBG);
    pass.draw(6);
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  public stepParticles(_dtFrame: number): void {
    // Particles are advected on GPU inside step()
  }

  public async getFieldSnapshot(): Promise<FieldSnapshot> {
    return {
      nx: this.nx,
      ny: this.ny,
      ux: this.cachedUx,
      uy: this.cachedUy,
      rho: this.cachedRho,
      temp: this.cachedTemp,
      vorticity: this.cachedVort,
      heatFlux: this.cachedFlux,
      mask: this.cachedMask,
    };
  }

  public probeAt(normX: number, normY: number): ProbeData | null {
    if (normX < 0 || normX > 1 || normY < 0 || normY > 1 || this.nx === 0) return null;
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

    const uMs = bilerp(this.cachedUx) * this.scaling.cu;
    const vMs = bilerp(this.cachedUy) * this.scaling.cu;
    const rhoLat = bilerp(this.cachedRho);
    const pressurePa = (rhoLat - 1.0) * (1 / 3) * this.scaling.cp;

    return {
      active: true,
      gridX: Math.round(gx),
      gridY: Math.round(gy),
      xMeters: normX * this.config.numerical.domainLengthM,
      yMeters: normY * this.config.numerical.domainHeightM,
      isSolid: this.cachedMask[i00] !== CELL_FLUID,
      pressurePa,
      velocityMagMs: Math.hypot(uMs, vMs),
      uMs,
      vMs,
      vorticityS1: bilerp(this.cachedVort),
      temperatureK: bilerp(this.cachedTemp),
      heatFluxKWm2: bilerp(this.cachedFlux) / 1000,
    };
  }

  public getMetrics(): PhysicsMetrics {
    const n = this.nx * this.ny;
    let maxU = 0;
    let sumU = 0;
    let sumT = 0;
    let fluidCount = 0;
    let fluxSum = 0;
    let fluxCount = 0;
    let inRho = 0;
    let inCnt = 0;
    let outRho = 0;
    let outCnt = 0;

    for (let y = 1; y < this.ny - 1; y++) {
      const iIn = y * this.nx + 1;
      if (this.cachedMask[iIn] === CELL_FLUID) {
        inRho += this.cachedRho[iIn];
        inCnt++;
      }
      const iOut = y * this.nx + (this.nx - 2);
      if (this.cachedMask[iOut] === CELL_FLUID) {
        outRho += this.cachedRho[iOut];
        outCnt++;
      }
    }

    for (let i = 0; i < n; i++) {
      if (this.cachedMask[i] !== CELL_FLUID) continue;
      const mag = Math.hypot(this.cachedUx[i], this.cachedUy[i]);
      if (mag > maxU) maxU = mag;
      sumU += mag;
      sumT += this.cachedTemp[i];
      fluidCount++;
      if (this.cachedFlux[i] !== 0) {
        fluxSum += this.cachedFlux[i];
        fluxCount++;
      }
    }

    const cu = this.scaling.cu;
    const maxVelocityMs = maxU * cu;
    const avgVelocityMs = fluidCount > 0 ? (sumU / fluidCount) * cu : 0;
    const avgTempK = fluidCount > 0 ? sumT / fluidCount : this.config.thermal.inletTempK;
    const avgFlux = fluxCount > 0 ? fluxSum / fluxCount : 0;
    const dT = this.config.thermal.obstacleTempK - this.config.thermal.inletTempK;
    const avgH = Math.abs(dT) > 1e-4 ? Math.abs(avgFlux / dT) : 0;
    const nuSim =
      (avgH * this.config.geometry.sizeMeters) /
      Math.max(this.config.thermal.conductivityWmK, 1e-6);

    const re = computeReynoldsNumber(
      this.config.flow.densityKgm3,
      Math.max(avgVelocityMs, this.scaling.uRefMs),
      this.config.geometry.sizeMeters,
      this.config.flow.viscosityPas
    );
    const pr = computePrandtlNumber(this.config);
    const nuEmp = computeChurchillBernsteinNusselt(re, pr);

    const pDropActual =
      ((inCnt > 0 ? inRho / inCnt : 1) - (outCnt > 0 ? outRho / outCnt : 1)) *
      (1 / 3) *
      this.scaling.cp;

    // Estimate drag & lift from pressure + viscous surface integration around obstacle cells
    let dragForce = 0;
    let liftForce = 0;
    const pRef = 1.0;
    for (let y = 1; y < this.ny - 1; y++) {
      for (let x = 1; x < this.nx - 1; x++) {
        const idx = y * this.nx + x;
        if (this.cachedMask[idx] !== CELL_OBSTACLE) continue;
        // Check 4 neighbors: if fluid, add pressure force (-p * n)
        if (this.cachedMask[idx - 1] === CELL_FLUID) {
          dragForce += (this.cachedRho[idx - 1] - pRef) * (1 / 3);
        }
        if (this.cachedMask[idx + 1] === CELL_FLUID) {
          dragForce -= (this.cachedRho[idx + 1] - pRef) * (1 / 3);
        }
        if (this.cachedMask[idx - this.nx] === CELL_FLUID) {
          liftForce += (this.cachedRho[idx - this.nx] - pRef) * (1 / 3);
        }
        if (this.cachedMask[idx + this.nx] === CELL_FLUID) {
          liftForce -= (this.cachedRho[idx + this.nx] - pRef) * (1 / 3);
        }
      }
    }

    const charLenLat = Math.max(1, this.config.geometry.sizeMeters / this.scaling.dx);
    const uRefLat = Math.max(this.scaling.uInletLat, 1e-4);
    const denom = 0.5 * 1.0 * uRefLat * uRefLat * charLenLat;
    const dragCoefficient = dragForce / Math.max(denom, 1e-9);
    const liftCoefficient = liftForce / Math.max(denom, 1e-9);

    return {
      simTimeS: this.simTimeS,
      stepCount: this.stepCount,
      reynoldsNumber: re,
      prandtlNumber: pr,
      nusseltSimulated: nuSim,
      nusseltEmpirical: nuEmp,
      strouhalNumber: null,
      dragCoefficient,
      liftCoefficient,
      maxVelocityMs,
      avgVelocityMs,
      pressureDropActualPa: pDropActual,
      avgHeatTransferCoeffWm2K: avgH,
      avgHeatFluxKWm2: avgFlux / 1000,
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
    let massSum = 0;
    let hasNan = false;

    for (let i = 0; i < n; i++) {
      if (this.cachedMask[i] !== CELL_FLUID) continue;
      const r = this.cachedRho[i];
      const t = this.cachedTemp[i];
      const u = this.cachedUx[i];
      const v = this.cachedUy[i];
      if (!Number.isFinite(r) || !Number.isFinite(t) || !Number.isFinite(u) || !Number.isFinite(v)) {
        hasNan = true;
        break;
      }
      massSum += r;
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
        ? ((massSum - this.initialTotalMass) / this.initialTotalMass) * 100
        : 0;

    let isStable = !hasNan && !this.scaling.isCriticallyInvalid;
    let unstableReason = this.scaling.invalidReason;

    if (hasNan) {
      isStable = false;
      unstableReason = 'Numerical NaN/Infinity detected on GPU.';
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
    if (this.nx === 0 || this.ny === 0) return out;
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

  private destroyBuffers(): void {
    const bufs = [
      this.paramsBuffer,
      this.maskBuffer,
      this.fABuffer,
      this.fBBuffer,
      this.uxBuffer,
      this.uyBuffer,
      this.rhoBuffer,
      this.tempABuffer,
      this.tempBBuffer,
      this.vortBuffer,
      this.fluxBuffer,
      this.particleBuffer,
      this.stagingUx,
      this.stagingUy,
      this.stagingRho,
      this.stagingTemp,
      this.stagingVort,
      this.stagingFlux,
      this.stagingParticles,
    ];
    for (const b of bufs) {
      b?.destroy();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.destroyBuffers();
  }
}
