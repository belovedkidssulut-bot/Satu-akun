import {
  AlertCircle,
  Check,
  ExternalLink,
  Film,
  HardDrive,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import {
  deleteGoogleDriveFile,
  importMediaFromGoogleDrive,
  listGoogleDriveMediaFiles,
  type GoogleDriveMediaItem,
} from '../services/googleDriveApi';
import {
  MAX_MEDIA_BYTES,
  formatByteSize,
  type DriveMediaLink,
} from '../shared/socialLogic';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDriveModalProps {
  open: boolean;
  drive: GoogleDriveState;
  onClose: () => void;
  onMediaImported: (payload: {
    mediaUrl: string;
    mediaType: 'image' | 'video';
    byteSize: number;
    driveMedia: DriveMediaLink;
  }) => void;
}

export function GoogleDriveModal({
  open,
  drive,
  onClose,
  onMediaImported,
}: GoogleDriveModalProps) {
  const [files, setFiles] = useState<GoogleDriveMediaItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [importingId, setImportingId] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState<GoogleDriveMediaItem | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (query = '') => {
      if (!drive.accessToken) return;
      setLoadingFiles(true);
      setModalError(null);
      try {
        const list = await listGoogleDriveMediaFiles(drive.accessToken, query);
        setFiles(list);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuat media dari Google Drive.';
        setModalError(msg);
        if (msg.includes('berakhir')) {
          drive.handleTokenExpired();
        }
      } finally {
        setLoadingFiles(false);
      }
    },
    [drive]
  );

  useEffect(() => {
    if (open && drive.accessToken) {
      void loadFiles(searchQuery);
    }
  }, [open, drive.accessToken, loadFiles, searchQuery]);

  if (!open) return null;

  const handleImport = async (item: GoogleDriveMediaItem) => {
    if (!drive.accessToken) return;
    if (item.sizeBytes > MAX_MEDIA_BYTES) {
      setModalError('Ukuran berkas melebihi batas maksimal 1 GB.');
      return;
    }
    setImportingId(item.id);
    setModalError(null);
    try {
      const imported = await importMediaFromGoogleDrive(drive.accessToken, item.id);
      onMediaImported(imported);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengambil media dari Google Drive.';
      setModalError(msg);
      if (msg.includes('berakhir')) {
        drive.handleTokenExpired();
      }
    } finally {
      setImportingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || !drive.accessToken) return;
    setDeletingBusy(true);
    setModalError(null);
    try {
      await deleteGoogleDriveFile(drive.accessToken, deletingItem.id);
      setFiles((prev) => prev.filter((f) => f.id !== deletingItem.id));
      setDeletingItem(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menghapus berkas dari Google Drive.';
      setModalError(msg);
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-modal-title"
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#0B0F17] text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-[#F97316]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="drive-modal-title"
                className="font-display text-sm sm:text-base font-semibold truncate"
              >
                Pustaka Media Google Drive (Maks 1 GB)
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {drive.connected && drive.profile
                  ? `${drive.profile.emailAddress} · Terhubung langsung`
                  : 'Pilih foto atau video hingga 1 GB langsung dari Google Drive'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela Google Drive"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {(modalError || drive.error) && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{modalError || drive.error}</span>
            </div>
          )}

          {!drive.connected ? (
            <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-slate-50 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto">
                <HardDrive className="w-6 h-6 text-[#C83E1B]" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Hubungkan Google Drive Anda
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Masuk dengan akun Google untuk menelusuri foto atau video hingga 1 GB di Google Drive Anda serta menyimpan arsip media postingan ke folder SatukanPost Media.
                </p>
              </div>
              <div className="flex justify-center">
                <GoogleSignInButton
                  onClick={() => void drive.connect()}
                  loading={drive.connecting}
                  label="Sign in with Google"
                />
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {drive.profile?.displayName || drive.user?.displayName || 'Akun Google'}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono truncate">
                    {drive.profile?.emailAddress || drive.user?.email || ''}
                    {drive.profile?.quotaLimitBytes
                      ? ` · Terpakai ${formatByteSize(drive.profile.quotaUsedBytes ?? 0)} / ${formatByteSize(drive.profile.quotaLimitBytes)}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void drive.disconnect()}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Keluar Drive</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Cari foto atau video di Google Drive"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama berkas foto atau video di Google Drive..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadFiles(searchQuery)}
                  disabled={loadingFiles}
                  aria-label="Muat ulang daftar berkas Google Drive"
                  className="min-h-[38px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline">Segarkan</span>
                </button>
              </div>

              {loadingFiles ? (
                <div className="space-y-2.5">
                  <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                </div>
              ) : files.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-800">
                    Belum ada foto atau video ditemukan di Google Drive
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Unggah foto/video dari HP Anda hingga 1 GB di Studio Posting, lalu simpan salinan ke Google Drive.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {files.map((item) => {
                    const isVideo = item.mimeType.startsWith('video/');
                    const tooBig = item.sizeBytes > MAX_MEDIA_BYTES;
                    const isImporting = importingId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="p-3 bg-white hover:bg-slate-50/70 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.thumbnailLink ? (
                            <img
                              src={item.thumbnailLink}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                            />
                          ) : (
                            <span className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 text-slate-600">
                              {isVideo ? (
                                <Film className="w-5 h-5" aria-hidden="true" />
                              ) : (
                                <ImageIcon className="w-5 h-5" aria-hidden="true" />
                              )}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 truncate tabular-nums">
                              {isVideo ? 'Video' : 'Foto'} ·{' '}
                              {item.sizeBytes > 0 ? formatByteSize(item.sizeBytes) : 'Ukuran tidak tersedia'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Buka ${item.name} di Google Drive`}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Hapus ${item.name} dari Google Drive`}
                            className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={tooBig || Boolean(importingId)}
                            onClick={() => void handleImport(item)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {tooBig
                                ? 'Melebihi 1 GB'
                                : isImporting
                                  ? 'Menyalin...'
                                  : 'Lampirkan'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Explicit confirmation modal for destructive Google Drive deletion */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-60 bg-slate-950/70 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drive-delete-title"
          aria-describedby="drive-delete-desc"
        >
          <div className="bg-white max-w-sm w-full rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xl">
            <div className="space-y-1.5">
              <h3
                id="drive-delete-title"
                className="font-display text-sm font-bold text-slate-900"
              >
                Hapus berkas dari Google Drive?
              </h3>
              <p
                id="drive-delete-desc"
                className="text-xs text-slate-600 leading-relaxed"
              >
                Anda akan menghapus berkas{' '}
                <strong className="text-slate-900">{deletingItem.name}</strong>{' '}
                secara permanen dari Google Drive Anda. Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingItem(null)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deletingBusy ? 'Menghapus...' : 'Ya, Hapus dari Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
