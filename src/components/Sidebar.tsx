import { Link2, PenSquare, Share2, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { WorkspaceMetrics } from '../types/social';
import { PWAInstallButton } from './PWAInstallButton';

export type NavSection = 'studio' | 'accounts' | 'history' | 'oauth';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  metrics: WorkspaceMetrics;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof PenSquare;
}> = [
  { id: 'studio', label: 'Studio Posting', icon: PenSquare },
  { id: 'accounts', label: 'Akun Terhubung', icon: Share2 },
  { id: 'history', label: 'Riwayat & Tautan', icon: Link2 },
  { id: 'oauth', label: 'Sistem & OAuth', icon: ShieldCheck },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  metrics,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const navContent = (
    <div className="flex flex-col h-full bg-[#0B0F17] text-slate-200 border-r border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/90">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onSelectSection('studio');
            onCloseMobile();
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2.5"
        >
          <img
            src="/icon.svg"
            alt=""
            className="w-6 h-6 rounded-md shrink-0"
          />
          <span>SatukanPost</span>
        </a>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup menu navigasi"
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Navigasi utama">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F97316] ${
                isActive
                  ? 'bg-[#C83E1B] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {item.id === 'accounts' && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-white/90' : 'text-slate-400'
                  }`}
                >
                  {metrics.connectedCount}/{metrics.totalPlatforms}
                </span>
              )}
              {item.id === 'history' && metrics.totalPosts > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-white/90' : 'text-slate-400'
                  }`}
                >
                  {metrics.totalPosts}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/90 space-y-3">
        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Koneksi aktif</span>
          <span className="font-mono font-medium text-white tabular-nums">
            {metrics.connectedCount} / {metrics.totalPlatforms} platform
          </span>
        </div>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Tautan terbit</span>
          <span className="font-mono font-medium text-white tabular-nums">
            {metrics.successfulDeliveries}
          </span>
        </div>
        <div className="pt-3 border-t border-slate-800 flex items-center gap-3">
          {!avatarFailed ? (
            <img
              src="/src/assets/images/creator_workspace_avatar_1796472482928.jpg"
              alt="Foto profil pengelola workspace"
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-slate-800 text-white flex items-center justify-center text-xs font-semibold shrink-0">
              SP
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">
              Studio Kreator
            </p>
            <p className="text-xs text-slate-400 truncate">
              Gratis · 6 Kanal Terpadu
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[252px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[264px] max-w-[85vw] h-full z-10">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
