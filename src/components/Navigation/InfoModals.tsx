import { X } from 'lucide-react';
import type { BackendType } from '../../types/simulation';

interface InfoModalProps {
  modal: 'help' | 'docs' | 'settings' | null;
  onClose: () => void;
  backend: BackendType;
  backendDetail: string;
  onSwitchBackend: (b: BackendType) => void;
}

export function InfoModals({
  modal,
  onClose,
  backend,
  backendDetail,
  onSwitchBackend,
}: InfoModalProps) {
  if (!modal) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#172033]/35 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-[#E5EAF1] rounded-lg shadow-lg max-w-lg w-full overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5EAF1] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#172033]">
            {modal === 'help'
              ? 'TRANS-SIM Quick Help'
              : modal === 'docs'
                ? 'Numerical Methods & Documentation'
                : 'Engine & Backend Settings'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#64748B] hover:text-[#172033] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 text-xs text-[#172033] space-y-3 leading-relaxed">
          {modal === 'help' && (
            <>
              <p>
                <strong>Hover Probe:</strong> Move your cursor over any point in the
                simulation domain to inspect interpolated physical velocity, pressure,
                vorticity, temperature, and surface heat flux.
              </p>
              <p>
                <strong>Interactive Geometry:</strong> Drag the Rock, Cylinder, or
                Airfoil directly on the canvas to update its computational mask in
                real time. Select <em>Custom</em> in Geometry &amp; Boundaries to draw
                or erase arbitrary obstacles.
              </p>
              <p>
                <strong>Zoom &amp; Pan:</strong> Scroll to zoom in/out; hold{' '}
                <code className="font-mono-num bg-[#F5F7FA] px-1 rounded">Shift</code>{' '}
                and drag (or middle-click drag) to pan.
              </p>
            </>
          )}

          {modal === 'docs' && (
            <>
              <p>
                <strong>Fluid Solver:</strong> 2D D2Q9 Lattice Boltzmann Method (LBM)
                with BGK + Smagorinsky subgrid relaxation, Guo body-force coupling,
                half-way bounce-back on solid obstacles, and Zou-He inlet/outlet
                boundary conditions.
              </p>
              <p>
                <strong>Thermal Solver:</strong> Coupled finite-difference
                advection-diffusion solver consuming the live LBM velocity field with
                automatic CFL subcycling, isothermal obstacle boundaries, and
                adiabatic channel walls.
              </p>
              <p>
                <strong>Unit Scaling:</strong> Physical SI units are mapped to
                low-Mach lattice units (Ma &lt; 0.25) so that Reynolds, Prandtl, and
                Nusselt numbers remain physically consistent.
              </p>
            </>
          )}

          {modal === 'settings' && (
            <>
              <div className="p-3 rounded bg-[#F5F7FA] border border-[#E5EAF1]">
                <div className="text-[11px] text-[#64748B]">Active Backend</div>
                <div className="font-mono-num font-semibold text-[#172033] mt-0.5">
                  {backendDetail}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-[#64748B] mb-1.5">
                  Select Computational Backend
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      onSwitchBackend('webgpu');
                      onClose();
                    }}
                    className={`py-2 px-3 rounded border text-xs font-medium cursor-pointer ${
                      backend === 'webgpu'
                        ? 'border-[#155EEF] bg-[#155EEF]/8 text-[#155EEF]'
                        : 'border-[#E5EAF1] text-[#172033]'
                    }`}
                  >
                    WebGPU (WGSL)
                  </button>
                  <button
                    onClick={() => {
                      onSwitchBackend('cpu');
                      onClose();
                    }}
                    className={`py-2 px-3 rounded border text-xs font-medium cursor-pointer ${
                      backend === 'cpu'
                        ? 'border-[#155EEF] bg-[#155EEF]/8 text-[#155EEF]'
                        : 'border-[#E5EAF1] text-[#172033]'
                    }`}
                  >
                    CPU Fallback
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
