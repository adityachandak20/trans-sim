import {
  Activity,
  Bookmark,
  CheckCircle2,
  FlaskConical,
  GraduationCap,
} from 'lucide-react';
import type { NavSection } from '../../types/simulation';

interface LeftNavProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'simulation', label: 'Simulation', icon: Activity },
  { id: 'experiments', label: 'Experiments', icon: FlaskConical },
  { id: 'learning', label: 'Learning Lab', icon: GraduationCap },
  { id: 'benchmarks', label: 'Benchmarks', icon: CheckCircle2 },
  { id: 'saved', label: 'Saved Cases', icon: Bookmark },
];

export function LeftNav({ active, onSelect }: LeftNavProps) {
  return (
    <aside className="w-14 lg:w-44 shrink-0 border-r border-[#E5EAF1] bg-white flex flex-col py-3 px-2 gap-1 select-none">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onSelect(item.id)}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              isActive
                ? 'bg-[#155EEF]/8 text-[#155EEF]'
                : 'text-[#64748B] hover:text-[#172033] hover:bg-[#F5F7FA]'
            }`}
            title={item.label}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline truncate">{item.label}</span>
          </button>
        );
      })}
    </aside>
  );
}
