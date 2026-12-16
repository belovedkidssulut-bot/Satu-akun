import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HardDrive,
  Link2,
  LogOut,
  RefreshCw,
  Sparkles,
  Unlink,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildProfileUrl,
  buildUnifiedHubUrl,
  formatByteSize,
  normalizeHandle,
  parseAndLinkSocialAddresses,
  type ConnectedAccount,
  type PlatformId,
  type UnifiedSocialHub,
} from '../shared/socialLogic';
import type { PlatformOAuthConfigStatus } from '../types/social';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PlatformIcon } from './PlatformIcon';

interface AccountsHubProps {
  appUrl: string;
  accounts: ConnectedAccount[];
  unifiedHub?: UnifiedSocialHub;
  oauthStatuses: Record<PlatformId, PlatformOAuthConfigStatus>;
  drive: GoogleDriveState;
  onOpenConnectModal: (platform: PlatformId) => void;
  onLinkSocialBundle: (payload: {
    masterName: string;
    addresses: Record<PlatformId, string>;
  }) => Promise<void>;
  onConnectAllSandbox: (opts?: {
    brandName?: string;
    brandHandle?: string;
    overwrite?: boolean;
  }) => Promise<void>;
  onToggleAutoSelect: (platform: PlatformId, nextValue: boolean) => Promise<void>;
  onDisconnect: (platform: PlatformId) => Promise<void>;
  onOpenHubPreview: () => void;
  connectingAll: boolean;
}

function buildInitialAddressMap(
  accounts: ConnectedAccount[]
): Record<PlatformId, string> {
  const byPlatform = new Map(accounts.map((a) => [a.platform, a]));
  const result = {} as Record<PlatformId, string>;
  for (const platform of PLATFORM_ORDER) {
    const existing = byPlatform.get(platform);
    result[platform] =
      existing?.profileUrl ||
      buildProfileUrl(platform, PLATFORM_SPECS[platform].defaultSandboxHandle);
  }
  return result;
}

