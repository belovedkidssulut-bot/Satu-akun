import { CheckCircle2, KeyRound, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  isAccountLoggedIn,
  validateAccountLoginInput,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import type { PlatformOAuthConfigStatus } from '../types/social';
import { PlatformIcon } from './PlatformIcon';

interface BatchLoginModalProps {
  open: boolean;
  accounts: ConnectedAccount[];
  oauthStatuses?: Record<PlatformId, PlatformOAuthConfigStatus>;
  initialMasterName?: string;
  initialAddresses?: Partial<Record<PlatformId, string>> | null;
  onClose: () => void;
  onStartOAuth?: (platform: PlatformId) => Promise<{ opened: boolean; url: string }>;
  onSubmitLoginAll: (payload: {
    loginIdentifier: string;
    password: string;
    masterName: string;
    brandHandle: string;
    addresses?: Partial<Record<PlatformId, string>>;
  }) => Promise<void>;
}

export function BatchLoginModal({
  open,
  accounts,
  oauthStatuses,
  initialMasterName,
  initialAddresses,
  onClose,
  onStartOAuth,
  onSubmitLoginAll,
}: BatchLoginModalProps) {
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [masterName, setMasterName] = useState(initialMasterName || 'Higayon Studio');
  const [brandHandle, setBrandHandle] = useState('@higayon');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMasterName(initialMasterName || 'Higayon Studio');
    setError(null);
    setPassword('');
    const loggedSample = accounts.find((a) => isAccountLoggedIn(a) && a.loginIdentifier);
    if (loggedSample?.loginIdentifier && !loginIdentifier) {
      setLoginIdentifier(loggedSample.loginIdentifier);
    }
  }, [open, initialMasterName, accounts, loginIdentifier]);

  if (!open) return null;

  const accountMap = new Map(accounts.map((a) => [a.platform, a]));
  const configuredOAuthPlatforms = PLATFORM_ORDER.filter(
    (p) => oauthStatuses?.[p]?.configured
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const check = validateAccountLoginInput({ loginIdentifier, password });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitLoginAll({
        loginIdentifier: check.loginIdentifier,
        password,
        masterName: masterName.trim() || 'Higayon Studio',
        brandHandle: brandHandle.trim() || '@higayon',
        addresses: initialAddresses ?? undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal melakukan login akun media sosial.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-login-title"
    >
      <div className="w-full sm:max-w-lg bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden pb-safe">
        <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden" />

        <div className="px-5 sm:px-6 py-4 bg-[#0B0F17] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#C83E1B] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="batch-login-title"
                className="font-display text-base font-bold text-white truncate"
              >
                Login Semua Akun Media Sosial (6 Kanal)
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Semua platform wajib login terlebih dahulu agar tersambung dengan tautannya
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog login media sosial"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {PLATFORM_ORDER.map((platform) => {
              const spec = PLATFORM_SPECS[platform];
              const logged = isAccountLoggedIn(accountMap.get(platform));
              return (
                <div
                  key={platform}
                  className={`p-2 rounded-lg border text-center space-y-1 ${
                    logged
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-amber-200 bg-amber-50/70'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-md mx-auto flex items-center justify-center text-white"
                    style={{ backgroundColor: spec.brandColor }}
                  >
                    <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                  </span>
                  <p className="text-[11px] font-semibold text-slate-900 truncate">
                    {spec.name}
                  </p>
                  <p
                    className={`text-[10px] font-mono ${
                      logged ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {logged ? 'Login OK' : 'Wajib Login'}
                  </p>
                </div>
              );
            })}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
            >
              {error}
            </div>
          )}

          {initialAddresses && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Setelah verifikasi login berhasil, keenam alamat media sosial yang Anda masukkan langsung ditautkan menjadi 1 tautan terpadu.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="batch-login-identifier"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Email / Username / Nomor HP Login Akun
              </label>
              <div className="relative">
                <UserCheck
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="batch-login-identifier"
                  type="text"
                  autoComplete="username"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="Contoh: admin@higayon.id atau @higayon"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="batch-login-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kata Sandi Verifikasi Akun
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="batch-login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            </div>

            {!initialAddresses && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label
                    htmlFor="batch-login-master-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nama Brand / Studio
                  </label>
                  <input
                    id="batch-login-master-name"
                    type="text"
                    value={masterName}
                    onChange={(e) => setMasterName(e.target.value)}
                    placeholder="Higayon Studio"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="batch-login-handle"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Handle Utama
                  </label>
                  <input
                    id="batch-login-handle"
                    type="text"
                    value={brandHandle}
                    onChange={(e) => setBrandHandle(e.target.value)}
                    placeholder="@higayon"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                  />
                </div>
              </div>
            )}

            {configuredOAuthPlatforms.length > 0 && onStartOAuth && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <KeyRound className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
                  <span>Login OAuth API Resmi Tersedia:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {configuredOAuthPlatforms.map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => void onStartOAuth(plat)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5"
                    >
                      <PlatformIcon platform={plat} className="w-3.5 h-3.5" />
                      <span>OAuth {PLATFORM_SPECS[plat].name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] px-5 py-2 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs sm:text-sm font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {submitting
                  ? 'Memverifikasi & Menyambungkan...'
                  : initialAddresses
                    ? 'Login & Tautkan 6 Alamat'
                    : 'Login & Hubungkan 6 Akun'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
