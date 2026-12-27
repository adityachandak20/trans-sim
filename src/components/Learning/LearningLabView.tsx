import { GraduationCap } from 'lucide-react';
import type { ExperimentDefinition } from '../../types/simulation';

interface LearningLabViewProps {
  experiment: ExperimentDefinition;
  onGoToSimulation: () => void;
}

export function LearningLabView({
  experiment,
  onGoToSimulation,
}: LearningLabViewProps) {
  const { education } = experiment;

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#155EEF]">
            <GraduationCap className="w-4 h-4" />
            <span>Learning Lab · {experiment.category}</span>
          </div>
          <h1 className="text-lg font-semibold text-[#172033] mt-0.5">
            {experiment.title}
          </h1>
        </div>
        <button
          onClick={onGoToSimulation}
          className="px-3 py-1.5 rounded bg-[#155EEF] text-white text-xs font-medium hover:bg-[#155EEF]/90 cursor-pointer"
        >
          Return to Simulation
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <InfoBlock title="Experiment Objective" body={education.objective} />
        <InfoBlock title="Physical Explanation" body={education.physicalExplanation} />
        <InfoBlock title="Initial Conditions" body={education.initialConditions} />
        <InfoBlock title="Boundary Conditions" body={education.boundaryConditions} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Laboratory Procedure
          </h3>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#172033] leading-relaxed">
            {education.procedure.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Expected Observations
          </h3>
          <ul className="list-disc list-inside space-y-1.5 text-xs text-[#172033] leading-relaxed">
            {education.expectedObservations.map((obs, i) => (
              <li key={i}>{obs}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Chemical Engineering Interpretation
        </h3>
        <p className="text-xs text-[#172033] leading-relaxed">
          {education.engineeringInterpretation}
        </p>
      </div>
    </div>
  );
}

function InfoBlock({ title, body }: { title: string; body: string }) {
  return (
    <div className="p-4 rounded-lg border border-[#E5EAF1] bg-white space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
        {title}
      </h3>
      <p className="text-xs text-[#172033] leading-relaxed">{body}</p>
    </div>
  );
}
