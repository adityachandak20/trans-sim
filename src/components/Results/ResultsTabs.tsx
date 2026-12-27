import { useRef, useState } from 'react';
import {
  Compass,
  Download,
  ImageDown,
  Lightbulb,
  LineChart,
  Sigma,
} from 'lucide-react';
import { generateContextualInsights } from '../../education/contextualInsights';
import { exportTelemetryCsv } from '../../telemetry/storage';
import type {
  BottomTab,
  ExperimentDefinition,
  ExtractionLine,
  PhysicsMetrics,
  PhysicsRegionId,
  ProfileSample,
  SimulationConfig,
  TelemetryPoint,
} from '../../types/simulation';

interface ResultsTabsProps {
  activeTab: BottomTab;
  setActiveTab: (tab: BottomTab) => void;
  config: SimulationConfig;
  experiment: ExperimentDefinition;
  metrics: PhysicsMetrics | null;
  telemetry: TelemetryPoint[];
  profile: ProfileSample[];
  extractionLine: ExtractionLine | null;
  highlightedRegion: PhysicsRegionId | null;
  onSelectRegion: (region: PhysicsRegionId | null) => void;
}

type GraphType =
  | 'pressure-pos'
  | 'vel-pos'
  | 'temp-pos'
  | 'vort-pos'
  | 'flux-pos'
  | 'temp-time'
  | 're-time'
  | 'nu-time';

const GRAPH_OPTIONS: Array<{
  id: GraphType;
  label: string;
  yUnit: string;
  xLabel: string;
}> = [
  { id: 'pressure-pos', label: 'Pressure vs Position', yUnit: 'Pa', xLabel: 's (m)' },
  { id: 'vel-pos', label: 'Velocity vs Position', yUnit: 'm/s', xLabel: 's (m)' },
  { id: 'temp-pos', label: 'Temperature vs Position', yUnit: 'K', xLabel: 's (m)' },
  { id: 'vort-pos', label: 'Vorticity vs Position', yUnit: 's⁻¹', xLabel: 's (m)' },
  { id: 'flux-pos', label: 'Heat Flux vs Position', yUnit: 'kW/m²', xLabel: 's (m)' },
  { id: 'temp-time', label: 'Avg Temperature vs Time', yUnit: 'K', xLabel: 't (s)' },
  { id: 're-time', label: 'Reynolds Number vs Time', yUnit: 'Re', xLabel: 't (s)' },
  { id: 'nu-time', label: 'Nusselt Number vs Time', yUnit: 'Nu', xLabel: 't (s)' },
];

const PHYSICS_REGIONS: Array<{
  id: PhysicsRegionId;
  title: string;
  equation: string;
  explanation: string;
}> = [
  {
    id: 'stagnation',
    title: 'Stagnation Point',
    equation: 'p_stag = p_∞ + ½ρU_∞²',
    explanation:
      'At the windward leading face, fluid velocity drops to zero and kinetic energy converts into maximum static pressure, thinning the thermal boundary layer and maximizing local heat flux q″.',
  },
  {
    id: 'boundary-layer',
    title: 'Boundary Layer',
    equation: 'δ_T / δ ≈ Pr^(-1/3)',
    explanation:
      'A thin shear and thermal layer forms along the solid surface due to no-slip velocity and isothermal wall conditions. Heat conducts across this layer into the convecting fluid.',
  },
  {
    id: 'separation',
    title: 'Separation Region',
    equation: '∂u/∂n|_wall = 0  (dp/ds > 0)',
    explanation:
      'Adverse pressure gradients on the leeward shoulders cause the boundary layer to detach from the obstacle, creating a low-velocity recirculation zone.',
  },
  {
    id: 'vortex-core',
    title: 'Vortex Core',
    equation: 'ω = ∂v/∂x − ∂u/∂y',
    explanation:
      'Concentrated vorticity rolls up from unstable shear layers; at Re > 47, alternating clockwise and counter-clockwise vortices shed into a von Kármán street.',
  },
  {
    id: 'thermal-plume',
    title: 'Thermal Plume',
    equation: '∂T/∂t + u·∇T = α∇²T',
    explanation:
      'Convected thermal energy from the heated obstacle trails downstream in the wake, mixing laterally via vortex shedding and thermal diffusion.',
  },
];

