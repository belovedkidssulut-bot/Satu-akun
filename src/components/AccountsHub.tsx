import { ExternalLink, HardDrive, Link2, LogOut, RefreshCw, SlidersHorizontal, Unlink } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  formatByteSize,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import type { PlatformOAuthConfigStatus } from '../types/social';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PlatformIcon } from './PlatformIcon';

interface AccountsHubProps {
  accounts: ConnectedAccount[];
  oauthStatuses: Record<PlatformId, PlatformOAuthConfigStatus>;
  drive: GoogleDriveState;
  onOpenConnectModal: (platform: PlatformId) => void;
  onConnectAllSandbox: (opts?: {
    brandName?: string;
    brandHandle?: string;
    overwrite?: boolean;
  }) => Promise<void>;
  onToggleAutoSelect: (platform: PlatformId, nextValue: boolean) => Promise<void>;
  onDisconnect: (platform: PlatformId) => Promise<void>;
  connectingAll: boolean;
}

export function AccountsHub({
  accounts,
  oauthStatuses,
  drive,
  onOpenConnectModal,
  onConnectAllSandbox,
  onToggleAutoSelect,
  onDisconnect,
  connectingAll,
}: AccountsHubProps) {
  const [showBulkForm, setShowBulkForm] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandHandle, setBrandHandle] = useState('');

  const [bulkError, setBulkError] = useState<string | null>(null);

  const accountMap = new Map<PlatformId, ConnectedAccount>();
  for (const acc of accounts) {
    accountMap.set(acc.platform, acc);
  }

  const handleBulkSync = async (e: FormEvent) => {
    e.preventDefault();
    setBulkError(null);
    if (!brandName.trim() && !brandHandle.trim()) {
      setBulkError('Isi minimal Nama Brand atau Username agar dapat diterapkan ke 6 akun.');
      return;
    }
    await onConnectAllSandbox({
      brandName: brandName.trim() || undefined,
      brandHandle: brandHandle.trim() || undefined,
      overwrite: true,
    });
    setShowBulkForm(false);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="bg-[#0B0F17] text-white border border-slate-800 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-white">
              Integrasi 6 Platform Media Sosial
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Pastikan seluruh kanal aktif agar setiap konten teks, foto, atau video yang Anda terbitkan otomatis tertaut ke profil YouTube, Instagram, TikTok, Threads, X, dan Facebook.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                void onConnectAllSandbox({
                  brandName: 'Higayon Studio',
                  brandHandle: '@higayon',
                  overwrite: true,
                })
              }
              disabled={connectingAll}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl sm:rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
              <span>{connectingAll ? 'Menyinkronkan...' : 'Sinkronkan @higayon (6 Akun)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBulkForm((v) => !v)}
              aria-expanded={showBulkForm}
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl sm:rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs font-medium hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Atur Username Custom</span>
            </button>

            {accounts.length < PLATFORM_ORDER.length && (
              <button
                type="button"
                onClick={() => void onConnectAllSandbox()}
                disabled={connectingAll}
                className="min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {connectingAll
                  ? 'Menghubungkan...'
                  : 'Hubungkan Semua 6 Akun'}
              </button>
            )}
          </div>
        </div>

        {showBulkForm && (
          <form
            onSubmit={handleBulkSync}
            className="pt-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label
                htmlFor="bulk-brand-name"
                className="block text-[11px] font-medium text-slate-300 mb-1"
              >
                Nama Brand / Channel
              </label>
              <input
                id="bulk-brand-name"
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Contoh: Toko Kreatif Nusantara"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div>
              <label
                htmlFor="bulk-brand-handle"
                className="block text-[11px] font-medium text-slate-300 mb-1"
              >
                Username / Handle Seragam
              </label>
              <input
                id="bulk-brand-handle"
                type="text"
                value={brandHandle}
                onChange={(e) => setBrandHandle(e.target.value)}
                placeholder="Contoh: @tokokreatif"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <button
              type="submit"
              disabled={connectingAll}
              className="min-h-[38px] px-4 py-2 rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {connectingAll ? 'Menyimpan...' : 'Terapkan & Hubungkan ke 6 Akun'}
            </button>
            {bulkError && (
              <p role="alert" className="sm:col-span-3 text-xs text-amber-300">
                {bulkError}
              </p>
            )}
          </form>
        )}
      </div>

      <section
        aria-label="Integrasi Google Drive 1 GB"
        className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <span className="w-10 h-10 rounded-lg bg-[#0B0F17] text-white flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5 text-[#F97316]" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Google Drive · Penyimpanan Media hingga 1 GB
              </h3>
              <span
                className={`text-xs font-mono font-medium ${
                  drive.connected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {drive.connected ? 'Terhubung' : 'Belum terhubung'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {drive.connected
                ? `Tersambung sebagai ${drive.profile?.emailAddress || drive.user?.email || 'Akun Google'}${
                    drive.profile?.quotaLimitBytes
                      ? ` · Penyimpanan ${formatByteSize(drive.profile.quotaUsedBytes ?? 0)} / ${formatByteSize(drive.profile.quotaLimitBytes)}`
                      : ''
                  }. Anda dapat memilih atau menyimpan foto & video hingga 1 GB.`
                : 'Masuk dengan Google untuk memilih foto/video hingga 1 GB langsung dari Google Drive dan mengarsipkan unggahan studio secara otomatis.'}
            </p>
            {drive.error && (
              <p className="text-xs text-red-600">{drive.error}</p>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {drive.connected ? (
            <button
              type="button"
              onClick={() => void drive.disconnect()}
              className="min-h-[42px] px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Keluar Google Drive</span>
            </button>
          ) : (
            <GoogleSignInButton
              onClick={() => void drive.connect()}
              loading={drive.connecting}
              label="Sign in with Google"
            />
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {PLATFORM_ORDER.map((platform) => {
          const spec = PLATFORM_SPECS[platform];
          const account = accountMap.get(platform);
          const oauthInfo = oauthStatuses[platform];

          return (
            <section
              key={platform}
              aria-label={`Koneksi akun ${spec.name}`}
              className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div
                className="h-1 w-full"
                style={{ backgroundColor: account ? spec.brandColor : '#E2E8F0' }}
              />
              <div className="p-5 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: spec.brandColor }}
                      >
                        <PlatformIcon platform={platform} className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-slate-900">
                          {spec.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {account
                            ? account.connectionMode === 'oauth'
                              ? 'Terhubung · OAuth Live'
                              : 'Terhubung · Siap Posting'
                            : 'Belum terhubung'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono font-medium whitespace-nowrap ${
                        account ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {account ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>

                  {account ? (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {account.displayName}
                        </p>
                        <a
                          href={account.profileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-mono text-[#C83E1B] hover:underline mt-0.5"
                        >
                          <span>{account.handle}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <label className="flex items-center justify-between pt-2 text-xs text-slate-600 cursor-pointer">
                        <span>Otomatis pilih saat posting</span>
                        <input
                          type="checkbox"
                          checked={account.autoSelectByDefault}
                          onChange={(e) =>
                            onToggleAutoSelect(platform, e.target.checked)
                          }
                          aria-label={`Otomatis pilih ${spec.name} saat posting`}
                          className="rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B]"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-500">
                      <p>
                        Batas teks:{' '}
                        <span className="font-mono text-slate-700 tabular-nums">
                          {spec.maxCaptionLength.toLocaleString('id-ID')} kar
                        </span>
                      </p>
                      <p>
                        OAuth server:{' '}
                        <span className="text-slate-700">
                          {oauthInfo?.configured
                            ? 'Siap digunakan'
                            : 'Belum diatur (Sandbox tersedia)'}
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {account ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenConnectModal(platform)}
                        className="flex-1 min-h-[44px] py-2 px-3 rounded-xl sm:rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Kelola {spec.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDisconnect(platform)}
                        aria-label={`Putuskan akun ${spec.name}`}
                        className="min-h-[44px] py-2 px-3 rounded-xl sm:rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Putuskan</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenConnectModal(platform)}
                      className="w-full min-h-[44px] py-2 px-3 rounded-xl sm:rounded-lg bg-[#0B0F17] text-white text-xs font-medium hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hubungkan {spec.name}</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
