import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eraser,
  Grid,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Ruler,
  SkipForward,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getColormapCssGradient } from '../../renderer/colormaps/colormaps';
import type { FieldRange } from '../../renderer/fields/fieldRenderer';
import type { EnginePerformance } from '../../hooks/useSimulationEngine';
import {
  GRID_PRESETS,
  type CustomStroke,
  type ExtractionLine,
  type PhysicsMetrics,
  type ProbeData,
  type SimulationConfig,
  type StabilityDiagnostics,
  type VisualizationMode,
  type VisualizationOptions,
} from '../../types/simulation';

interface SimulationCanvasProps {
  experimentTitle: string;
  experimentSummary: string;
  config: SimulationConfig;
  viz: VisualizationOptions;
  setViz: React.Dispatch<React.SetStateAction<VisualizationOptions>>;
  isPlaying: boolean;
  setIsPlaying: (v: boolean) => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: { x: number; y: number };
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  extractionLine: ExtractionLine | null;
  setExtractionLine: (line: ExtractionLine | null) => void;
  probe: ProbeData | null;
  metrics: PhysicsMetrics | null;
  diagnostics: StabilityDiagnostics | null;
  fieldRange: FieldRange;
  perf: EnginePerformance;
  fieldCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onStepOnce: () => void;
  onReset: () => void;
  onSpeedToggle: () => void;
  onProbeMove: (normX: number, normY: number) => void;
  onProbeLeave: () => void;
  onObstacleDrag: (centerX: number, centerY: number) => void;
  onAddCustomStroke: (stroke: CustomStroke) => void;
  onClearCustomStrokes: () => void;
}

const VIZ_MODES: Array<{ id: VisualizationMode; label: string }> = [
  { id: 'velocity', label: 'Velocity' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'vorticity', label: 'Vorticity' },
  { id: 'temperature', label: 'Temperature' },
  { id: 'combined', label: 'Combined' },
];

