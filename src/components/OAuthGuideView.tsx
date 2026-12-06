import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useState } from 'react';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import type { PlatformOAuthConfigStatus } from '../types/social';
import { apiRequest } from '../utils/api';
import { PlatformIcon } from './PlatformIcon';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface OAuthGuideViewProps {
  appUrl: string;
  accounts: ConnectedAccount[];
  oauthStatuses: Record<PlatformId, PlatformOAuthConfigStatus>;
  isOnline: boolean;
  drive: GoogleDriveState;
}

interface DiagnosticResult {
  serverOk: boolean;
  swReady: boolean;
  connectedCount: number;
  checkedAt: string;
}

export function OAuthGuideView({
  appUrl,
  accounts,
  oauthStatuses,
  isOnline,
  drive,
}: OAuthGuideViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [diagnostic, setDiagnostic] = useState<DiagnosticResult | null>(null);
  const { isInstalled } = usePWAInstall();

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRunDiagnostic = async () => {
    setChecking(true);
    try {
      const health = await apiRequest<{ ok: boolean }>('/api/health');
      let swReady = false;
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        swReady = regs.length > 0 || Boolean(navigator.serviceWorker.controller);
      }
      setDiagnostic({
        serverOk: Boolean(health.ok),
        swReady,
        connectedCount: accounts.length,
        checkedAt: new Intl.DateTimeFormat('id-ID', {
          timeStyle: 'medium',
        }).format(new Date()),
      });
    } catch {
      setDiagnostic({
        serverOk: false,
        swReady: false,
        connectedCount: accounts.length,
        checkedAt: new Intl.DateTimeFormat('id-ID', {
          timeStyle: 'medium',
        }).format(new Date()),
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="bg-[#0B0F17] text-white border border-slate-800 rounded-2xl sm:rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <Smartphone className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>MODE APLIKASI HP (PWA)</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">Gratis 100% Tanpa Biaya</span>
          </div>
          <h2 className="font-display text-lg font-bold text-white">
            {isInstalled
              ? 'Aplikasi SatukanPost Berjalan di Layar Utama HP'
              : 'Pasang SatukanPost Sebagai Aplikasi di HP Anda'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Satu aplikasi terpadu untuk memposting teks, foto, dan video ke YouTube, Instagram, TikTok, Threads, X, dan Facebook sekaligus—tanpa biaya langganan, tanpa iklan, dan aman.
          </p>
        </div>

        <div className="shrink-0">
          {isInstalled ? (
            <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Terpasang di HP</span>
            </span>
          ) : (
            <PWAInstallButton variant="card" />
          )}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Kesiapan Sistem & Perlindungan Keamanan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Periksa seluruh komponen backend, penyimpanan media, layanan offline HP, dan koneksi 6 platform.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunDiagnostic}
            disabled={checking}
            className="min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{checking ? 'Memeriksa...' : 'Uji Kesiapan Sistem'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Lock className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
              <span>Token Tersimpan di Server</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Kredensial dan token OAuth hanya disimpan di server dan tidak pernah dikirim ke browser HP.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
              <span>Validasi Media & Tautan</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Berkas foto/video diperiksa tipe & batas ukurannya sebelum dikirim; URL berbahaya ditolak otomatis.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>Gratis Tanpa Biaya Layanan</span>
            </div>
            <p className="text-slate-600 leading-relaxed">
              Tanpa pihak ketiga berbayar—terhubung langsung ke akun kerja atau API resmi masing-masing platform.
            </p>
          </div>
        </div>

        {diagnostic && (
          <div
            role="status"
            className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Server Publikasi:{' '}
                <strong className={diagnostic.serverOk ? 'text-emerald-700' : 'text-red-700'}>
                  {diagnostic.serverOk ? 'Aktif & Siap' : 'Tidak Terjangkau'}
                </strong>
              </span>
              <span>
                Jaringan:{' '}
                <strong className={isOnline ? 'text-emerald-700' : 'text-amber-700'}>
                  {isOnline ? 'Online' : 'Offline'}
                </strong>
              </span>
              <span>
                Mode Aplikasi HP (SW):{' '}
                <strong className="text-slate-900">
                  {diagnostic.swReady ? 'Aktif' : 'Siap di Produksi'}
                </strong>
              </span>
              <span className="tabular-nums">
                Akun Terhubung:{' '}
                <strong className="text-slate-900">{diagnostic.connectedCount}/6</strong>
              </span>
              <span>
                Batas Unggah:{' '}
                <strong className="text-slate-900">Maks 1 GB</strong>
              </span>
              <span>
                Google Drive:{' '}
                <strong className={drive.connected ? 'text-emerald-700' : 'text-slate-700'}>
                  {drive.connected ? 'Terhubung' : 'Siap Dihubungkan'}
                </strong>
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              Diperiksa pukul {diagnostic.checkedAt}
            </span>
          </div>
        )}
      </section>

      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-5 space-y-2">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Konfigurasi OAuth 2.0 Produksi (6 Platform)
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Salin Redirect / Callback URL di bawah ini ke masing-masing portal pengembang gratis resmi, lalu masukkan Client ID & Client Secret ke menu Secrets aplikasi Anda. URL dasar aplikasi saat ini:{' '}
          <code className="font-mono text-slate-900 break-all">{appUrl}</code>
        </p>
      </div>

      {/* Mobile card list */}
      <div className="md:hidden space-y-3">
        {PLATFORM_ORDER.map((platform) => {
          const spec = PLATFORM_SPECS[platform];
          const status = oauthStatuses[platform];
          const callbackUrl =
            status?.callbackUrl || `${appUrl}/auth/callback/${platform}`;
          const isCopied = copiedKey === platform;

          return (
            <div
              key={platform}
              className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: spec.brandColor }}
                  >
                    <PlatformIcon platform={platform} className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {spec.name}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        status?.configured ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {status?.configured ? 'Terkonfigurasi' : 'Mode Sandbox Siap (OAuth Opsional)'}
                    </p>
                  </div>
                </div>
                <a
                  href={spec.developerPortalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#C83E1B] hover:underline font-medium whitespace-nowrap"
                >
                  <span>Portal</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="text-[11px] font-mono text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 space-y-0.5">
                <div>{spec.oauthEnvKeys[0]}</div>
                <div>{spec.oauthEnvKeys[1]}</div>
              </div>

              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-[11px] text-slate-800 bg-slate-100 px-2.5 py-2 rounded-lg truncate">
                  {callbackUrl}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(platform, callbackUrl)}
                  aria-label={`Salin Callback URL ${spec.name}`}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Platform</th>
                <th className="py-3 px-4">Status Server</th>
                <th className="py-3 px-4">Variabel Env (Secrets)</th>
                <th className="py-3 px-4">Callback URL Resmi</th>
                <th className="py-3 px-4 text-right">Portal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {PLATFORM_ORDER.map((platform) => {
                const spec = PLATFORM_SPECS[platform];
                const status = oauthStatuses[platform];
                const callbackUrl =
                  status?.callbackUrl || `${appUrl}/auth/callback/${platform}`;
                const isCopied = copiedKey === platform;

                return (
                  <tr key={platform} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: spec.brandColor }}
                        >
                          <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                        </span>
                        <span className="font-semibold text-slate-900">
                          {spec.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          status?.configured
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {status?.configured ? 'Terkonfigurasi' : 'Belum Diatur'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-700">
                      <div>{spec.oauthEnvKeys[0]}</div>
                      <div>{spec.oauthEnvKeys[1]}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2 max-w-md">
                        <code className="font-mono text-[11px] text-slate-800 bg-slate-100 px-2 py-1 rounded truncate">
                          {callbackUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(platform, callbackUrl)}
                          aria-label={`Salin Callback URL ${spec.name}`}
                          className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <a
                        href={spec.developerPortalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#C83E1B] hover:underline font-medium"
                      >
                        <span>Buka</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
