import { Check, CheckCircle2, Copy, ExternalLink, KeyRound, Link2, Lock, UserCheck, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  PLATFORM_SPECS,
  buildProfileUrl,
  isAccountLoggedIn,
  normalizeHandle,
  resolveAccountProfileUrl,
  validateAccountLoginInput,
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
  onStartOAuth: (platform: PlatformId) => Promise<{ opened: boolean; url: string }>;
  onSaveSandbox: (payload: {
    platform: PlatformId;
    handle: string;
    displayName: string;
    profileUrl: string;
    loginIdentifier?: string;
    password?: string;
    isEdit: boolean;
    forceSandboxMode?: boolean;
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
  const [activeTab, setActiveTab] = useState<'workspace' | 'oauth'>('workspace');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [oauthFallbackUrl, setOauthFallbackUrl] = useState<string | null>(null);

  const isOAuthConfigured = oauthStatus?.configured ?? false;
  const alreadyLoggedIn = isAccountLoggedIn(existingAccount);

  useEffect(() => {
    if (!platform) return;
    const spec = PLATFORM_SPECS[platform];
    const initialHandle = existingAccount?.handle ?? spec.defaultSandboxHandle;
    setLoginIdentifier(existingAccount?.loginIdentifier ?? '');
    setPassword('');
    setHandle(initialHandle);
    setDisplayName(existingAccount?.displayName ?? spec.defaultSandboxName);
    setProfileUrl(
      existingAccount?.profileUrl ?? buildProfileUrl(platform, initialHandle)
    );
    setActiveTab(isOAuthConfigured ? 'oauth' : 'workspace');
    setError(null);
    setCopiedCallback(false);
    setOauthFallbackUrl(null);
  }, [platform, existingAccount, isOAuthConfigured]);

  if (!platform) return null;

  const spec = PLATFORM_SPECS[platform];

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

  const handleHandleChange = (nextRawHandle: string) => {
    const prevAutoUrl = buildProfileUrl(platform, normalizeHandle(platform, handle));
    const shouldSyncUrl = !profileUrl.trim() || profileUrl.trim() === prevAutoUrl;
    setHandle(nextRawHandle);
    if (shouldSyncUrl) {
      const nextNorm = normalizeHandle(platform, nextRawHandle);
      setProfileUrl(buildProfileUrl(platform, nextNorm));
    }
  };

  const handleSandboxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const needsLoginCheck =
      !alreadyLoggedIn || Boolean(loginIdentifier.trim() && password.trim());
    let verifiedLoginId = existingAccount?.loginIdentifier;

    if (!alreadyLoggedIn || password.trim().length > 0) {
      const loginCheck = validateAccountLoginInput({
        loginIdentifier,
        password,
      });
      if (!loginCheck.valid) {
        setError(loginCheck.error);
        return;
      }
      verifiedLoginId = loginCheck.loginIdentifier;
    } else if (needsLoginCheck && !verifiedLoginId) {
      setError(`Silakan login akun ${spec.name} terlebih dahulu.`);
      return;
    }

    if (!handle.trim() && !displayName.trim()) {
      setError('Nama akun atau username/handle wajib diisi.');
      return;
    }

    const normalized = normalizeHandle(platform, handle.trim() || displayName.trim());
    const cleanDisplayName = displayName.trim() || normalized.replace(/^@+/, '');
    const resolvedUrl = resolveAccountProfileUrl(platform, normalized, profileUrl);
    if (!resolvedUrl.valid) {
      setError(resolvedUrl.error);
      return;
    }

    setSubmitting(true);
    try {
      await onSaveSandbox({
        platform,
        handle: normalized,
        displayName: cleanDisplayName,
        profileUrl: resolvedUrl.url,
        loginIdentifier: verifiedLoginId,
        password: password || undefined,
        isEdit: Boolean(existingAccount),
        forceSandboxMode: existingAccount?.connectionMode === 'oauth',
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
    setOauthFallbackUrl(null);
    setSubmitting(true);
    try {
      const res = await onStartOAuth(platform);
      if (!res.opened && res.url) {
        setOauthFallbackUrl(res.url);
      }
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
                {alreadyLoggedIn
                  ? `Kelola Akun ${spec.name}`
                  : `Login & Hubungkan ${spec.name}`}
              </h2>
              <p className="text-xs text-slate-500">
                Wajib login terlebih dahulu agar tautan {spec.name} tersambung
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

        <div className="px-5 sm:px-6 pt-4">
          <div
            role="tablist"
            aria-label={`Metode login ${spec.name}`}
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'workspace'}
              onClick={() => setActiveTab('workspace')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg sm:rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'workspace'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Login Akun {spec.name}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'oauth'}
              onClick={() => setActiveTab('oauth')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg sm:rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'oauth'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>OAuth API Resmi</span>
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5 max-h-[78vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {activeTab === 'workspace' ? (
            <form onSubmit={handleSandboxSubmit} className="space-y-4">
              {alreadyLoggedIn ? (
                <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Akun sudah login ({existingAccount?.loginIdentifier || existingAccount?.handle}) dan tersambung ke URL profil {spec.name}.
                  </span>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Masuk ke akun {spec.name} terlebih dahulu dengan email/username dan kata sandi agar tautan profil dapat terhubung dan menerima postingan.
                  </span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <label
                    htmlFor="account-login-identifier"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Email / Username / Nomor HP Login {spec.name}
                  </label>
                  <div className="relative">
                    <UserCheck
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="account-login-identifier"
                      type="text"
                      autoComplete="username"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder={`Email atau username ${spec.name} Anda`}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="account-login-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {alreadyLoggedIn
                      ? 'Kata Sandi Baru (Kosongkan jika tidak ganti login)'
                      : `Kata Sandi Akun ${spec.name}`}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="account-login-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        alreadyLoggedIn ? 'Opsional' : 'Minimal 4 karakter'
                      }
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                    />
                  </div>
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
                  value={handle}
                  onChange={(e) => handleHandleChange(e.target.value)}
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
                  type="text"
                  inputMode="url"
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
                    ? 'Memverifikasi Login...'
                    : alreadyLoggedIn
                      ? 'Simpan Perubahan'
                      : `Login & Hubungkan ${spec.name}`}
                </button>
              </div>
            </form>
          ) : (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-900">
                    Koneksi OAuth 2.0 Resmi
                  </span>
                </div>
                <span
                  className={`text-xs font-medium ${
                    isOAuthConfigured ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  {isOAuthConfigured ? 'Kredensial siap' : 'Opsional'}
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
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl sm:rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    Hubungkan via OAuth {spec.name}
                  </button>
                  {oauthFallbackUrl && (
                    <a
                      href={oauthFallbackUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full min-h-[42px] py-2 px-4 rounded-xl sm:rounded-lg border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 flex items-center justify-center gap-2"
                    >
                      <span>Buka Halaman Izin {spec.name} di Tab Baru</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-xs text-slate-600">
                  <p className="leading-relaxed">
                    Anda tetap dapat langsung memakai tab <strong className="text-slate-900">Hubungkan Akun</strong> tanpa kredensial API. Jika ingin mengaktifkan penerbitan API langsung ke {spec.name}, tambahkan variabel{' '}
                    <code className="font-mono text-slate-900">
                      {spec.oauthEnvKeys[0]}
                    </code>{' '}
                    dan{' '}
                    <code className="font-mono text-slate-900">
                      {spec.oauthEnvKeys[1]}
                    </code>{' '}
                    di panel Secrets dengan URL Callback berikut:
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
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <a
                      href={spec.developerPortalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#C83E1B] hover:underline font-medium"
                    >
                      <span>Buka portal pengembang {spec.name}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setActiveTab('workspace')}
                      className="text-xs font-semibold text-slate-900 underline"
                    >
                      Kembali ke Hubungkan Akun
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
