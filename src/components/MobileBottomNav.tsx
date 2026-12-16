import { Clapperboard, Link2, PenSquare, Share2, ShieldCheck } from 'lucide-react';
import type { WorkspaceMetrics } from '../types/social';
import type { NavSection } from './Sidebar';

interface MobileBottomNavProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  metrics: WorkspaceMetrics;
}

const MOBILE_TABS: Array<{
  id: NavSection;
  label: string;
  icon: typeof PenSquare;
}> = [
  { id: 'studio', label: 'Posting', icon: PenSquare },
  { id: 'templates', label: 'Template', icon: Clapperboard },
  { id: 'accounts', label: 'Akun', icon: Share2 },
  { id: 'history', label: 'Riwayat', icon: Link2 },
  { id: 'oauth', label: 'Sistem', icon: ShieldCheck },
];

export function MobileBottomNav({
  activeSection,
  onSelectSection,
  metrics,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigasi aplikasi HP"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
    >
      <div className="grid grid-cols-5 h-14 items-center">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSection === tab.id;
          const countLabel =
            tab.id === 'accounts'
              ? `${metrics.connectedCount}/${metrics.totalPlatforms}`
              : tab.id === 'history' && metrics.totalPosts > 0
                ? String(metrics.totalPosts)
                : null;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSection(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-[#C83E1B] ${
                isActive
                  ? 'text-[#C83E1B]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-8 h-0.5 bg-[#C83E1B] rounded-b-full"
                />
              )}
              <div className="relative flex items-center justify-center">
                <Icon
                  className="w-5 h-5"
                  strokeWidth={isActive ? 2.3 : 1.8}
                  aria-hidden="true"
                />
              </div>
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                {tab.label}
                {countLabel ? (
                  <span className="font-mono font-normal opacity-80 ml-1 tabular-nums">
                    {countLabel}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
