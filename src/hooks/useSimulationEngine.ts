import { useCallback, useEffect, useRef, useState } from 'react';
import { initWebGPUDevice } from '../gpu/device/webgpuContext';
import { WebGPUSolver } from '../gpu/webgpuSolver';
import { computeLatticeScaling, type LatticeScaling } from '../physics/units';
import { validateBeforeStart } from '../physics/preValidation';
import {
  computeFieldRange,
  renderCpuFieldToCanvas,
  type FieldRange,
} from '../renderer/fields/fieldRenderer';
import {
  advanceCpuParticles,
  createCpuParticles,
  renderScientificOverlay,
  type CpuParticle,
} from '../renderer/streamlines/streamlinesOverlay';
import { buildObstacleMask } from '../solver/geometry/obstacleMask';
import { CpuLbmSolver } from '../solver/lbm/cpuSolver';
import type { FieldSnapshot, ISimulationSolver } from '../solver/types';
import {
  GRID_PRESETS,
  type BackendType,
  type ExtractionLine,
  type PhysicsMetrics,
  type PhysicsRegionId,
  type ProbeData,
  type ProfileSample,
  type SimulationConfig,
  type StabilityDiagnostics,
  type TelemetryPoint,
  type VisualizationOptions,
} from '../types/simulation';

export interface EnginePerformance {
  fps: number;
  stepsPerSec: number;
  backend: BackendType;
  backendDetail: string;
}

