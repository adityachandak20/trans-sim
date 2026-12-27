import { useState } from 'react';
import {
  BookmarkPlus,
  Download,
  FolderOpen,
  GitCompare,
  Trash2,
} from 'lucide-react';
import { deleteSavedCase, loadSavedCases, saveCase } from '../../telemetry/storage';
import type {
  PhysicsMetrics,
  SavedCase,
  SimulationConfig,
  VisualizationMode,
} from '../../types/simulation';

interface SavedCasesViewProps {
  currentExperimentId: string;
  currentConfig: SimulationConfig;
  currentVizMode: VisualizationMode;
  currentMetrics: PhysicsMetrics | null;
  onRestoreCase: (c: SavedCase) => void;
}

export function SavedCasesView({
  currentExperimentId,
  currentConfig,
  currentVizMode,
  currentMetrics,
  onRestoreCase,
}: SavedCasesViewProps) {
  const [cases, setCases] = useState<SavedCase[]>(() => loadSavedCases());
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [compareA, setCompareA] = useState<string>('active');
  const [compareB, setCompareB] = useState<string>(() => cases[0]?.id || 'active');

  const handleSave = () => {
    const entry = saveCase(
      name,
      currentExperimentId,
      currentConfig,
      currentVizMode,
      notes,
      currentMetrics ?? undefined
    );
    setCases((prev) => [entry, ...prev]);
    setCompareB(entry.id);
    setName('');
    setNotes('');
  };

  const handleDelete = (id: string) => {
    setCases(deleteSavedCase(id));
  };

  const handleExportSummary = (c: SavedCase) => {
    const blob = new Blob([JSON.stringify(c, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resolveCase = (id: string) => {
    if (id === 'active') {
      return {
        label: 'Active Simulation',
        config: currentConfig,
        metrics: currentMetrics,
      };
    }
    const found = cases.find((c) => c.id === id);
    if (!found) {
      return {
        label: 'Active Simulation',
        config: currentConfig,
        metrics: currentMetrics,
      };
    }
    return {
      label: found.name,
      config: found.config,
      metrics: found.metricsSnapshot ?? null,
    };
  };

  const left = resolveCase(compareA);
  const right = resolveCase(compareB);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-[#172033]">
          Saved Cases &amp; Simulation Comparison
        </h1>
        <p className="text-xs text-[#64748B] mt-1">
          Save simulation configurations with their computed metrics, restore previous runs, or compare two configurations side-by-side.
        </p>
      </div>

      {/* Save Current Configuration */}
      <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Save Current Configuration
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            placeholder="Case name (e.g. Heated Rock Re=118)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="px-3 py-1.5 text-xs border border-[#E5EAF1] rounded focus:outline-none focus:border-[#155EEF]"
          />
          <input
            type="text"
            placeholder="Optional notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="px-3 py-1.5 text-xs border border-[#E5EAF1] rounded focus:outline-none focus:border-[#155EEF]"
          />
        </div>
        <button
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#155EEF] text-white text-xs font-medium hover:bg-[#155EEF]/90 cursor-pointer"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          Save Current Case
        </button>
      </div>

      {/* Simulation Comparison Mode */}
      <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#172033]">
            <GitCompare className="w-4 h-4 text-[#155EEF]" />
            <span>Simulation Comparison Mode</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              className="border border-[#E5EAF1] rounded px-2 py-1 text-xs bg-white"
            >
              <option value="active">Active Simulation</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="text-[#64748B]">vs</span>
            <select
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              className="border border-[#E5EAF1] rounded px-2 py-1 text-xs bg-white"
            >
              <option value="active">Active Simulation</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5EAF1] text-[#64748B] text-left">
                <th className="py-1.5 pr-4 font-medium">Parameter / Metric</th>
                <th className="py-1.5 px-3 font-medium text-[#172033]">{left.label}</th>
                <th className="py-1.5 px-3 font-medium text-[#155EEF]">{right.label}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF1] font-mono-num">
              <CompareRow
                label="Geometry"
                a={`${left.config.geometry.type} (${left.config.geometry.sizeMeters.toFixed(3)} m)`}
                b={`${right.config.geometry.type} (${right.config.geometry.sizeMeters.toFixed(3)} m)`}
              />
              <CompareRow
                label="Inlet Velocity / ΔP"
                a={
                  left.config.flow.inletMode === 'velocity'
                    ? `${left.config.flow.inletVelocityMs.toFixed(3)} m/s`
                    : `${left.config.flow.pressureDropPa.toFixed(2)} Pa`
                }
                b={
                  right.config.flow.inletMode === 'velocity'
                    ? `${right.config.flow.inletVelocityMs.toFixed(3)} m/s`
                    : `${right.config.flow.pressureDropPa.toFixed(2)} Pa`
                }
              />
              <CompareRow
                label="Viscosity μ"
                a={`${left.config.flow.viscosityPas.toFixed(4)} Pa·s`}
                b={`${right.config.flow.viscosityPas.toFixed(4)} Pa·s`}
              />
              <CompareRow
                label="Obstacle / Inlet Temp"
                a={`${left.config.thermal.obstacleTempK.toFixed(1)} / ${left.config.thermal.inletTempK.toFixed(1)} K`}
                b={`${right.config.thermal.obstacleTempK.toFixed(1)} / ${right.config.thermal.inletTempK.toFixed(1)} K`}
              />
              <CompareRow
                label="Reynolds (Re)"
                a={left.metrics ? left.metrics.reynoldsNumber.toFixed(1) : '—'}
                b={right.metrics ? right.metrics.reynoldsNumber.toFixed(1) : '—'}
              />
              <CompareRow
                label="Prandtl (Pr)"
                a={left.metrics ? left.metrics.prandtlNumber.toFixed(2) : '—'}
                b={right.metrics ? right.metrics.prandtlNumber.toFixed(2) : '—'}
              />
              <CompareRow
                label="Nusselt (Simulated)"
                a={left.metrics ? left.metrics.nusseltSimulated.toFixed(2) : '—'}
                b={right.metrics ? right.metrics.nusseltSimulated.toFixed(2) : '—'}
              />
              <CompareRow
                label="Surface Heat Flux q″"
                a={left.metrics ? `${left.metrics.avgHeatFluxKWm2.toFixed(2)} kW/m²` : '—'}
                b={right.metrics ? `${right.metrics.avgHeatFluxKWm2.toFixed(2)} kW/m²` : '—'}
              />
            </tbody>
          </table>
        </div>
      </div>

      {/* Saved Case List */}
      <div className="space-y-2.5">
        {cases.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#64748B] border border-dashed border-[#E5EAF1] rounded-lg bg-white">
            No saved cases yet. Save your current simulation setup above to compare or restore runs.
          </div>
        ) : (
          cases.map((c) => (
            <div
              key={c.id}
              className="p-3.5 rounded-lg border border-[#E5EAF1] bg-white flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <div className="text-sm font-semibold text-[#172033]">{c.name}</div>
                <div className="text-[11px] text-[#64748B] font-mono-num">
                  {c.config.geometry.type} · {c.config.numerical.gridPreset} grid ·{' '}
                  {new Date(c.createdAt).toLocaleString()}
                  {c.metricsSnapshot &&
                    ` · Re = ${c.metricsSnapshot.reynoldsNumber.toFixed(1)}, Nu = ${c.metricsSnapshot.nusseltSimulated.toFixed(2)}`}
                </div>
                {c.notes && (
                  <div className="text-xs text-[#64748B] mt-1">{c.notes}</div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onRestoreCase(c)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#155EEF]/10 text-[#155EEF] text-xs font-medium hover:bg-[#155EEF]/15 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Restore
                </button>
                <button
                  onClick={() => handleExportSummary(c)}
                  className="p-1.5 rounded border border-[#E5EAF1] text-[#64748B] hover:text-[#172033] cursor-pointer"
                  title="Export JSON summary"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(c.id)}
                  className="p-1.5 rounded border border-[#E5EAF1] text-[#DC2626] hover:bg-[#DC2626]/5 cursor-pointer"
                  title="Delete case"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function CompareRow({
  label,
  a,
  b,
}: {
  label: string;
  a: string;
  b: string;
}) {
  return (
    <tr>
      <td className="py-1.5 pr-4 font-sans text-[#64748B]">{label}</td>
      <td className="py-1.5 px-3 text-[#172033]">{a}</td>
      <td className="py-1.5 px-3 text-[#172033]">{b}</td>
    </tr>
  );
}
