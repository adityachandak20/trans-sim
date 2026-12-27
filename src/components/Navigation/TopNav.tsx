import { BookOpen, Cpu, HelpCircle, Settings, Zap } from 'lucide-react';
import type { BackendType } from '../../types/simulation';

interface TopNavProps {
  experimentTitle: string;
  backend: BackendType;
  backendDetail: string;
  onOpenHelp: () => void;
  onOpenDocs: () => void;
  onOpenSettings: () => void;
}

export function TopNav({
  experimentTitle,
  backend,
  backendDetail,
  onOpenHelp,
  onOpenDocs,
  onOpenSettings,
}: TopNavProps) {
  return (
    <header className="h-12 shrink-0 border-b border-[#E5EAF1] bg-white px-4 flex items-center justify-between select-none">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-[#155EEF] flex items-center justify-center text-white font-semibold text-xs tracking-tight">
            TS
          </div>
          <span className="font-semibold text-sm tracking-tight text-[#172033]">
            TRANS-SIM
          </span>
        </div>

        <span className="text-[#E5EAF1]">/</span>

        <span className="text-xs font-medium text-[#64748B] truncate max-w-[360px]">
          {experimentTitle}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <div
          title={backendDetail}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
            backend === 'webgpu'
              ? 'bg-[#16A34A]/8 text-[#16A34A] border-[#16A34A]/25'
              : 'bg-[#0891B2]/8 text-[#0891B2] border-[#0891B2]/25'
          }`}
        >
          {backend === 'webgpu' ? (
            <Zap className="w-3 h-3" />
          ) : (
            <Cpu className="w-3 h-3" />
          )}
          <span>{backend === 'webgpu' ? 'WebGPU Active' : 'CPU Fallback'}</span>
        </div>

        <div className="h-4 w-px bg-[#E5EAF1] mx-1" />

        <button
          onClick={onOpenDocs}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] transition-colors cursor-pointer"
          title="Documentation"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Docs</span>
        </button>

        <button
          onClick={onOpenHelp}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] transition-colors cursor-pointer"
          title="Help"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Help</span>
        </button>

        <button
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA] transition-colors cursor-pointer"
          title="Backend & Engine Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
