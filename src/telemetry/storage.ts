import type {
  PhysicsMetrics,
  ProfileSample,
  SavedCase,
  SimulationConfig,
  TelemetryPoint,
  VisualizationMode,
} from '../types/simulation';

const STORAGE_KEY = 'trans_sim_saved_cases_v1';

export function loadSavedCases(): SavedCase[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCase(
  name: string,
  experimentId: string,
  config: SimulationConfig,
  vizMode: VisualizationMode,
  notes?: string,
  metricsSnapshot?: PhysicsMetrics
): SavedCase {
  const cases = loadSavedCases();
  const entry: SavedCase = {
    id: `case-${Date.now()}`,
    name: name.trim() || `Case ${cases.length + 1}`,
    experimentId,
    createdAt: new Date().toISOString(),
    config: structuredClone(config),
    vizMode,
    metricsSnapshot,
    notes,
  };
  const updated = [entry, ...cases].slice(0, 30);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return entry;
}

export function deleteSavedCase(id: string): SavedCase[] {
  const updated = loadSavedCases().filter((c) => c.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function exportTelemetryCsv(
  telemetry: TelemetryPoint[],
  profile: ProfileSample[]
): void {
  const lines: string[] = [
    '# TRANS-SIM Numerical Telemetry Export',
    'Section,Time_or_Position,Reynolds_or_PressurePa,Nusselt_or_VelocityMs,AvgTempK,DragCoeff,LiftCoeff',
  ];
  for (const t of telemetry) {
    lines.push(
      `TimeSeries,${t.timeS.toFixed(4)},${t.reynolds.toFixed(3)},${t.nusselt.toFixed(3)},${t.avgTempK.toFixed(3)},${t.dragCoeff.toFixed(4)},${t.liftCoeff.toFixed(4)}`
    );
  }
  for (const p of profile) {
    lines.push(
      `CenterlineProfile,${p.positionM.toFixed(5)},${p.pressurePa.toFixed(4)},${p.velocityMs.toFixed(5)},${p.temperatureK.toFixed(3)},,`
    );
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `trans-sim-export-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
