import { useState } from 'react';
import { CheckCircle2, Play, AlertTriangle, Loader2 } from 'lucide-react';
import {
  runCylinderBenchmark,
  runHeatedCylinderBenchmark,
  runPoiseuilleBenchmark,
} from '../../physics/diagnostics/benchmarks';
import type { BenchmarkResult } from '../../types/simulation';

const INITIAL_BENCHMARKS: BenchmarkResult[] = [
  {
    id: 'poiseuille',
    name: 'Test 1: Poiseuille Channel Flow',
    description:
      'Compares developed laminar channel velocity profile u(y) against the analytical parabolic solution.',
    status: 'idle',
    errorMetricLabel: 'L₂ Relative Error',
    errorValue: 'Not run',
    tolerance: '< 6.0%',
    details: 'Uses 96×48 D2Q9 channel grid with Zou-He parabolic inlet and no-slip walls.',
  },
  {
    id: 'cylinder',
    name: 'Test 3: Flow Around Cylinder',
    description:
      'Evaluates bluff-body wake formation, momentum-exchange drag coefficient C_D, and mass conservation.',
    status: 'idle',
    errorMetricLabel: 'Drag Coeff C_D / Mass Δ',
    errorValue: 'Not run',
    tolerance: 'C_D > 0.1, |Δm| < 2%',
    details: 'Uses 128×64 D2Q9 grid with half-way bounce-back circular cylinder.',
  },
  {
    id: 'heated-cylinder',
    name: 'Test 4: Heated Cylinder Convection',
    description:
      'Verifies coupled thermal advection-diffusion, thermal plume development, and simulated Nusselt number.',
    status: 'idle',
    errorMetricLabel: 'Nu (Sim vs Emp)',
    errorValue: 'Not run',
    tolerance: 'Nu > 0, T bounded',
    details: 'Compares directly computed surface Nusselt number against Churchill-Bernstein correlation.',
  },
];

export function BenchmarksView() {
  const [results, setResults] = useState<BenchmarkResult[]>(INITIAL_BENCHMARKS);
  const [isRunning, setIsRunning] = useState(false);

  const runAll = async () => {
    setIsRunning(true);
    setResults((prev) => prev.map((r) => ({ ...r, status: 'running' })));

    const r1 = await runPoiseuilleBenchmark(96, 48, 350);
    setResults((prev) => prev.map((r) => (r.id === 'poiseuille' ? r1 : r)));

    const r2 = await runCylinderBenchmark(128, 64, 220);
    setResults((prev) => prev.map((r) => (r.id === 'cylinder' ? r2 : r)));

    const r3 = await runHeatedCylinderBenchmark(128, 64, 220);
    setResults((prev) => prev.map((r) => (r.id === 'heated-cylinder' ? r3 : r)));

    setIsRunning(false);
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[#172033]">
            Numerical Validation &amp; Benchmarks
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Execute live headless D2Q9 + thermal solver tests in your browser to verify analytical agreement and conservation laws.
          </p>
        </div>

        <button
          disabled={isRunning}
          onClick={runAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#155EEF] text-white text-xs font-medium hover:bg-[#155EEF]/90 disabled:opacity-60 cursor-pointer"
        >
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          <span>{isRunning ? 'Running Suite…' : 'Run Validation Suite'}</span>
        </button>
      </div>

      <div className="space-y-3">
        {results.map((b) => (
          <div
            key={b.id}
            className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {b.status === 'passed' && (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                )}
                {b.status === 'warning' && (
                  <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                )}
                {b.status === 'running' && (
                  <Loader2 className="w-4 h-4 text-[#155EEF] animate-spin" />
                )}
                <h3 className="text-sm font-semibold text-[#172033]">{b.name}</h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium uppercase ${
                  b.status === 'passed'
                    ? 'bg-[#16A34A]/10 text-[#16A34A]'
                    : b.status === 'warning'
                      ? 'bg-[#D97706]/10 text-[#D97706]'
                      : b.status === 'running'
                        ? 'bg-[#155EEF]/10 text-[#155EEF]'
                        : 'bg-[#F5F7FA] text-[#64748B]'
                }`}
              >
                {b.status}
              </span>
            </div>

            <p className="text-xs text-[#64748B]">{b.description}</p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#E5EAF1] text-xs">
              <div>
                <span className="text-[#64748B] text-[10px] block">
                  {b.errorMetricLabel}
                </span>
                <span className="font-mono-num font-semibold text-[#172033]">
                  {b.errorValue}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] text-[10px] block">Acceptance</span>
                <span className="font-mono-num text-[#172033]">{b.tolerance}</span>
              </div>
              <div>
                <span className="text-[#64748B] text-[10px] block">Last Run</span>
                <span className="font-mono-num text-[#64748B]">
                  {b.lastRunAt || '—'}
                </span>
              </div>
            </div>
            <div className="text-[11px] text-[#64748B] bg-[#F5F7FA] px-2.5 py-1.5 rounded border border-[#E5EAF1]">
              {b.details}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