export function SimulationCanvas({
  experimentTitle,
  experimentSummary,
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
  probe,
  metrics,
  diagnostics,
  fieldRange,
  perf,
  fieldCanvasRef,
  overlayCanvasRef,
  onStepOnce,
  onReset,
  onSpeedToggle,
  onProbeMove,
  onProbeLeave,
  onObstacleDrag,
  onAddCustomStroke,
  onClearCustomStrokes,
}: SimulationCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawMode, setDrawMode] = useState<'draw' | 'erase'>('draw');
  const [lineToolActive, setLineToolActive] = useState(false);
  const [mouseScreen, setMouseScreen] = useState<{ x: number; y: number } | null>(null);

  const dragStateRef = useRef<
    | { type: 'none' }
    | { type: 'obstacle' }
    | { type: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { type: 'draw'; points: Array<{ x: number; y: number }> }
    | { type: 'line'; x0: number; y0: number }
  >({ type: 'none' });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, Math.round(rect.width * dpr));
      const h = Math.max(160, Math.round(rect.height * dpr));
      if (fieldCanvasRef.current) {
        fieldCanvasRef.current.width = w;
        fieldCanvasRef.current.height = h;
      }
      if (overlayCanvasRef.current) {
        overlayCanvasRef.current.width = w;
        overlayCanvasRef.current.height = h;
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fieldCanvasRef, overlayCanvasRef]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  const clientToDomainNorm = (clientX: number, clientY: number) => {
    const el = viewportRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const sx = (clientX - rect.left) / rect.width;
    const sy = (clientY - rect.top) / rect.height;
    const normX = (sx - 0.5) / zoom + 0.5 - pan.x;
    const normY = 1.0 - ((sy - 0.5) / zoom + 0.5 - pan.y);
    return {
      normX,
      normY,
      localX: clientX - rect.left,
      localY: clientY - rect.top,
      rectW: rect.width,
      rectH: rect.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const coords = clientToDomainNorm(e.clientX, e.clientY);
    if (!coords) return;

    if (e.button === 1 || e.shiftKey) {
      dragStateRef.current = {
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (lineToolActive) {
      const x0 = Math.max(0, Math.min(1, coords.normX));
      const y0 = Math.max(0, Math.min(1, coords.normY));
      dragStateRef.current = { type: 'line', x0, y0 };
      setExtractionLine({ x0, y0, x1: x0, y1: y0 });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (config.geometry.type === 'custom') {
      dragStateRef.current = {
        type: 'draw',
        points: [{ x: coords.normX, y: coords.normY }],
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    const dx = (coords.normX - config.geometry.centerX) * config.numerical.domainLengthM;
    const dy = (coords.normY - config.geometry.centerY) * config.numerical.domainHeightM;
    const grabRadius = Math.max(config.geometry.sizeMeters * 0.85, 0.025);
    if (Math.hypot(dx, dy) <= grabRadius) {
      dragStateRef.current = { type: 'obstacle' };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const coords = clientToDomainNorm(e.clientX, e.clientY);
    if (!coords) return;

    setMouseScreen({ x: coords.localX, y: coords.localY });
    onProbeMove(coords.normX, coords.normY);

    const ds = dragStateRef.current;
    if (ds.type === 'obstacle') {
      const clampedX = Math.max(0.1, Math.min(0.85, coords.normX));
      const clampedY = Math.max(0.12, Math.min(0.88, coords.normY));
      onObstacleDrag(clampedX, clampedY);
    } else if (ds.type === 'pan') {
      const dx = (e.clientX - ds.startX) / (coords.rectW * zoom);
      const dy = (e.clientY - ds.startY) / (coords.rectH * zoom);
      setPan({ x: ds.origPanX + dx, y: ds.origPanY + dy });
    } else if (ds.type === 'draw') {
      ds.points.push({ x: coords.normX, y: coords.normY });
    } else if (ds.type === 'line') {
      setExtractionLine({
        x0: ds.x0,
        y0: ds.y0,
        x1: Math.max(0, Math.min(1, coords.normX)),
        y1: Math.max(0, Math.min(1, coords.normY)),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (ds.type === 'draw' && ds.points.length > 0) {
      onAddCustomStroke({
        points: ds.points,
        radiusNorm: 0.035,
        mode: drawMode,
      });
    } else if (ds.type === 'line') {
      setLineToolActive(false);
    }
    dragStateRef.current = { type: 'none' };
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.75, Math.min(4, Number((z * factor).toFixed(2)))));
  };

  const gridDim = GRID_PRESETS[config.numerical.gridPreset];
  const scaleBarMeters = 0.05 / zoom;
  const scaleBarPct = (scaleBarMeters / config.numerical.domainLengthM) * zoom * 100;
  const midVal = (fieldRange.min + fieldRange.max) * 0.5;

  return (
    <div
      ref={containerRef}
      className="flex flex-col bg-white border border-[#E5EAF1] rounded-lg shadow-2xs overflow-hidden"
    >
      {/* Compact Experiment Header */}
      <div className="px-3.5 py-2 border-b border-[#E5EAF1] bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xs font-semibold text-[#172033] truncate">
            {experimentTitle}
          </h1>
          <p className="text-[11px] text-[#64748B] truncate">{experimentSummary}</p>
        </div>
        <div className="text-[11px] font-mono-num text-[#64748B] shrink-0">
          {fieldRange.label}
        </div>
      </div>

      {/* Visualization & Viewport Toolbar */}
      <div className="px-3 py-1.5 border-b border-[#E5EAF1] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 bg-[#F5F7FA] p-0.5 rounded-md border border-[#E5EAF1]">
          {VIZ_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setViz((prev) => ({ ...prev, mode: m.id }))}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                viz.mode === m.id
                  ? 'bg-white text-[#155EEF] shadow-2xs border border-[#E5EAF1]'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              onClick={() =>
                setViz((v) => ({ ...v, showStreamlines: !v.showStreamlines }))
              }
              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                viz.showStreamlines
                  ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/30'
                  : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
              }`}
            >
              Streamlines
            </button>
            <button
              onClick={() => setViz((v) => ({ ...v, showParticles: !v.showParticles }))}
              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                viz.showParticles
                  ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/30'
                  : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
              }`}
            >
              Particles
            </button>
            <button
              onClick={() => setViz((v) => ({ ...v, showVectors: !v.showVectors }))}
              className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                viz.showVectors
                  ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/30'
                  : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
              }`}
            >
              Vectors
            </button>
            <button
              onClick={() => setViz((v) => ({ ...v, showGrid: !v.showGrid }))}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                viz.showGrid
                  ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/30'
                  : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
              }`}
              title="Toggle coordinate grid"
            >
              <Grid className="w-3 h-3" />
              Grid
            </button>
          </div>

          <div className="h-4 w-px bg-[#E5EAF1]" />

          {/* Interactive Line Extraction */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setLineToolActive((a) => !a)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                lineToolActive
                  ? 'bg-[#0891B2] text-white border-[#0891B2]'
                  : extractionLine
                    ? 'bg-[#0891B2]/10 text-[#0891B2] border-[#0891B2]/35'
                    : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
              }`}
              title="Draw a line on the canvas to extract spatial profiles"
            >
              <Ruler className="w-3 h-3" />
              Line Probe
            </button>
            {extractionLine && (
              <button
                onClick={() => setExtractionLine(null)}
                className="px-1.5 py-1 rounded text-[10px] text-[#64748B] hover:text-[#DC2626] border border-[#E5EAF1] cursor-pointer"
                title="Reset to horizontal centerline"
              >
                Clear
              </button>
            )}
          </div>

          {config.geometry.type === 'custom' && (
            <>
              <div className="h-4 w-px bg-[#E5EAF1]" />
              <button
                onClick={() => setDrawMode('draw')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                  drawMode === 'draw'
                    ? 'bg-[#172033] text-white border-[#172033]'
                    : 'text-[#64748B] border-[#E5EAF1]'
                }`}
              >
                <Pencil className="w-3 h-3" />
                Draw
              </button>
              <button
                onClick={() => setDrawMode('erase')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                  drawMode === 'erase'
                    ? 'bg-[#172033] text-white border-[#172033]'
                    : 'text-[#64748B] border-[#E5EAF1]'
                }`}
              >
                <Eraser className="w-3 h-3" />
                Erase
              </button>
              <button
                onClick={onClearCustomStrokes}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-[#E5EAF1] text-[#DC2626] hover:bg-[#DC2626]/5 cursor-pointer"
                title="Clear custom drawing"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}

          <div className="h-4 w-px bg-[#E5EAF1]" />

          {/* Grouped Viewport Controls: Zoom, Reset, Fullscreen */}
          <div className="inline-flex items-center rounded border border-[#E5EAF1] bg-[#F5F7FA] p-0.5">
            <button
              onClick={() => setZoom((z) => Math.min(4, Number((z * 1.2).toFixed(2))))}
              className="p-1 rounded text-[#64748B] hover:text-[#172033] hover:bg-white cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(0.75, Number((z / 1.2).toFixed(2))))}
              className="p-1 rounded text-[#64748B] hover:text-[#172033] hover:bg-white cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono-num text-[#64748B] hover:text-[#172033] hover:bg-white cursor-pointer"
              title="Reset view (1:1)"
            >
              {zoom === 1 && pan.x === 0 && pan.y === 0 ? '1:1' : 'Reset'}
            </button>
            <button
              onClick={toggleFullscreen}
              className="p-1 rounded text-[#64748B] hover:text-[#172033] hover:bg-white cursor-pointer"
              title="Toggle fullscreen"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Prominent Central Simulation Viewport */}
      <div className="relative flex bg-[#F5F7FA] p-2.5 gap-2.5 items-stretch">
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setMouseScreen(null);
            onProbeLeave();
          }}
          onWheel={handleWheel}
          className={`relative flex-1 aspect-[2/1] max-h-[600px] rounded border border-[#E5EAF1] overflow-hidden bg-[#101828] select-none ${
            lineToolActive || config.geometry.type === 'custom'
              ? 'cursor-crosshair'
              : 'cursor-default'
          }`}
        >
          <canvas
            ref={fieldCanvasRef}
            className="absolute inset-0 w-full h-full block"
          />
          <canvas
            ref={overlayCanvasRef}
            className="absolute inset-0 w-full h-full block pointer-events-none"
          />

          {/* Scale Bar & Domain Dimensions */}
          <div className="absolute bottom-2.5 left-3 pointer-events-none flex items-center gap-2 bg-white/92 backdrop-blur-xs px-2 py-1 rounded border border-[#E5EAF1] text-[10px] font-mono-num text-[#172033] shadow-2xs">
            <div
              className="h-1 bg-[#172033]"
              style={{ width: `${Math.max(24, Math.min(120, scaleBarPct * 3.2))}px` }}
            />
            <span>{(scaleBarMeters * 100).toFixed(1)} cm</span>
            <span className="text-[#64748B]">
              · {config.numerical.domainLengthM.toFixed(2)}×
              {config.numerical.domainHeightM.toFixed(2)} m
            </span>
          </div>

          {/* Interaction hint */}
          <div className="absolute top-2.5 left-3 pointer-events-none bg-white/88 backdrop-blur-xs px-2 py-0.5 rounded border border-[#E5EAF1] text-[10px] text-[#64748B]">
            {lineToolActive
              ? 'Click and drag across the domain to extract a spatial profile'
              : config.geometry.type === 'custom'
                ? 'Click & drag to draw/erase geometry · Shift+drag to pan'
                : 'Drag obstacle to reposition · Scroll to zoom · Shift+drag to pan'}
          </div>

          {/* Instability Banner */}
          {diagnostics && !diagnostics.isStable && (
            <div className="absolute inset-x-4 top-10 bg-[#DC2626] text-white px-3 py-2 rounded-md shadow-sm flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Simulation Paused (Instability):</strong>{' '}
                  {diagnostics.unstableReason || 'Numerical threshold exceeded.'}
                </span>
              </div>
              <button
                onClick={onReset}
                className="px-2 py-1 rounded bg-white text-[#DC2626] font-medium text-[11px] shrink-0 cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}

          {/* Unobtrusive Hover Probe */}
          {probe && probe.active && mouseScreen && (
            <div
              className="absolute pointer-events-none z-20 bg-white/95 backdrop-blur-xs border border-[#E5EAF1] rounded-md shadow-sm px-2.5 py-2 text-[11px] text-[#172033] w-52"
              style={{
                left: Math.min(
                  (viewportRef.current?.clientWidth || 600) - 216,
                  Math.max(8, mouseScreen.x + 14)
                ),
                top: Math.min(
                  (viewportRef.current?.clientHeight || 300) - 165,
                  Math.max(8, mouseScreen.y + 14)
                ),
              }}
            >
              <div className="flex items-center justify-between border-b border-[#E5EAF1] pb-1 mb-1">
                <span className="font-semibold text-[10px] uppercase tracking-wider text-[#64748B]">
                  {probe.isSolid ? 'Solid Cell' : 'Field Probe'}
                </span>
                <span className="font-mono-num text-[10px] text-[#64748B]">
                  ({probe.xMeters.toFixed(3)}, {probe.yMeters.toFixed(3)}) m
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono-num text-[10px]">
                <span className="text-[#64748B]">|u|</span>
                <span className="text-right font-medium">
                  {probe.velocityMagMs.toFixed(4)} m/s
                </span>
                <span className="text-[#64748B]">u, v</span>
                <span className="text-right">
                  {probe.uMs.toFixed(3)}, {probe.vMs.toFixed(3)}
                </span>
                <span className="text-[#64748B]">Δp</span>
                <span className="text-right">{probe.pressurePa.toFixed(2)} Pa</span>
                <span className="text-[#64748B]">ω</span>
                <span className="text-right">{probe.vorticityS1.toFixed(1)} s⁻¹</span>
                <span className="text-[#64748B]">T</span>
                <span className="text-right font-medium">
                  {probe.temperatureK.toFixed(2)} K
                </span>
                {Math.abs(probe.heatFluxKWm2) > 1e-4 && (
                  <>
                    <span className="text-[#64748B]">q″</span>
                    <span className="text-right text-[#155EEF] font-medium">
                      {probe.heatFluxKWm2.toFixed(2)} kW/m²
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scientific Colorbar with min/mid/max ticks */}
        <div className="w-16 shrink-0 flex flex-col items-center justify-between py-1.5 bg-white border border-[#E5EAF1] rounded px-1.5">
          <span className="text-[10px] font-mono-num font-medium text-[#172033]">
            {fieldRange.max.toFixed(fieldRange.max >= 100 ? 1 : 2)}
          </span>
          <div className="relative flex-1 w-3.5 my-1.5 rounded-xs overflow-hidden border border-[#E5EAF1]">
            <div
              className="w-full h-full"
              style={{ background: getColormapCssGradient(viz.mode) }}
            />
          </div>
          <span className="text-[9px] font-mono-num text-[#64748B]">
            {midVal.toFixed(midVal >= 100 ? 1 : 2)}
          </span>
          <span className="text-[10px] font-mono-num font-medium text-[#172033] mt-0.5">
            {fieldRange.min.toFixed(fieldRange.min >= 100 ? 1 : 2)}
          </span>
          <span className="text-[10px] text-[#64748B] font-medium mt-0.5 text-center leading-tight">
            {fieldRange.unit}
          </span>
        </div>
      </div>

      {/* Playback & System Diagnostics Bar */}
      <div className="px-3 py-2 border-t border-[#E5EAF1] bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
              isPlaying
                ? 'bg-[#172033] text-white hover:bg-[#172033]/90'
                : 'bg-[#155EEF] text-white hover:bg-[#155EEF]/90'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Play
              </>
            )}
          </button>

          <button
            onClick={onStepOnce}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[#E5EAF1] text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
            title="Advance single timestep"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Step
          </button>

          <button
            onClick={onReset}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[#E5EAF1] text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
            title="Reset simulation"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            onClick={onSpeedToggle}
            className="px-2.5 py-1.5 rounded text-xs font-mono-num font-medium border border-[#E5EAF1] text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
            title="Toggle simulation speed"
          >
            {config.numerical.speedMultiplier}x
          </button>
        </div>

        {/* Compact System Status & Diagnostics */}
        <div className="flex items-center gap-3 text-[11px] font-mono-num text-[#64748B] flex-wrap">
          <span
            className={`inline-flex items-center gap-1 font-sans font-medium ${
              perf.backend === 'webgpu' ? 'text-[#155EEF]' : 'text-[#0891B2]'
            }`}
          >
            {perf.backend === 'webgpu' ? (
              <Zap className="w-3 h-3" />
            ) : (
              <Cpu className="w-3 h-3" />
            )}
            {perf.backend === 'webgpu' ? 'WebGPU' : 'CPU Fallback'}
          </span>
          <span>{gridDim.label}</span>
          <span>{perf.fps} FPS</span>
          <span>{perf.stepsPerSec} steps/s</span>
          <span
            className={`inline-flex items-center gap-1 font-sans font-medium ${
              diagnostics?.isStable !== false ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {diagnostics?.isStable !== false ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            {diagnostics?.isStable !== false ? 'Stable' : 'Unstable'}
          </span>
          <span className="text-[#172033] font-medium">
            t = {(metrics?.simTimeS ?? 0).toFixed(2)} s
          </span>
        </div>
      </div>
    </div>
  );
}
