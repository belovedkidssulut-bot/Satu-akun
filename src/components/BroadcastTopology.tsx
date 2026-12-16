import { Radio } from 'lucide-react';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import { PlatformIcon } from './PlatformIcon';

interface BroadcastTopologyProps {
  accounts: ConnectedAccount[];
  selectedPlatforms: PlatformId[];
  publishing: boolean;
  onTogglePlatform: (platform: PlatformId) => void;
  onConnectAllSandbox: () => Promise<void>;
  onSelectAll?: () => void;
  onOpenAccountsHub?: () => void;
  connectingAll: boolean;
}

export function BroadcastTopology({
  accounts,
  selectedPlatforms,
  publishing,
  onTogglePlatform,
  onConnectAllSandbox,
  onSelectAll,
  onOpenAccountsHub,
  connectingAll,
}: BroadcastTopologyProps) {
  const accountMap = new Map<PlatformId, ConnectedAccount>();
  for (const acc of accounts) {
    accountMap.set(acc.platform, acc);
  }

  return (
    <section
      aria-label="Jalur siaran enam platform"
      className="bg-[#0B0F17] text-slate-100 rounded-2xl sm:rounded-xl border border-slate-800 p-4 sm:p-6 space-y-4 sm:space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs font-mono text-slate-400">
            <Radio className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>KONSOL SIARAN MULTI-KANAL</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-200">
              {accounts.length}/6 terhubung
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums text-slate-200">
              {selectedPlatforms.length} target aktif
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
            Satu Konten, Enam Kanal Terhubung Sekaligus
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Ketuk kanal di bawah untuk mengaktifkan atau melewati target publikasi. Setiap postingan dan media langsung tertaut ke akun masing-masing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
          {accounts.length < PLATFORM_ORDER.length ? (
            <button
              type="button"
              onClick={onConnectAllSandbox}
              disabled={connectingAll}
              className="min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {connectingAll
                ? 'Menghubungkan...'
                : 'Hubungkan Semua 6 Akun'}
            </button>
          ) : (
            selectedPlatforms.length < accounts.length &&
            onSelectAll && (
              <button
                type="button"
                onClick={onSelectAll}
                className="min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] transition-colors whitespace-nowrap"
              >
                Aktifkan Semua {accounts.length} Akun
              </button>
            )
          )}
          {onOpenAccountsHub && (
            <button
              type="button"
              onClick={onOpenAccountsHub}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl sm:rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Tautan Semua Media Sosial
            </button>
          )}
        </div>
      </div>

      <div className="relative pt-1 sm:pt-2">
        <div
          className="hidden md:block h-5 relative mx-10"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 1000 32"
            preserveAspectRatio="none"
            className="w-full h-full"
          >
            <line
              x1="83"
              y1="16"
              x2="917"
              y2="16"
              stroke={publishing ? '#F97316' : '#1E293B'}
              strokeWidth="2"
            />
            {[83, 250, 417, 583, 750, 917].map((x, idx) => {
              const p = PLATFORM_ORDER[idx];
              const active = selectedPlatforms.includes(p);
              return (
                <g key={p}>
                  <line
                    x1={x}
                    y1="16"
                    x2={x}
                    y2="32"
                    stroke={
                      publishing && active
                        ? '#F97316'
                        : active
                          ? '#475569'
                          : '#1E293B'
                    }
                    strokeWidth="2"
                  />
                  <circle
                    cx={x}
                    cy="16"
                    r="4"
                    fill={
                      publishing && active
                        ? '#F97316'
                        : active
                          ? '#E2E8F0'
                          : '#334155'
                    }
                  />
                </g>
              );
            })}
          </svg>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 sm:gap-2.5">
          {PLATFORM_ORDER.map((platform) => {
            const spec = PLATFORM_SPECS[platform];
            const account = accountMap.get(platform);
            const isSelected = selectedPlatforms.includes(platform);

            return (
              <button
                key={platform}
                type="button"
                onClick={() => onTogglePlatform(platform)}
                aria-pressed={account ? isSelected : undefined}
                aria-label={
                  account
                    ? `${isSelected ? 'Nonaktifkan' : 'Aktifkan'} siaran ke ${spec.name} (${account.handle})`
                    : `Hubungkan akun ${spec.name}`
                }
                className={`min-h-[44px] p-2.5 sm:p-3 rounded-xl sm:rounded-lg border text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#F97316] ${
                  !account
                    ? 'bg-[#111723] border-slate-800 opacity-80 hover:opacity-100 hover:border-slate-600'
                    : isSelected
                      ? 'bg-[#161E2E] border-slate-500 shadow-xs'
                      : 'bg-[#0F141F] border-slate-800/80 opacity-65 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
                  <span
                    className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: spec.brandColor }}
                  >
                    <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                  </span>
                  <span
                    className={`text-[11px] font-mono ${
                      !account
                        ? 'text-amber-400'
                        : isSelected
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {!account ? 'Tautkan' : isSelected ? 'Aktif' : 'Lewati'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-white truncate">
                  {spec.name}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                  {account ? account.handle : 'Belum terhubung'}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
