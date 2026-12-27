import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Sliders,
} from 'lucide-react';
import {
  GRID_PRESETS,
  type GridPreset,
  type ObstacleType,
  type SimulationConfig,
  type StabilityDiagnostics,
} from '../../types/simulation';

interface ConfigPanelProps {
  config: SimulationConfig;
  diagnostics: StabilityDiagnostics | null;
  onChange: (
    updater: (prev: SimulationConfig) => SimulationConfig,
    needsReinit?: boolean
  ) => void;
}

type SectionKey = 'flow' | 'thermal' | 'geometry' | 'numerical';

export function ConfigPanel({ config, diagnostics, onChange }: ConfigPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    flow: true,
    thermal: false,
    geometry: false,
    numerical: false, // Advanced numerical solver settings collapsed by default
  });

  if (collapsed) {
    return (
      <aside className="w-10 shrink-0 border-l border-[#E5EAF1] bg-white flex flex-col items-center py-3">
        <button
          onClick={() => setCollapsed(false)}
          className="p-1.5 rounded text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
          title="Expand configuration panel"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const toggle = (key: SectionKey) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <aside className="w-72 xl:w-80 shrink-0 border-l border-[#E5EAF1] bg-white flex flex-col overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-[#E5EAF1] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-[#155EEF]" />
          <span className="text-xs font-semibold text-[#172033] uppercase tracking-wider">
            Configuration
          </span>
        </div>
        <button
          onClick={() => setCollapsed(true)}
          className="p-1 rounded text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
          title="Collapse panel"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[#E5EAF1]">
        {/* 1. Flow Properties */}
        <div>
          <SectionHeader
            title="1. Flow Properties"
            open={openSections.flow}
            onClick={() => toggle('flow')}
          />
          {openSections.flow && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                  Driving Boundary Condition
                </label>
                <div className="grid grid-cols-2 gap-1 bg-[#F5F7FA] p-0.5 rounded border border-[#E5EAF1]">
                  {(['velocity', 'pressure'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          flow: { ...prev.flow, inletMode: m },
                        }))
                      }
                      className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                        config.flow.inletMode === m
                          ? 'bg-white text-[#155EEF] shadow-2xs border border-[#E5EAF1]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {m === 'velocity' ? 'Velocity Inlet' : 'Pressure Drop'}
                    </button>
                  ))}
                </div>
              </div>

              {config.flow.inletMode === 'velocity' ? (
                <NumberControl
                  label="Inlet Velocity"
                  unit="m/s"
                  value={config.flow.inletVelocityMs}
                  min={0.005}
                  max={0.12}
                  step={0.005}
                  decimals={3}
                  onChange={(val) =>
                    onChange((prev) => ({
                      ...prev,
                      flow: { ...prev.flow, inletVelocityMs: val },
                    }))
                  }
                />
              ) : (
                <NumberControl
                  label="Pressure Drop ΔP"
                  unit="Pa"
                  value={config.flow.pressureDropPa}
                  min={0.1}
                  max={10.0}
                  step={0.1}
                  decimals={2}
                  onChange={(val) =>
                    onChange((prev) => ({
                      ...prev,
                      flow: { ...prev.flow, pressureDropPa: val },
                    }))
                  }
                />
              )}

              <NumberControl
                label="Dynamic Viscosity μ"
                unit="Pa·s"
                value={config.flow.viscosityPas}
                min={0.0005}
                max={0.025}
                step={0.0005}
                decimals={4}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    flow: { ...prev.flow, viscosityPas: val },
                  }))
                }
              />

              <NumberControl
                label="Fluid Density ρ"
                unit="kg/m³"
                value={config.flow.densityKgm3}
                min={1}
                max={2000}
                step={10}
                decimals={0}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    flow: { ...prev.flow, densityKgm3: val },
                  }))
                }
              />
            </div>
          )}
        </div>

        {/* 2. Thermal Properties */}
        <div>
          <SectionHeader
            title="2. Thermal Properties"
            open={openSections.thermal}
            onClick={() => toggle('thermal')}
          />
          {openSections.thermal && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-3">
              <NumberControl
                label="Obstacle Temp"
                unit="K"
                value={config.thermal.obstacleTempK}
                min={273}
                max={500}
                step={1}
                decimals={1}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    thermal: { ...prev.thermal, obstacleTempK: val },
                  }))
                }
              />
              <NumberControl
                label="Inlet Temp"
                unit="K"
                value={config.thermal.inletTempK}
                min={273}
                max={400}
                step={1}
                decimals={1}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    thermal: { ...prev.thermal, inletTempK: val },
                  }))
                }
              />
              <NumberControl
                label="Conductivity k"
                unit="W/(m·K)"
                value={config.thermal.conductivityWmK}
                min={0.02}
                max={5.0}
                step={0.05}
                decimals={2}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    thermal: { ...prev.thermal, conductivityWmK: val },
                  }))
                }
              />
              <NumberControl
                label="Specific Heat cₚ"
                unit="J/(kg·K)"
                value={config.thermal.specificHeatJkgK}
                min={500}
                max={5000}
                step={50}
                decimals={0}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    thermal: { ...prev.thermal, specificHeatJkgK: val },
                  }))
                }
              />
              <NumberControl
                label="Diffusivity α"
                unit="×10⁻⁵ m²/s"
                value={config.thermal.thermalDiffusivityM2s * 1e5}
                min={0.1}
                max={8.0}
                step={0.1}
                decimals={2}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    thermal: { ...prev.thermal, thermalDiffusivityM2s: val * 1e-5 },
                  }))
                }
              />
            </div>
          )}
        </div>

        {/* 3. Geometry & Boundaries */}
        <div>
          <SectionHeader
            title="3. Geometry & Boundaries"
            open={openSections.geometry}
            onClick={() => toggle('geometry')}
          />
          {openSections.geometry && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                  Obstacle Geometry
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['rock', 'cylinder', 'airfoil', 'custom'] as ObstacleType[]).map(
                    (type) => (
                      <button
                        key={type}
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            geometry: { ...prev.geometry, type },
                          }))
                        }
                        className={`py-1.5 px-2 rounded text-[11px] font-medium capitalize border cursor-pointer ${
                          config.geometry.type === type
                            ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/35'
                            : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
                        }`}
                      >
                        {type}
                      </button>
                    )
                  )}
                </div>
              </div>

              {config.geometry.type !== 'custom' && (
                <NumberControl
                  label={
                    config.geometry.type === 'airfoil'
                      ? 'Chord Length'
                      : 'Characteristic Size'
                  }
                  unit="m"
                  value={config.geometry.sizeMeters}
                  min={0.015}
                  max={0.1}
                  step={0.002}
                  decimals={3}
                  onChange={(val) =>
                    onChange((prev) => ({
                      ...prev,
                      geometry: { ...prev.geometry, sizeMeters: val },
                    }))
                  }
                />
              )}

              {(config.geometry.type === 'airfoil' || config.geometry.type === 'rock') && (
                <NumberControl
                  label={
                    config.geometry.type === 'airfoil'
                      ? 'Angle of Attack'
                      : 'Orientation'
                  }
                  unit="°"
                  value={config.geometry.angleDeg}
                  min={-30}
                  max={30}
                  step={1}
                  decimals={0}
                  onChange={(val) =>
                    onChange((prev) => ({
                      ...prev,
                      geometry: { ...prev.geometry, angleDeg: val },
                    }))
                  }
                />
              )}

              {config.geometry.type === 'airfoil' && (
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    NACA 4-Digit Profile
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={config.geometry.nacaCode}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        geometry: { ...prev.geometry, nacaCode: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1 text-xs font-mono-num border border-[#E5EAF1] rounded focus:outline-none focus:border-[#155EEF]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                  Channel Wall Condition
                </label>
                <div className="grid grid-cols-2 gap-1 bg-[#F5F7FA] p-0.5 rounded border border-[#E5EAF1]">
                  {(['no-slip', 'free-slip'] as const).map((w) => (
                    <button
                      key={w}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          flow: { ...prev.flow, wallCondition: w },
                        }))
                      }
                      className={`py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                        config.flow.wallCondition === w
                          ? 'bg-white text-[#155EEF] shadow-2xs border border-[#E5EAF1]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 4. Numerical Solver (collapsed by default) */}
        <div>
          <SectionHeader
            title="4. Numerical Solver"
            open={openSections.numerical}
            onClick={() => toggle('numerical')}
          />
          {openSections.numerical && (
            <div className="px-3.5 pb-3.5 pt-1 space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                  Grid Resolution
                </label>
                <div className="space-y-1">
                  {(['low', 'medium', 'high'] as GridPreset[]).map((preset) => (
                    <button
                      key={preset}
                      onClick={() =>
                        onChange(
                          (prev) => ({
                            ...prev,
                            numerical: { ...prev.numerical, gridPreset: preset },
                          }),
                          true
                        )
                      }
                      className={`w-full px-2.5 py-1.5 rounded text-[11px] font-medium flex items-center justify-between border cursor-pointer ${
                        config.numerical.gridPreset === preset
                          ? 'bg-[#155EEF]/8 text-[#155EEF] border-[#155EEF]/35'
                          : 'text-[#64748B] border-[#E5EAF1] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      <span className="capitalize">{preset}</span>
                      <span className="font-mono-num">
                        {GRID_PRESETS[preset].label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <NumberControl
                label="Steps per Frame"
                unit="steps"
                value={config.numerical.stepsPerFrame}
                min={1}
                max={16}
                step={1}
                decimals={0}
                onChange={(val) =>
                  onChange((prev) => ({
                    ...prev,
                    numerical: { ...prev.numerical, stepsPerFrame: val },
                  }))
                }
              />

              {diagnostics && (
                <div className="p-2 rounded bg-[#F5F7FA] border border-[#E5EAF1] text-[10px] font-mono-num space-y-1 text-[#64748B]">
                  <div className="flex justify-between">
                    <span>Relaxation τ:</span>
                    <span className="text-[#172033]">{diagnostics.tau.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Max Mach:</span>
                    <span className="text-[#172033]">{diagnostics.maxMach.toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Thermal Substeps:</span>
                    <span className="text-[#172033]">{diagnostics.thermalSubsteps}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mass Error:</span>
                    <span className="text-[#172033]">
                      {diagnostics.massConservationErrorPct.toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Warnings Footer */}
      {diagnostics && diagnostics.warnings.length > 0 && (
        <div className="p-2.5 border-t border-[#E5EAF1] bg-[#D97706]/8 text-[#D97706] text-[11px] space-y-1">
          {diagnostics.warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}
    </aside>
  );
}

function SectionHeader({
  title,
  open,
  onClick,
}: {
  title: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
    >
      <span>{title}</span>
      {open ? (
        <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
      ) : (
        <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
      )}
    </button>
  );
}

interface NumberControlProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  onChange: (val: number) => void;
}

function NumberControl({
  label,
  unit,
  value,
  min,
  max,
  step,
  decimals = 3,
  onChange,
}: NumberControlProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[#64748B] font-medium truncate">{label}</span>
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={Number(value.toFixed(decimals))}
            onChange={(e) => {
              const parsed = parseFloat(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(Math.max(min, Math.min(max, parsed)));
              }
            }}
            className="w-16 px-1.5 py-0.5 text-right text-[11px] font-mono-num text-[#172033] border border-[#E5EAF1] rounded bg-[#F5F7FA]/60 focus:bg-white focus:outline-none focus:border-[#155EEF]"
          />
          <span className="text-[10px] font-mono-num text-[#64748B] w-11 truncate">
            {unit}
          </span>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#155EEF] h-1.5 bg-[#E5EAF1] rounded-lg cursor-pointer"
      />
    </div>
  );
}
