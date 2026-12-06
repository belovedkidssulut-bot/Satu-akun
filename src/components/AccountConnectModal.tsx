import { Check, Copy, ExternalLink, KeyRound, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  PLATFORM_SPECS,
  buildProfileUrl,
  normalizeHandle,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import type { PlatformOAuthConfigStatus } from '../types/social';
import { PlatformIcon } from './PlatformIcon';

interface AccountConnectModalProps {
  platform: PlatformId | null;
  existingAccount: ConnectedAccount | null;
  oauthStatus: PlatformOAuthConfigStatus | null;
  onClose: () => void;
  onStartOAuth: (platform: PlatformId) => Promise<void>;
  onSaveSandbox: (payload: {
    platform: PlatformId;
    handle: string;
    displayName: string;
    profileUrl: string;
    isEdit: boolean;
  }) => Promise<void>;
}

export function AccountConnectModal({
  platform,
  existingAccount,
  oauthStatus,
  onClose,
  onStartOAuth,
  onSaveSandbox,
}: AccountConnectModalProps) {
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  useEffect(() => {
    if (!platform) return;
    const spec = PLATFORM_SPECS[platform];
    setHandle(existingAccount?.handle ?? spec.defaultSandboxHandle);
    setDisplayName(existingAccount?.displayName ?? spec.defaultSandboxName);
    setProfileUrl(
      existingAccount?.profileUrl ??
        buildProfileUrl(platform, existingAccount?.handle ?? spec.defaultSandboxHandle)
    );
    setError(null);
    setCopiedCallback(false);
  }, [platform, existingAccount]);

  if (!platform) return null;

  const spec = PLATFORM_SPECS[platform];
  const isOAuthConfigured = oauthStatus?.configured ?? false;

  const handleCopyCallback = async () => {
    if (!oauthStatus?.callbackUrl) return;
    try {
      await navigator.clipboard.writeText(oauthStatus.callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // ignore clipboard errors in headless browsers
    }
  };

  const handleSandboxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!handle.trim() || !displayName.trim()) {
      setError('Nama akun dan username/handle wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const normalized = normalizeHandle(platform, handle);
      await onSaveSandbox({
        platform,
        handle: normalized,
        displayName: displayName.trim(),
        profileUrl: profileUrl.trim() || buildProfileUrl(platform, normalized),
        isEdit: Boolean(existingAccount),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan koneksi akun.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthClick = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await onStartOAuth(platform);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka jendela OAuth.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-xl shadow-xl overflow-hidden pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden" />
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: spec.brandColor }}
            >
              <PlatformIcon platform={platform} className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="connect-modal-title"
                className="font-display text-base font-semibold text-slate-900 truncate"
              >
                {existingAccount
                  ? `Kelola Akun ${spec.name}`
                  : `Hubungkan Akun ${spec.name}`}
              </h2>
              <p className="text-xs text-slate-500">
                Otorisasi OAuth resmi atau tautkan profil sandbox
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Tutup dialog ${spec.name}`}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-900">
                  Koneksi OAuth 2.0 Resmi
                </span>
              </div>
              <span
                className={`text-xs font-medium ${
                  isOAuthConfigured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {isOAuthConfigured ? 'Kredensial siap' : 'Perlu kredensial env'}
              </span>
            </div>

            {isOAuthConfigured ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Kredensial OAuth {spec.name} sudah aktif di server. Klik tombol di bawah untuk membuka halaman izin resmi {spec.name}.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleOAuthClick}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  Hubungkan via OAuth {spec.name}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-600">
                <p className="leading-relaxed">
                  Untuk menerbitkan langsung ke API publik {spec.name}, tambahkan variabel rahasia{' '}
                  <code className="font-mono text-slate-900">
                    {spec.oauthEnvKeys[0]}
                  </code>{' '}
                  dan{' '}
                  <code className="font-mono text-slate-900">
                    {spec.oauthEnvKeys[1]}
                  </code>{' '}
                  di panel Secrets, lalu daftarkan URL Callback berikut:
                </p>
                {oauthStatus?.callbackUrl && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      aria-label={`URL Callback OAuth ${spec.name}`}
                      value={oauthStatus.callbackUrl}
                      className="flex-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white font-mono text-xs text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={handleCopyCallback}
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedCallback ? (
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
                )}
                <a
                  href={spec.developerPortalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#C83E1B] hover:underline font-medium"
                >
                  <span>Buka portal pengembang {spec.name}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          <form onSubmit={handleSandboxSubmit} className="space-y-4">
            <div className="flex items-center justify-between border-t border-slate-200 pt-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {existingAccount
                    ? 'Perbarui Identitas Akun Terhubung'
                    : 'Hubungkan Akun Kerja (Mode Sandbox)'}
                </h3>
                <p className="text-xs text-slate-500">
                  Tautkan username & URL profil agar setiap posting langsung terhubung ke akun ini.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="account-display-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Nama Akun / Channel / Halaman
              </label>
              <input
                id="account-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={spec.defaultSandboxName}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
              />
            </div>

            <div>
              <label
                htmlFor="account-handle"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Username / Handle {spec.name}
              </label>
              <input
                id="account-handle"
                type="text"
                required
                value={handle}
                onChange={(e) => {
                  const val = e.target.value;
                  setHandle(val);
                  if (!existingAccount) {
                    const norm = normalizeHandle(platform, val);
                    setProfileUrl(buildProfileUrl(platform, norm));
                  }
                }}
                placeholder={spec.defaultSandboxHandle}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#C83E1B]"
              />
            </div>

            <div>
              <label
                htmlFor="account-profile-url"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                URL Profil {spec.name}
              </label>
              <input
                id="account-profile-url"
                type="url"
                value={profileUrl}
                onChange={(e) => setProfileUrl(e.target.value)}
                placeholder={buildProfileUrl(platform, spec.defaultSandboxHandle)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#C83E1B]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-sm font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {submitting
                  ? 'Menyimpan...'
                  : existingAccount
                    ? 'Simpan Perubahan'
                    : `Hubungkan ${spec.name}`}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