export function ResultsTabs({
  activeTab,
  setActiveTab,
  config,
  experiment,
  metrics,
  telemetry,
  profile,
  extractionLine,
  highlightedRegion,
  onSelectRegion,
}: ResultsTabsProps) {
  const [graphType, setGraphType] = useState<GraphType>('vel-pos');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const insights = metrics ? generateContextualInsights(config, metrics) : [];
  const activeGraphMeta =
    GRAPH_OPTIONS.find((g) => g.id === graphType) || GRAPH_OPTIONS[0];
  const selectedRegionInfo =
    PHYSICS_REGIONS.find((r) => r.id === highlightedRegion) || PHYSICS_REGIONS[0];

  const seriesData: Array<{ x: number; y: number }> = (() => {
    if (graphType === 'pressure-pos') {
      return profile.map((p) => ({ x: p.positionM, y: p.pressurePa }));
    }
    if (graphType === 'vel-pos') {
      return profile.map((p) => ({ x: p.positionM, y: p.velocityMs }));
    }
    if (graphType === 'temp-pos') {
      return profile.map((p) => ({ x: p.positionM, y: p.temperatureK }));
    }
    if (graphType === 'vort-pos') {
      return profile.map((p) => ({ x: p.positionM, y: p.vorticityS1 }));
    }
    if (graphType === 'flux-pos') {
      return profile.map((p) => ({ x: p.positionM, y: p.heatFluxKWm2 }));
    }
    if (graphType === 'temp-time') {
      return telemetry.map((t) => ({ x: t.timeS, y: t.avgTempK }));
    }
    if (graphType === 're-time') {
      return telemetry.map((t) => ({ x: t.timeS, y: t.reynolds }));
    }
    return telemetry.map((t) => ({ x: t.timeS, y: t.nusselt }));
  })();

  const handleSaveGraphPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 260;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const a = document.createElement('a');
      a.download = `trans-sim-${graphType}.png`;
      a.href = c.toDataURL('image/png');
      a.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
  };

  return (
    <div className="bg-white border border-[#E5EAF1] rounded-lg shadow-2xs overflow-hidden">
      {/* Tab Header */}
      <div className="px-3 border-b border-[#E5EAF1] flex flex-wrap items-center justify-between gap-2 bg-[#FFFFFF]">
        <div className="flex items-center gap-1">
          <TabBtn
            active={activeTab === 'results'}
            onClick={() => setActiveTab('results')}
            icon={LineChart}
            label="Results & Metrics"
          />
          <TabBtn
            active={activeTab === 'insight'}
            onClick={() => setActiveTab('insight')}
            icon={Lightbulb}
            label="Physics Explorer & Insight"
          />
          <TabBtn
            active={activeTab === 'equations'}
            onClick={() => setActiveTab('equations')}
            icon={Sigma}
            label="Governing Equations"
          />
        </div>

        {activeTab === 'results' && (
          <div className="flex items-center gap-1.5 py-1.5">
            {extractionLine && (
              <span className="text-[10px] font-mono-num px-2 py-0.5 rounded bg-[#0891B2]/10 text-[#0891B2] border border-[#0891B2]/25">
                Custom Line Active
              </span>
            )}
            <select
              value={graphType}
              onChange={(e) => setGraphType(e.target.value as GraphType)}
              className="text-xs border border-[#E5EAF1] rounded px-2 py-1 bg-white text-[#172033] focus:outline-none focus:border-[#155EEF]"
            >
              {GRAPH_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
            <button
              onClick={() => exportTelemetryCsv(telemetry, profile)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-[#E5EAF1] text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
              title="Export CSV telemetry"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>
            <button
              onClick={handleSaveGraphPng}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-[#E5EAF1] text-[#172033] hover:bg-[#F5F7FA] cursor-pointer"
              title="Save graph as PNG"
            >
              <ImageDown className="w-3 h-3" />
              PNG
            </button>
          </div>
        )}
      </div>

      {/* Tab Body */}
      {activeTab === 'results' && (
        <div className="p-3 space-y-3">
          {/* Compact Live Engineering Metrics with Physical Interpretations */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <MetricCell
              label="Reynolds (Re)"
              value={metrics ? metrics.reynoldsNumber.toFixed(1) : '—'}
              sub={
                metrics
                  ? metrics.flowRegime.split('(')[0].trim()
                  : 'Inertial / viscous ratio'
              }
            />
            <MetricCell
              label="Prandtl (Pr)"
              value={metrics ? metrics.prandtlNumber.toFixed(2) : '—'}
              sub={
                metrics && metrics.prandtlNumber > 1
                  ? 'Momentum diffuses faster'
                  : 'Thermal diffusion fast'
              }
            />
            <MetricCell
              label="Nusselt (Nu)"
              value={
                metrics
                  ? `${metrics.nusseltSimulated.toFixed(2)} / ${metrics.nusseltEmpirical.toFixed(2)}`
                  : '—'
              }
              sub="Simulated / Empirical"
              accent
            />
            <MetricCell
              label="Pressure Drop (ΔP)"
              value={
                metrics ? `${metrics.pressureDropActualPa.toFixed(2)} Pa` : '—'
              }
              sub={`C_D = ${metrics ? metrics.dragCoefficient.toFixed(2) : '—'}`}
            />
            <MetricCell
              label="Max Velocity"
              value={
                metrics ? `${metrics.maxVelocityMs.toFixed(4)} m/s` : '—'
              }
              sub={`Avg ${metrics ? metrics.avgVelocityMs.toFixed(4) : '—'} m/s`}
            />
            <MetricCell
              label="Surface Heat Flux"
              value={
                metrics ? `${metrics.avgHeatFluxKWm2.toFixed(2)} kW/m²` : '—'
              }
              sub={`h̄ = ${metrics ? metrics.avgHeatTransferCoeffWm2K.toFixed(1) : '—'} W/m²·K`}
            />
          </div>

          {/* Selectable Telemetry / Spatial Line Chart */}
          <div className="border border-[#E5EAF1] rounded bg-[#F5F7FA]/50 p-2">
            <SvgLineChart
              svgRef={svgRef}
              data={seriesData}
              title={activeGraphMeta.label}
              xLabel={activeGraphMeta.xLabel}
              yUnit={activeGraphMeta.yUnit}
            />
          </div>
        </div>
      )}

      {activeTab === 'insight' && (
        <div className="p-3.5 space-y-3">
          {/* Interactive Physics Explorer */}
          <div className="p-3 rounded-md border border-[#E5EAF1] bg-[#F5F7FA]/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172033]">
                <Compass className="w-3.5 h-3.5 text-[#155EEF]" />
                <span>Physics Explorer — Inspect Flow &amp; Thermal Regions</span>
              </div>
              {highlightedRegion && (
                <button
                  onClick={() => onSelectRegion(null)}
                  className="text-[11px] text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  Clear highlight
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PHYSICS_REGIONS.map((r) => {
                const active = highlightedRegion === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => onSelectRegion(active ? null : r.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#155EEF] text-white border-[#155EEF]'
                        : 'bg-white text-[#172033] border-[#E5EAF1] hover:border-[#155EEF]/40'
                    }`}
                  >
                    {r.title}
                  </button>
                );
              })}
            </div>

            <div className="p-2.5 rounded bg-white border border-[#E5EAF1] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#172033]">
                  {selectedRegionInfo.title}
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {selectedRegionInfo.explanation}
                </p>
              </div>
              <div className="shrink-0 font-mono-num text-[11px] bg-[#F5F7FA] px-2.5 py-1.5 rounded border border-[#E5EAF1] text-[#155EEF]">
                {selectedRegionInfo.equation}
              </div>
            </div>
          </div>

          {/* Live Contextual Insights */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {insights.map((ins, i) => (
              <div
                key={i}
                className="p-3 rounded-md border border-[#E5EAF1] bg-white space-y-1"
              >
                <h4 className="text-xs font-semibold text-[#172033]">{ins.title}</h4>
                <div className="text-[10px] font-mono-num text-[#155EEF] font-medium">
                  {ins.parameterTag}
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {ins.explanation}
                </p>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-md border border-[#E5EAF1] bg-white text-xs text-[#64748B]">
            <strong className="text-[#172033]">Experiment Context: </strong>
            {experiment.education.physicalExplanation}
          </div>
        </div>
      )}

      {activeTab === 'equations' && (
        <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <EquationCard
            title="D2Q9 Lattice Boltzmann (BGK + Guo)"
            formula="fᵢ(x + eᵢ, t + 1) = fᵢ(x, t) − (1/τ)[fᵢ − fᵢᵉq(ρ, u)] + Sᵢ"
            desc="Recovers the weakly compressible Navier-Stokes equations at low Mach number with kinematic viscosity ν = cₛ²(τ − 0.5)Δx²/Δt."
          />
          <EquationCard
            title="Thermal Advection-Diffusion"
            formula="∂T/∂t + u·∇T = α∇²T,   α = k/(ρcₚ)"
            desc="Coupled directly to the live LBM velocity field u = (u, v) with automatic CFL subcycling and isothermal obstacle boundaries."
          />
          <EquationCard
            title="Surface Heat Flux & Dimensionless Numbers"
            formula="q″ = −k(∂T/∂n),   Re = ρUL/μ,   Pr = ν/α,   Nu = hL/k"
            desc="Local heat flux is evaluated at fluid-obstacle interfaces; empirical Churchill-Bernstein Nu is shown alongside simulated Nu for comparison."
          />
        </div>
      )}
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof LineChart;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
        active
          ? 'border-[#155EEF] text-[#155EEF]'
          : 'border-transparent text-[#64748B] hover:text-[#172033]'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
}

function MetricCell({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="px-2.5 py-2 rounded border border-[#E5EAF1] bg-white">
      <div className="text-[10px] text-[#64748B] font-medium truncate">{label}</div>
      <div
        className={`text-sm font-mono-num font-semibold mt-0.5 truncate ${
          accent ? 'text-[#155EEF]' : 'text-[#172033]'
        }`}
      >
        {value}
      </div>
      <div className="text-[10px] text-[#64748B] truncate">{sub}</div>
    </div>
  );
}

function EquationCard({
  title,
  formula,
  desc,
}: {
  title: string;
  formula: string;
  desc: string;
}) {
  return (
    <div className="p-3 rounded border border-[#E5EAF1] bg-[#F5F7FA]/50 space-y-1.5">
      <div className="font-semibold text-[#172033]">{title}</div>
      <div className="font-mono-num text-[11px] bg-white px-2 py-1.5 rounded border border-[#E5EAF1] text-[#155EEF]">
        {formula}
      </div>
      <p className="text-[11px] text-[#64748B] leading-relaxed">{desc}</p>
    </div>
  );
}

function SvgLineChart({
  svgRef,
  data,
  title,
  xLabel,
  yUnit,
}: {
  svgRef: React.RefObject<SVGSVGElement | null>;
  data: Array<{ x: number; y: number }>;
  title: string;
  xLabel: string;
  yUnit: string;
}) {
  const w = 720;
  const h = 150;
  const padL = 54;
  const padR = 16;
  const padT = 18;
  const padB = 26;

  if (data.length < 2) {
    return (
      <div className="h-[150px] flex items-center justify-center text-xs text-[#64748B]">
        Collecting simulation samples for {title}…
      </div>
    );
  }

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const pt of data) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (maxX - minX < 1e-9) maxX = minX + 1;
  if (maxY - minY < 1e-9) {
    maxY = minY + 1;
    minY = minY - 1;
  }

  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const pts = data
    .map((pt) => {
      const px = padL + ((pt.x - minX) / (maxX - minX)) * plotW;
      const py = padT + (1 - (pt.y - minY) / (maxY - minY)) * plotH;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-[150px] block"
    >
      {[0, 0.5, 1].map((f, i) => {
        const gy = padT + f * plotH;
        const val = maxY - f * (maxY - minY);
        return (
          <g key={i}>
            <line
              x1={padL}
              y1={gy}
              x2={w - padR}
              y2={gy}
              stroke="#E5EAF1"
              strokeWidth="1"
            />
            <text
              x={padL - 6}
              y={gy + 3}
              textAnchor="end"
              fontSize="10"
              fill="#64748B"
              fontFamily="JetBrains Mono, monospace"
            >
              {val.toFixed(Math.abs(val) >= 100 ? 1 : 2)}
            </text>
          </g>
        );
      })}

      <polyline
        fill="none"
        stroke="#155EEF"
        strokeWidth="2"
        strokeLinejoin="round"
        points={pts}
      />

      <text x={padL} y={12} fontSize="10" fontWeight="600" fill="#172033">
        {title} ({yUnit})
      </text>
      <text
        x={w - padR}
        y={h - 6}
        textAnchor="end"
        fontSize="10"
        fill="#64748B"
        fontFamily="JetBrains Mono, monospace"
      >
        {xLabel}: {minX.toFixed(2)} → {maxX.toFixed(2)}
      </text>
    </svg>
  );
}
