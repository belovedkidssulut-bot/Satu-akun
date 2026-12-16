import { Check, Copy, ExternalLink, Link2, X } from 'lucide-react';
import { useState } from 'react';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildUnifiedHubUrl,
  type ConnectedAccount,
  type PlatformId,
  type UnifiedSocialHub,
} from '../shared/socialLogic';
import { PlatformIcon } from './PlatformIcon';

interface UnifiedHubModalProps {
  open: boolean;
  appUrl: string;
  accounts: ConnectedAccount[];
  unifiedHub?: UnifiedSocialHub;
  onClose: () => void;
  onEditLinks: () => void;
}

export function UnifiedHubModal({
  open,
  appUrl,
  accounts,
  unifiedHub,
  onClose,
  onEditLinks,
}: UnifiedHubModalProps) {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const accountMap = new Map<PlatformId, ConnectedAccount>();
  for (const acc of accounts) {
    accountMap.set(acc.platform, acc);
  }

  const masterName = unifiedHub?.masterName || 'Higayon Studio';
  const hubUrl = buildUnifiedHubUrl(
    appUrl || (typeof window !== 'undefined' ? window.location.origin : ''),
    unifiedHub?.slug || 'higayon'
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(hubUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-hub-title"
    >
      <div className="w-full sm:max-w-lg bg-[#0B0F17] text-white border border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden pb-safe">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#C83E1B] text-white flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="unified-hub-title"
                className="font-display text-base font-bold text-white truncate"
              >
                {masterName} · 1 Tautan Semua Medsos
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {accounts.length}/6 kanal terhubung dalam satu tautan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kartu 1 tautan"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-slate-200 truncate">{hubUrl}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin Link</span>
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            {PLATFORM_ORDER.map((platform) => {
              const spec = PLATFORM_SPECS[platform];
              const acc = accountMap.get(platform);
              return (
                <div
                  key={platform}
                  className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: spec.brandColor }}
                    >
                      <PlatformIcon platform={platform} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {spec.name}{' '}
                        <span className="font-mono text-slate-400">
                          {acc?.handle || spec.defaultSandboxHandle}
                        </span>
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {acc?.profileUrl || 'Belum ditautkan'}
                      </p>
                    </div>
                  </div>
                  {acc ? (
                    <a
                      href={acc.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Buka</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-[11px] font-mono text-amber-400 shrink-0">
                      Kosong
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditLinks();
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl sm:rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Ubah 6 Alamat
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516]"
            >
              Tutup &amp; Lanjutkan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
