import { ArrowRight, FlaskConical } from 'lucide-react';
import { EXPERIMENTS } from '../../experiments/catalog';
import type { ExperimentDefinition } from '../../types/simulation';

interface ExperimentsViewProps {
  activeExperimentId: string;
  onSelectExperiment: (exp: ExperimentDefinition) => void;
}

export function ExperimentsView({
  activeExperimentId,
  onSelectExperiment,
}: ExperimentsViewProps) {
  const categories = ['Heat Transfer', 'External Flow', 'Internal Flow', 'Mass Transfer'] as const;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-[#172033]">Experiment Library</h1>
        <p className="text-xs text-[#64748B] mt-1">
          Select a Transport Phenomena experiment to load its physical configuration, boundary conditions, and learning module.
        </p>
      </div>

      <div className="space-y-6">
        {categories.map((cat) => {
          const items = EXPERIMENTS.filter((e) => e.category === cat);
          if (items.length === 0) return null;
          return (
            <section key={cat} className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                {cat}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {items.map((exp) => {
                  const isActive = exp.id === activeExperimentId;
                  const isSoon = exp.status === 'coming-soon';
                  return (
                    <div
                      key={exp.id}
                      className={`p-4 rounded-lg border bg-white flex flex-col justify-between gap-3 ${
                        isActive ? 'border-[#155EEF]' : 'border-[#E5EAF1]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <FlaskConical className="w-4 h-4 text-[#155EEF] shrink-0" />
                            <h3 className="text-sm font-semibold text-[#172033]">
                              {exp.title}
                            </h3>
                          </div>
                          {isSoon ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F5F7FA] text-[#64748B] border border-[#E5EAF1] shrink-0">
                              Phase 2
                            </span>
                          ) : isActive ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#155EEF]/10 text-[#155EEF] shrink-0">
                              Active
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-[#64748B] leading-relaxed">
                          {exp.summary}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#E5EAF1]">
                        <span className="text-[11px] font-mono-num text-[#64748B]">
                          Geometry: {exp.config.geometry.type}
                        </span>
                        <button
                          disabled={isSoon}
                          onClick={() => onSelectExperiment(exp)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                            isSoon
                              ? 'bg-[#F5F7FA] text-[#64748B] cursor-not-allowed'
                              : 'bg-[#155EEF] text-white hover:bg-[#155EEF]/90 cursor-pointer'
                          }`}
                        >
                          <span>{isSoon ? 'Scheduled' : 'Load Experiment'}</span>
                          {!isSoon && <ArrowRight className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