export function useSimulationEngine(
  initialConfig: SimulationConfig,
  initialViz: VisualizationOptions
) {
  const [config, setConfig] = useState<SimulationConfig>(initialConfig);
  const [viz, setViz] = useState<VisualizationOptions>(initialViz);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [extractionLine, setExtractionLine] = useState<ExtractionLine | null>(null);
  const [highlightedRegion, setHighlightedRegion] = useState<PhysicsRegionId | null>(null);

  const [probe, setProbe] = useState<ProbeData | null>(null);
  const [metrics, setMetrics] = useState<PhysicsMetrics | null>(null);
  const [diagnostics, setDiagnostics] = useState<StabilityDiagnostics | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryPoint[]>([]);
  const [profile, setProfile] = useState<ProfileSample[]>([]);
  const [fieldRange, setFieldRange] = useState<FieldRange>({
    min: 0,
    max: 0.1,
    unit: 'm/s',
    label: 'Velocity Magnitude |u|',
  });
  const [perf, setPerf] = useState<EnginePerformance>({
    fps: 60,
    stepsPerSec: 0,
    backend: 'cpu',
    backendDetail: 'Initializing compute backend…',
  });

  const fieldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const solverRef = useRef<ISimulationSolver | null>(null);
  const gpuContextRef = useRef<GPUCanvasContext | null>(null);
  const gpuFormatRef = useRef<GPUTextureFormat | null>(null);
  const gpuDeviceRef = useRef<GPUDevice | null>(null);

  const configRef = useRef(config);
  configRef.current = config;
  const vizRef = useRef(viz);
  vizRef.current = viz;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const extractionLineRef = useRef(extractionLine);
  extractionLineRef.current = extractionLine;
  const highlightedRegionRef = useRef(highlightedRegion);
  highlightedRegionRef.current = highlightedRegion;

  const scalingRef = useRef<LatticeScaling>(computeLatticeScaling(initialConfig));
  const outlineRef = useRef<Array<{ x: number; y: number }>>([]);
  const cpuParticlesRef = useRef<CpuParticle[]>(createCpuParticles(420));
  const lastSnapshotRef = useRef<FieldSnapshot | null>(null);

  const initializeSolver = useCallback(
    async (cfg: SimulationConfig, preferredBackend?: BackendType) => {
      solverRef.current?.dispose();
      const scaling = computeLatticeScaling(cfg);
      scalingRef.current = scaling;

      const { nx, ny } = GRID_PRESETS[cfg.numerical.gridPreset];
      const { mask, obstacleOutline } = buildObstacleMask(
        nx,
        ny,
        cfg.numerical.domainLengthM,
        cfg.numerical.domainHeightM,
        cfg.geometry
      );
      outlineRef.current = obstacleOutline;

      let solver: ISimulationSolver | null = null;
      let backendDetail = 'CPU TypedArray Fallback';

      if (preferredBackend !== 'cpu') {
        if (!gpuDeviceRef.current) {
          const gpuInit = await initWebGPUDevice((lossMsg) => {
            setPerf((p) => ({
              ...p,
              backend: 'cpu',
              backendDetail: `CPU Fallback (${lossMsg})`,
            }));
          });
          if (gpuInit.supported && gpuInit.device) {
            gpuDeviceRef.current = gpuInit.device;
            backendDetail = `WebGPU · ${gpuInit.adapterInfo}`;
          } else {
            backendDetail = `CPU Fallback (${gpuInit.reason || 'WebGPU unavailable'})`;
          }
        } else {
          backendDetail = 'WebGPU Hardware Accelerated';
        }

        if (gpuDeviceRef.current) {
          try {
            const gpuSolver = new WebGPUSolver(gpuDeviceRef.current);
            gpuSolver.initialize(cfg, scaling, mask);
            solver = gpuSolver;

            if (fieldCanvasRef.current && navigator.gpu) {
              const ctx = fieldCanvasRef.current.getContext('webgpu');
              if (ctx) {
                const format = navigator.gpu.getPreferredCanvasFormat();
                ctx.configure({
                  device: gpuDeviceRef.current,
                  format,
                  alphaMode: 'opaque',
                });
                gpuContextRef.current = ctx;
                gpuFormatRef.current = format;
              }
            }
          } catch {
            gpuDeviceRef.current = null;
            solver = null;
          }
        }
      }

      if (!solver) {
        const cpuSolver = new CpuLbmSolver();
        cpuSolver.initialize(cfg, scaling, mask);
        solver = cpuSolver;
        gpuContextRef.current = null;
      }

      solverRef.current = solver;
      const preCheck = await validateBeforeStart(solver, cfg, scaling);
      lastSnapshotRef.current = await solver.getFieldSnapshot();
      setMetrics(solver.getMetrics());
      setDiagnostics(solver.getDiagnostics());
      if (!preCheck.valid) {
        setIsPlaying(false);
      }
      setTelemetry([]);
      setProfile(solver.sampleCenterlineProfile(64));
      setPerf((p) => ({
        ...p,
        backend: solver.backend,
        backendDetail,
      }));
    },
    []
  );

  // Initial mount
  useEffect(() => {
    void initializeSolver(configRef.current);
    return () => {
      solverRef.current?.dispose();
    };
  }, [initializeSolver]);

  // Main animation & compute loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let stepAccum = 0;
    let lastPerfTime = performance.now();
    let lastTelemetryTime = performance.now();
    let isStepping = false;

    const tick = async (now: number) => {
      rafId = requestAnimationFrame(tick);
      const solver = solverRef.current;
      if (!solver) return;

      const cfg = configRef.current;
      const v = vizRef.current;

      if (isPlayingRef.current && !isStepping) {
        isStepping = true;
        try {
          const baseSteps =
            solver.backend === 'webgpu'
              ? cfg.numerical.stepsPerFrame * 2
              : cfg.numerical.stepsPerFrame;
          const nSteps = baseSteps * cfg.numerical.speedMultiplier;
          await solver.step(nSteps);
          stepAccum += nSteps;

          const snap = await solver.getFieldSnapshot();
          lastSnapshotRef.current = snap;
          if (solver.backend === 'cpu') {
            advanceCpuParticles(cpuParticlesRef.current, snap);
          }

          const diag = solver.getDiagnostics();
          setDiagnostics(diag);
          if (!diag.isStable) {
            setIsPlaying(false);
          }
        } finally {
          isStepping = false;
        }
      }

      // Render field
      const snap = lastSnapshotRef.current;
      const range = computeFieldRange(v.mode, cfg, scalingRef.current, snap);
      setFieldRange(range);

      if (
        solver.backend === 'webgpu' &&
        solver instanceof WebGPUSolver &&
        fieldCanvasRef.current &&
        gpuDeviceRef.current
      ) {
        let ctx = gpuContextRef.current;
        if (!ctx || ctx.canvas !== fieldCanvasRef.current) {
          const newCtx = fieldCanvasRef.current.getContext('webgpu');
          if (newCtx) {
            const format = navigator.gpu.getPreferredCanvasFormat();
            newCtx.configure({
              device: gpuDeviceRef.current,
              format,
              alphaMode: 'opaque',
            });
            gpuContextRef.current = newCtx;
            gpuFormatRef.current = format;
            ctx = newCtx;
          }
        }
        if (ctx && gpuFormatRef.current) {
          solver.renderGpuCanvas(
            ctx,
            gpuFormatRef.current,
            v.mode,
            range.min,
            range.max,
            zoomRef.current,
            panRef.current.x,
            panRef.current.y
          );
        }
      } else if (fieldCanvasRef.current && snap) {
        renderCpuFieldToCanvas(
          fieldCanvasRef.current,
          snap,
          v.mode,
          range,
          scalingRef.current,
          zoomRef.current,
          panRef.current.x,
          panRef.current.y
        );
      }

      // Render scientific overlay (streamlines, particles, vectors, outline)
      if (overlayCanvasRef.current) {
        renderScientificOverlay(overlayCanvasRef.current, snap, {
          showStreamlines: v.showStreamlines,
          showParticles: v.showParticles,
          showVectors: v.showVectors,
          showGrid: v.showGrid,
          zoom: zoomRef.current,
          panX: panRef.current.x,
          panY: panRef.current.y,
          domainLengthM: cfg.numerical.domainLengthM,
          domainHeightM: cfg.numerical.domainHeightM,
          obstacleCenterX: cfg.geometry.centerX,
          obstacleCenterY: cfg.geometry.centerY,
          obstacleSizeM: cfg.geometry.sizeMeters,
          obstacleOutline: outlineRef.current,
          extractionLine: extractionLineRef.current,
          highlightedRegion: highlightedRegionRef.current,
          gpuParticles:
            solver instanceof WebGPUSolver ? solver.cachedParticles : undefined,
          cpuParticles: solver.backend === 'cpu' ? cpuParticlesRef.current : undefined,
        });
      }

      // Update telemetry & metrics at ~4 Hz
      if (now - lastTelemetryTime >= 250) {
        lastTelemetryTime = now;
        const m = solver.getMetrics();
        setMetrics(m);
        const line = extractionLineRef.current;
        if (line && solver.sampleLineProfile) {
          setProfile(solver.sampleLineProfile(line.x0, line.y0, line.x1, line.y1, 72));
        } else {
          setProfile(solver.sampleCenterlineProfile(72));
        }
        if (isPlayingRef.current) {
          setTelemetry((prev) => {
            const next = [
              ...prev,
              {
                timeS: m.simTimeS,
                reynolds: m.reynoldsNumber,
                nusselt: m.nusseltSimulated,
                avgTempK: m.avgTempK,
                maxVelocityMs: m.maxVelocityMs,
                dragCoeff: m.dragCoefficient,
                liftCoeff: m.liftCoefficient,
              },
            ];
            return next.length > 180 ? next.slice(next.length - 180) : next;
          });
        }
      }

      // Update FPS & steps/sec every 1s
      frameCount++;
      if (now - lastPerfTime >= 1000) {
        const dtSec = (now - lastPerfTime) / 1000;
        setPerf((p) => ({
          ...p,
          fps: Math.round(frameCount / dtSec),
          stepsPerSec: Math.round(stepAccum / dtSec),
        }));
        frameCount = 0;
        stepAccum = 0;
        lastPerfTime = now;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const updateConfig = useCallback(
    (updater: (prev: SimulationConfig) => SimulationConfig, needsReinit = false) => {
      setConfig((prev) => {
        const next = updater(prev);
        if (needsReinit || next.numerical.gridPreset !== prev.numerical.gridPreset) {
          void initializeSolver(next, solverRef.current?.backend);
        } else if (solverRef.current) {
          const scaling = computeLatticeScaling(next);
          scalingRef.current = scaling;
          solverRef.current.updateParameters(next, scaling);

          // Update geometry mask if geometry changed
          if (next.geometry !== prev.geometry) {
            const { nx, ny } = GRID_PRESETS[next.numerical.gridPreset];
            const { mask, obstacleOutline } = buildObstacleMask(
              nx,
              ny,
              next.numerical.domainLengthM,
              next.numerical.domainHeightM,
              next.geometry
            );
            outlineRef.current = obstacleOutline;
            solverRef.current.updateMask(mask, next.thermal.obstacleTempK);
          }
        }
        return next;
      });
    },
    [initializeSolver]
  );

  const resetSimulation = useCallback(
    (newConfig?: SimulationConfig) => {
      const target = newConfig ?? configRef.current;
      if (newConfig) setConfig(newConfig);
      void initializeSolver(target, solverRef.current?.backend);
    },
    [initializeSolver]
  );

  const stepOnce = useCallback(async () => {
    setIsPlaying(false);
    const solver = solverRef.current;
    if (!solver) return;
    await solver.step(1);
    const snap = await solver.getFieldSnapshot();
    lastSnapshotRef.current = snap;
    setMetrics(solver.getMetrics());
    setDiagnostics(solver.getDiagnostics());
    setProfile(solver.sampleCenterlineProfile(64));
  }, []);

  const updateProbeAt = useCallback((normX: number, normY: number) => {
    const solver = solverRef.current;
    if (!solver) return;
    setProbe(solver.probeAt(normX, normY));
  }, []);

  const clearProbe = useCallback(() => {
    setProbe(null);
  }, []);

  const switchBackend = useCallback(
    (backend: BackendType) => {
      void initializeSolver(configRef.current, backend);
    },
    [initializeSolver]
  );

  return {
    config,
    viz,
    setViz,
    isPlaying,
    setIsPlaying,
    zoom,
    setZoom,
    pan,
    setPan,
    extractionLine,
    setExtractionLine,
    highlightedRegion,
    setHighlightedRegion,
    probe,
    metrics,
    diagnostics,
    telemetry,
    profile,
    fieldRange,
    perf,
    scaling: scalingRef.current,
    fieldCanvasRef,
    overlayCanvasRef,
    updateConfig,
    resetSimulation,
    stepOnce,
    updateProbeAt,
    clearProbe,
    switchBackend,
  };
}