export function AccountsHub({
  appUrl,
  accounts,
  unifiedHub,
  oauthStatuses,
  drive,
  onOpenConnectModal,
  onLinkSocialBundle,
  onConnectAllSandbox,
  onToggleAutoSelect,
  onDisconnect,
  onOpenHubPreview,
  connectingAll,
}: AccountsHubProps) {
  const [masterName, setMasterName] = useState(
    unifiedHub?.masterName || 'Higayon Studio'
  );
  const [quickHandle, setQuickHandle] = useState('@higayon');
  const [addresses, setAddresses] = useState<Record<PlatformId, string>>(() =>
    buildInitialAddressMap(accounts)
  );
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [bundleSavedNotice, setBundleSavedNotice] = useState<string | null>(null);
  const [copiedHubUrl, setCopiedHubUrl] = useState(false);

  useEffect(() => {
    setAddresses(buildInitialAddressMap(accounts));
  }, [accounts]);

  useEffect(() => {
    if (unifiedHub?.masterName) {
      setMasterName(unifiedHub.masterName);
    }
  }, [unifiedHub?.masterName]);

  const accountMap = new Map<PlatformId, ConnectedAccount>();
  for (const acc of accounts) {
    accountMap.set(acc.platform, acc);
  }

  const currentHubUrl = buildUnifiedHubUrl(
    appUrl || (typeof window !== 'undefined' ? window.location.origin : ''),
    unifiedHub?.slug || 'higayon'
  );

  const handleApplyQuickHandle = () => {
    setBundleError(null);
    const seed = quickHandle.trim() || '@higayon';
    const next = {} as Record<PlatformId, string>;
    for (const platform of PLATFORM_ORDER) {
      const normalized = normalizeHandle(platform, seed);
      next[platform] = buildProfileUrl(platform, normalized);
    }
    setAddresses(next);
  };

  const handleBundleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBundleError(null);
    setBundleSavedNotice(null);

    const check = parseAndLinkSocialAddresses(addresses, { masterName });
    if (!check.valid) {
      setBundleError(check.firstError);
      return;
    }

    try {
      await onLinkSocialBundle({
        masterName: check.masterName,
        addresses,
      });
      setBundleSavedNotice(
        `Berhasil menautkan 6 alamat media sosial menjadi 1 tautan terpadu (${check.masterName}).`
      );
    } catch (err) {
      setBundleError(
        err instanceof Error
          ? err.message
          : 'Gagal menautkan keenam alamat media sosial.'
      );
    }
  };

  const handleCopyHubUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentHubUrl);
      setCopiedHubUrl(true);
      setTimeout(() => setCopiedHubUrl(false), 2000);
    } catch {
      // ignore clipboard errors in headless browsers
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <section
        aria-label="Masukkan 6 alamat media sosial dan tautkan menjadi 1"
        className="bg-[#0B0F17] text-white border border-slate-800 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#F97316]">
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>TAUTKAN 6 ALAMAT JADI 1 · {accounts.length}/6 AKTIF</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              Masukkan Alamat YouTube, Instagram, TikTok, Threads, X &amp; Facebook
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Tempel URL profil atau @username untuk keenam platform di bawah lalu klik Tautkan Menjadi 1. Semua akun akan langsung terhubung ke satu tautan terpadu dan siap untuk sekali posting &amp; sekali upload.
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
              className="min-h-[42px] px-3.5 py-2 rounded-xl sm:rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
              <span>{connectingAll ? 'Menyinkronkan...' : 'Reset ke @higayon'}</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleBundleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label
                htmlFor="unified-master-name"
                className="block text-[11px] font-medium text-slate-300 mb-1"
              >
                Nama Profil / Brand Gabungan (1 Tautan)
              </label>
              <input
                id="unified-master-name"
                type="text"
                value={masterName}
                onChange={(e) => setMasterName(e.target.value)}
                placeholder="Contoh: Higayon Studio"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div className="md:col-span-4">
              <label
                htmlFor="quick-fill-handle"
                className="block text-[11px] font-medium text-slate-300 mb-1"
              >
                Isi Cepat dari 1 Username (Opsional)
              </label>
              <input
                id="quick-fill-handle"
                type="text"
                value={quickHandle}
                onChange={(e) => setQuickHandle(e.target.value)}
                placeholder="@username"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F97316]"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="button"
                onClick={handleApplyQuickHandle}
                className="w-full min-h-[38px] px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
                <span>Isi ke 6 Alamat</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PLATFORM_ORDER.map((platform) => {
              const spec = PLATFORM_SPECS[platform];
              const inputId = `social-address-${platform}`;
              return (
                <div
                  key={platform}
                  className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-1.5"
                >
                  <label
                    htmlFor={inputId}
                    className="flex items-center justify-between gap-2 text-xs font-semibold text-white"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: spec.brandColor }}
                      >
                        <PlatformIcon platform={platform} className="w-3 h-3" />
                      </span>
                      <span>Alamat {spec.name}</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {accountMap.get(platform)?.handle || spec.defaultSandboxHandle}
                    </span>
                  </label>
                  <input
                    id={inputId}
                    type="text"
                    inputMode="url"
                    value={addresses[platform]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAddresses((prev) => ({ ...prev, [platform]: val }));
                    }}
                    placeholder={buildProfileUrl(platform, spec.defaultSandboxHandle)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F97316]"
                  />
                </div>
              );
            })}
          </div>

          {bundleError && (
            <p role="alert" className="text-xs text-amber-300 font-medium">
              {bundleError}
            </p>
          )}

          {bundleSavedNotice && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-700/70 text-xs text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{bundleSavedNotice}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={connectingAll}
              className="min-h-[46px] px-5 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs sm:text-sm font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>
                {connectingAll
                  ? 'Menautkan 6 Akun...'
                  : 'Tautkan Semua 6 Alamat Menjadi 1'}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 min-w-0">
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                1 Tautan:
              </span>
              <span className="text-xs font-mono text-slate-100 truncate max-w-[260px]">
                {currentHubUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyHubUrl}
                className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-white inline-flex items-center gap-1 shrink-0"
              >
                {copiedHubUrl ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    <span>Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Salin</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenHubPreview}
                className="px-2.5 py-1 rounded-md bg-white text-slate-900 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                <span>Lihat Kartu 1 Tautan</span>
              </button>
            </div>
          </div>
        </form>
      </section>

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
                          className="inline-flex items-center gap-1 text-xs font-mono text-[#C83E1B] hover:underline mt-0.5 break-all"
                        >
                          <span className="truncate max-w-[230px]">{account.profileUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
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
