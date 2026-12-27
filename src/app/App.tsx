import { useState } from 'react';
import { ConfigPanel } from '../components/Controls/ConfigPanel';
import { BenchmarksView } from '../components/Learning/BenchmarksView';
import { ExperimentsView } from '../components/Learning/ExperimentsView';
import { LearningLabView } from '../components/Learning/LearningLabView';
import { SavedCasesView } from '../components/Learning/SavedCasesView';
import { InfoModals } from '../components/Navigation/InfoModals';
import { LeftNav } from '../components/Navigation/LeftNav';
import { TopNav } from '../components/Navigation/TopNav';
import { ResultsTabs } from '../components/Results/ResultsTabs';
import { SimulationCanvas } from '../components/Simulation/SimulationCanvas';
import { EXPERIMENTS } from '../experiments/catalog';
import { useSimulationEngine } from '../hooks/useSimulationEngine';
import type {
  BottomTab,
  ExperimentDefinition,
  NavSection,
  SavedCase,
} from '../types/simulation';

export function App() {
  const [navSection, setNavSection] = useState<NavSection>('simulation');
  const [bottomTab, setBottomTab] = useState<BottomTab>('results');
  const [activeExperiment, setActiveExperiment] = useState<ExperimentDefinition>(
    EXPERIMENTS[0]
  );
  const [modal, setModal] = useState<'help' | 'docs' | 'settings' | null>(null);

  const engine = useSimulationEngine(EXPERIMENTS[0].config, {
    mode: EXPERIMENTS[0].defaultVizMode,
    showStreamlines: true,
    showParticles: true,
    showVectors: false,
    showGrid: false,
  });

  const handleSelectExperiment = (exp: ExperimentDefinition) => {
    setActiveExperiment(exp);
    engine.setViz((v) => ({ ...v, mode: exp.defaultVizMode }));
    engine.resetSimulation(structuredClone(exp.config));
    engine.setIsPlaying(true);
    setNavSection('simulation');
  };

  const handleRestoreCase = (c: SavedCase) => {
    const exp = EXPERIMENTS.find((e) => e.id === c.experimentId) || EXPERIMENTS[0];
    setActiveExperiment(exp);
    engine.setViz((v) => ({ ...v, mode: c.vizMode }));
    engine.resetSimulation(structuredClone(c.config));
    engine.setIsPlaying(true);
    setNavSection('simulation');
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-white text-[#172033] overflow-hidden">
      <TopNav
        experimentTitle={activeExperiment.title}
        backend={engine.perf.backend}
        backendDetail={engine.perf.backendDetail}
        onOpenHelp={() => setModal('help')}
        onOpenDocs={() => setModal('docs')}
        onOpenSettings={() => setModal('settings')}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftNav active={navSection} onSelect={setNavSection} />

        <main className="flex-1 flex min-w-0 min-h-0 bg-[#F5F7FA] overflow-hidden">
          {navSection === 'simulation' && (
            <>
              <div className="flex-1 min-w-0 overflow-y-auto p-3 space-y-3">
                <SimulationCanvas
                  experimentTitle={activeExperiment.title}
                  experimentSummary={activeExperiment.summary}
                  config={engine.config}
                  viz={engine.viz}
                  setViz={engine.setViz}
                  isPlaying={engine.isPlaying}
                  setIsPlaying={engine.setIsPlaying}
                  zoom={engine.zoom}
                  setZoom={engine.setZoom}
                  pan={engine.pan}
                  setPan={engine.setPan}
                  extractionLine={engine.extractionLine}
                  setExtractionLine={engine.setExtractionLine}
                  probe={engine.probe}
                  metrics={engine.metrics}
                  diagnostics={engine.diagnostics}
                  fieldRange={engine.fieldRange}
                  perf={engine.perf}
                  fieldCanvasRef={engine.fieldCanvasRef}
                  overlayCanvasRef={engine.overlayCanvasRef}
                  onStepOnce={engine.stepOnce}
                  onReset={() => engine.resetSimulation()}
                  onSpeedToggle={() =>
                    engine.updateConfig((prev) => ({
                      ...prev,
                      numerical: {
                        ...prev.numerical,
                        speedMultiplier: prev.numerical.speedMultiplier === 1 ? 2 : 1,
                      },
                    }))
                  }
                  onProbeMove={engine.updateProbeAt}
                  onProbeLeave={engine.clearProbe}
                  onObstacleDrag={(centerX, centerY) =>
                    engine.updateConfig((prev) => ({
                      ...prev,
                      geometry: { ...prev.geometry, centerX, centerY },
                    }))
                  }
                  onAddCustomStroke={(stroke) =>
                    engine.updateConfig((prev) => ({
                      ...prev,
                      geometry: {
                        ...prev.geometry,
                        customStrokes: [...prev.geometry.customStrokes, stroke],
                      },
                    }))
                  }
                  onClearCustomStrokes={() =>
                    engine.updateConfig((prev) => ({
                      ...prev,
                      geometry: { ...prev.geometry, customStrokes: [] },
                    }))
                  }
                />

                <ResultsTabs
                  activeTab={bottomTab}
                  setActiveTab={setBottomTab}
                  config={engine.config}
                  experiment={activeExperiment}
                  metrics={engine.metrics}
                  telemetry={engine.telemetry}
                  profile={engine.profile}
                  extractionLine={engine.extractionLine}
                  highlightedRegion={engine.highlightedRegion}
                  onSelectRegion={engine.setHighlightedRegion}
                />
              </div>

              <ConfigPanel
                config={engine.config}
                diagnostics={engine.diagnostics}
                onChange={engine.updateConfig}
              />
            </>
          )}

          {navSection === 'experiments' && (
            <div className="flex-1 overflow-y-auto">
              <ExperimentsView
                activeExperimentId={activeExperiment.id}
                onSelectExperiment={handleSelectExperiment}
              />
            </div>
          )}

          {navSection === 'learning' && (
            <div className="flex-1 overflow-y-auto">
              <LearningLabView
                experiment={activeExperiment}
                onGoToSimulation={() => setNavSection('simulation')}
              />
            </div>
          )}

          {navSection === 'benchmarks' && (
            <div className="flex-1 overflow-y-auto">
              <BenchmarksView />
            </div>
          )}

          {navSection === 'saved' && (
            <div className="flex-1 overflow-y-auto">
              <SavedCasesView
                currentExperimentId={activeExperiment.id}
                currentConfig={engine.config}
                currentVizMode={engine.viz.mode}
                currentMetrics={engine.metrics}
                onRestoreCase={handleRestoreCase}
              />
            </div>
          )}
        </main>
      </div>

      <InfoModals
        modal={modal}
        onClose={() => setModal(null)}
        backend={engine.perf.backend}
        backendDetail={engine.perf.backendDetail}
        onSwitchBackend={engine.switchBackend}
      />
    </div>
  );
}

export default App;
