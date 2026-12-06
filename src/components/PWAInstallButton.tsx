import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'card'
      ? 'w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0'
      : variant === 'sidebar'
        ? 'w-full px-3 py-2 rounded-lg bg-slate-800/90 hover:bg-slate-800 text-slate-100 text-xs font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap'
        : 'min-h-[38px] px-3 py-1.5 rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={buttonClass}
        aria-label="Pasang aplikasi SatukanPost di HP"
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Pasang di HP</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full sm:max-w-md bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl shadow-xl overflow-hidden pb-safe">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden" />
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#0B0F17] text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="pwa-install-guide-title"
                    className="font-display text-sm font-bold text-slate-900"
                  >
                    Pasang SatukanPost di Layar Utama HP
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Gratis 100% · Tanpa toko aplikasi berbayar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan pasang aplikasi"
                className="min-w-[40px] min-h-[40px] rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
              {isIOS ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <p className="font-semibold text-slate-900">
                    Langkah di iPhone / iPad (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Ketuk ikon <strong>Bagikan (Share)</strong> di bilah bawah Safari.
                    </li>
                    <li>
                      Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                    </li>
                    <li>
                      Ketuk <strong>Tambah</strong>, aplikasi SatukanPost siap dipakai layar penuh seperti aplikasi asli.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <p className="font-semibold text-slate-900">
                      Android (Chrome / Edge / Samsung Internet):
                    </p>
                    <ol className="list-decimal list-inside space-y-1.5">
                      <li>
                        Ketuk menu <strong>titik tiga (⋮)</strong> di pojok kanan atas browser HP.
                      </li>
                      <li>
                        Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke Layar Utama</strong>.
                      </li>
                      <li>
                        Konfirmasi <strong>Instal</strong> untuk menjalankan SatukanPost sebagai aplikasi HP mandiri.
                      </li>
                    </ol>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <p className="font-semibold text-slate-900">
                      iPhone / iPad (Safari):
                    </p>
                    <p>
                      Ketuk ikon <strong>Bagikan (Share)</strong> lalu pilih <strong>Tambah ke Layar Utama</strong>.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
