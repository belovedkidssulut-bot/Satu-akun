import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Film,
  HardDrive,
  Play,
  Plus,
  Save,
  Send,
  Square,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import {
  DEFAULT_TEMPLATE_HANDLE,
  VIDEO_TEMPLATE_THEMES,
  buildTemplateTimelineSummary,
  formatByteSize,
  getTemplateResolution,
  normalizeTemplateHandle,
  type VideoClipSlot,
  type VideoTemplateAspectRatio,
  type VideoTemplateConfig,
  type VideoTemplateTheme,
  type VideoWatermarkPosition,
} from '../shared/socialLogic';
import { apiRequest } from '../utils/api';
import {
  abortChunkedUpload,
  uploadMediaFileChunked,
  type UploadProgressState,
} from '../utils/mediaUpload';
import { GoogleDriveModal } from './GoogleDriveModal';

interface VideoTemplateStudioProps {
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
  drive: GoogleDriveState;
  onTemplatesUpdated: (payload: {
    templates: VideoTemplateConfig[];
    activeTemplateId: string;
  }) => void;
  onUseTemplateInStudio: (templateId: string) => void;
}

const WATERMARK_OPTIONS: Array<{
  value: VideoWatermarkPosition;
  label: string;
}> = [
  { value: 'bottom-right', label: 'Kanan Bawah' },
  { value: 'top-right', label: 'Kanan Atas' },
  { value: 'bottom-left', label: 'Kiri Bawah' },
  { value: 'none', label: 'Tanpa Watermark' },
];

const ASPECT_RATIO_OPTIONS: Array<{
  value: VideoTemplateAspectRatio;
  label: string;
  hint: string;
}> = [
  { value: '9:16', label: '9:16 Vertikal', hint: 'Reels · Shorts · TikTok' },
  { value: '16:9', label: '16:9 Lanskap', hint: 'YouTube · X · Facebook' },
  { value: '1:1', label: '1:1 Persegi', hint: 'Feed IG · Threads · FB' },
];

export function VideoTemplateStudio({
  templates,
  activeTemplateId,
  drive,
  onTemplatesUpdated,
  onUseTemplateInStudio,
}: VideoTemplateStudioProps) {
  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === activeTemplateId) ??
      templates[0] ??
      null,
    [templates, activeTemplateId]
  );

  const [draft, setDraft] = useState<VideoTemplateConfig | null>(activeTemplate);
  const [previewStage, setPreviewStage] = useState<'intro' | 'main' | 'outro'>('intro');
  const [autoCycleSequence, setAutoCycleSequence] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<'intro' | 'outro' | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [generatingSlot, setGeneratingSlot] = useState<'intro' | 'outro' | null>(null);
  const [saving, setSaving] = useState(false);
  const [drivePickerSlot, setDrivePickerSlot] = useState<'intro' | 'outro' | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const introInputRef = useRef<HTMLInputElement | null>(null);
  const outroInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<{ controller: AbortController; uploadId?: string } | null>(null);

  useEffect(() => {
    if (activeTemplate) {
      setDraft(activeTemplate);
    }
  }, [activeTemplate]);

  useEffect(() => {
    if (!autoCycleSequence) return;
    const order: Array<'intro' | 'main' | 'outro'> = ['intro', 'main', 'outro'];
    const timer = window.setInterval(() => {
      setPreviewStage((prev) => {
        const nextIdx = (order.indexOf(prev) + 1) % order.length;
        return order[nextIdx];
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [autoCycleSequence]);

  if (!draft) {
    return null;
  }

  const themeSpec = VIDEO_TEMPLATE_THEMES[draft.theme];
  const resInfo = getTemplateResolution(draft.aspectRatio);
  const timeline = buildTemplateTimelineSummary(draft, true);
  const cleanWatermarkHandle = normalizeTemplateHandle(draft.brandHandle);

  const persistTemplate = async (
    nextDraft: VideoTemplateConfig,
    successNotice?: string
  ) => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        templates: VideoTemplateConfig[];
        activeTemplateId: string;
        template: VideoTemplateConfig;
      }>('/api/templates', {
        method: 'POST',
        body: JSON.stringify({ ...nextDraft, activate: true }),
      });
      onTemplatesUpdated({
        templates: res.templates,
        activeTemplateId: res.activeTemplateId,
      });
      setDraft(res.template);
      if (successNotice) {
        setStatusMessage({ type: 'success', text: successNotice });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan template video.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectTemplate = async (templateId: string) => {
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        templates: VideoTemplateConfig[];
        activeTemplateId: string;
      }>(`/api/templates/${encodeURIComponent(templateId)}/activate`, {
        method: 'POST',
      });
      onTemplatesUpdated(res);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memilih template.',
      });
    }
  };

  const handleCreateNewTemplate = async () => {
    const newTemplate: VideoTemplateConfig = {
      id: '',
      name: `Template @higayon ${templates.length + 1}`,
      brandHandle: DEFAULT_TEMPLATE_HANDLE,
      theme: 'obsidian',
      aspectRatio: '9:16',
      watermarkPosition: 'bottom-right',
      introTitle: 'HIGAYON STUDIO',
      introSubtitle: 'Pembuka Resmi · @higayon',
      outroTitle: 'Terima Kasih Telah Menonton',
      outroSubtitle: 'Ikuti terus pembaruan kami di @higayon',
      introClip: null,
      outroClip: null,
      updatedAt: new Date().toISOString(),
    };
    await persistTemplate(newTemplate, 'Template baru @higayon berhasil dibuat.');
  };

  const handleDeleteTemplate = async (templateId: string) => {
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        templates: VideoTemplateConfig[];
        activeTemplateId: string;
      }>(`/api/templates/${encodeURIComponent(templateId)}`, {
        method: 'DELETE',
      });
      onTemplatesUpdated(res);
      setStatusMessage({ type: 'success', text: 'Template dihapus.' });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus template.',
      });
    }
  };

  const handleSlotFileUpload = async (
    slot: 'intro' | 'outro',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadMediaFileChunked(file, {
        onlyVideo: true,
        onProgress: setUploadProgress,
        onSessionReady: (handle) => {
          abortRef.current = handle;
        },
      });
      const clip: VideoClipSlot = {
        mediaUrl: uploaded.mediaUrl,
        fileName: uploaded.fileName,
        byteSize: uploaded.byteSize,
      };
      const updatedDraft: VideoTemplateConfig = {
        ...draft,
        introClip: slot === 'intro' ? clip : draft.introClip,
        outroClip: slot === 'outro' ? clip : draft.outroClip,
      };
      setDraft(updatedDraft);
      setPreviewStage(slot);
      await persistTemplate(
        updatedDraft,
        `Video ${slot === 'intro' ? 'pembuka (Intro)' : 'penutup akhir (Outro)'} berhasil diunggah dan ditautkan ke template ${updatedDraft.brandHandle}.`
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah video template.',
      });
    } finally {
      abortRef.current = null;
      setUploadingSlot(null);
      setUploadProgress(null);
      if (slot === 'intro' && introInputRef.current) introInputRef.current.value = '';
      if (slot === 'outro' && outroInputRef.current) outroInputRef.current.value = '';
    }
  };

  const handleGenerateBrandedBumper = async (slot: 'intro' | 'outro') => {
    setStatusMessage(null);
    setGeneratingSlot(slot);
    try {
      const res = await apiRequest<{ clip: VideoClipSlot }>(
        '/api/templates/generate-bumper',
        {
          method: 'POST',
          body: JSON.stringify({
            kind: slot,
            brandHandle: cleanWatermarkHandle,
            titleText: slot === 'intro' ? draft.introTitle : draft.outroTitle,
            subtitleText: slot === 'intro' ? draft.introSubtitle : draft.outroSubtitle,
            theme: draft.theme,
            aspectRatio: draft.aspectRatio,
          }),
        }
      );
      const updatedDraft: VideoTemplateConfig = {
        ...draft,
        introClip: slot === 'intro' ? res.clip : draft.introClip,
        outroClip: slot === 'outro' ? res.clip : draft.outroClip,
      };
      setDraft(updatedDraft);
      setPreviewStage(slot);
      await persistTemplate(
        updatedDraft,
        `Bumper video ${slot === 'intro' ? 'pembuka' : 'penutup akhir'} ${cleanWatermarkHandle} berhasil dibuat & siap pakai.`
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat bumper video otomatis.',
      });
    } finally {
      setGeneratingSlot(null);
    }
  };

  const handleRemoveSlot = async (slot: 'intro' | 'outro') => {
    const updatedDraft: VideoTemplateConfig = {
      ...draft,
      introClip: slot === 'intro' ? null : draft.introClip,
      outroClip: slot === 'outro' ? null : draft.outroClip,
    };
    setDraft(updatedDraft);
    await persistTemplate(
      updatedDraft,
      `Video ${slot === 'intro' ? 'pembuka' : 'penutup'} dilepaskan dari template.`
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized: VideoTemplateConfig = {
      ...draft,
      brandHandle: normalizeTemplateHandle(draft.brandHandle),
    };
    await persistTemplate(
      normalized,
      `Desain template "${normalized.name}" (${normalized.brandHandle}) disimpan & diaktifkan.`
    );
  };

  const stageAspectClass =
    draft.aspectRatio === '9:16'
      ? 'aspect-[9/16] max-w-[260px]'
      : draft.aspectRatio === '1:1'
        ? 'aspect-square max-w-[340px]'
        : 'aspect-video w-full';

  const watermarkCoordClass =
    draft.watermarkPosition === 'top-right'
      ? 'top-3 right-3'
      : draft.watermarkPosition === 'bottom-left'
        ? 'bottom-3 left-3'
        : 'bottom-3 right-3';

  return (
    <div className="space-y-5 sm:space-y-6">
      <section
        aria-label="Ringkasan Studio Template Video Higayon"
        className="bg-[#0B0F17] text-white border border-slate-800 rounded-2xl sm:rounded-xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs font-mono text-slate-400">
            <Clapperboard className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>DESAIN TEMPLATE VIDEO PEMBUKA &amp; PENUTUP</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-200">{cleanWatermarkHandle}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400 tabular-nums">
              {templates.length} template tersimpan
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
            Template Video Pembuka &amp; Penutup Akhir {cleanWatermarkHandle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Unggah video pembuka (Intro) dan video penutup di akhir (Outro) hingga 1 GB atau buat bumper otomatis. Template aktif langsung menggabungkan pembuka, video utama, dan penutup {cleanWatermarkHandle} menjadi satu MP4 siap posting ke 6 akun.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onUseTemplateInStudio(draft.id)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 self-start lg:self-center"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Pakai Template di Studio Posting</span>
        </button>
      </section>

      {statusMessage && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="underline whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Koleksi Template {cleanWatermarkHandle}
            </h3>
            <p className="text-xs text-slate-500">
              Pilih template aktif atau buat desain pembuka &amp; penutup baru.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateNewTemplate}
            disabled={saving}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buat Template Baru</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {templates.map((tpl) => {
            const isActive = tpl.id === draft.id;
            const tplTheme = VIDEO_TEMPLATE_THEMES[tpl.theme];
            return (
              <div
                key={tpl.id}
                className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  isActive
                    ? 'border-[#C83E1B] bg-orange-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleSelectTemplate(tpl.id)}
                  className="text-left space-y-1.5 w-full focus-visible:outline-2 focus-visible:outline-[#C83E1B] rounded"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-slate-900 truncate">
                      {tpl.name}
                    </span>
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-black/15 shrink-0"
                      style={{ backgroundColor: tplTheme.bgHex }}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs text-slate-500 font-mono truncate">
                    {tpl.brandHandle} · {tpl.aspectRatio} ·{' '}
                    {tpl.introClip ? 'Intro Ada' : 'Tanpa Intro'} /{' '}
                    {tpl.outroClip ? 'Outro Ada' : 'Tanpa Outro'}
                  </p>
                </button>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <span
                    className={`font-medium ${
                      isActive ? 'text-[#C83E1B]' : 'text-slate-500'
                    }`}
                  >
                    {isActive ? 'Template Aktif' : 'Klik untuk aktifkan'}
                  </span>
                  {templates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl.id)}
                      aria-label={`Hapus template ${tpl.name}`}
                      className="text-slate-400 hover:text-red-600 p-1 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
        <div className="xl:col-span-7 space-y-5 sm:space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                01. Unggah Video Pembuka &amp; Penutup Akhir
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Mendukung MP4, WEBM, MOV hingga 1 GB atau impor langsung dari Google Drive. Anda juga dapat membuat klip pembuka &amp; penutup {cleanWatermarkHandle} otomatis.
              </p>
            </div>

            {uploadingSlot && uploadProgress && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 tabular-nums">
                    Mengunggah video {uploadingSlot === 'intro' ? 'pembuka' : 'penutup'} (
                    {formatByteSize(uploadProgress.loaded)} /{' '}
                    {formatByteSize(uploadProgress.total)} · {uploadProgress.percent}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => abortChunkedUpload(abortRef.current)}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Batalkan
                  </button>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-[#C83E1B] transition-all duration-150"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  {
                    slot: 'intro' as const,
                    heading: 'Video Pembuka (Intro)',
                    desc: 'Diputar di awal sebelum video konten utama dimulai.',
                    clip: draft.introClip,
                    inputRef: introInputRef,
                  },
                  {
                    slot: 'outro' as const,
                    heading: `Video Penutup di Akhir (${cleanWatermarkHandle})`,
                    desc: `Diputar paling akhir setelah video utama selesai.`,
                    clip: draft.outroClip,
                    inputRef: outroInputRef,
                  },
                ] as const
              ).map((item) => {
                const isBusy = uploadingSlot === item.slot || generatingSlot === item.slot;
                return (
                  <div
                    key={item.slot}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display text-sm font-semibold text-slate-900">
                          {item.heading}
                        </h4>
                        <span
                          className={`text-[11px] font-mono ${
                            item.clip ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {item.clip ? 'Terpasang' : 'Kosong'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{item.desc}</p>
                    </div>

                    {item.clip ? (
                      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                        <video
                          src={item.clip.mediaUrl}
                          controls
                          className="w-full h-36 object-contain bg-slate-950"
                        />
                        <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono text-slate-700 truncate">
                            {item.clip.fileName}
                            {item.clip.byteSize > 0
                              ? ` · ${formatByteSize(item.clip.byteSize)}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRemoveSlot(item.slot)}
                            className="text-red-600 hover:underline font-medium whitespace-nowrap shrink-0"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="h-36 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center px-4 text-center gap-1.5">
                        <Film className="w-5 h-5 text-slate-400" aria-hidden="true" />
                        <p className="text-xs text-slate-500">
                          Belum ada video {item.slot === 'intro' ? 'pembuka' : 'penutup'}
                        </p>
                      </div>
                    )}

                    <div className="space-y-2">
                      <input
                        ref={item.inputRef}
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        onChange={(e) => void handleSlotFileUpload(item.slot, e)}
                        className="hidden"
                        aria-label={`Unggah ${item.heading}`}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => item.inputRef.current?.click()}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[#0B0F17] text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {uploadingSlot === item.slot
                              ? 'Mengunggah...'
                              : item.slot === 'intro'
                                ? 'Unggah Pembuka'
                                : 'Unggah Penutup'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDrivePickerSlot(item.slot)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <HardDrive className="w-3.5 h-3.5 text-[#C83E1B] shrink-0" aria-hidden="true" />
                          <span>Dari Drive</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleGenerateBrandedBumper(item.slot)}
                        className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-[#C83E1B] shrink-0" aria-hidden="true" />
                        <span>
                          {generatingSlot === item.slot
                            ? 'Merender klip MP4...'
                            : `Buat Klip ${item.slot === 'intro' ? 'Pembuka' : 'Penutup'} ${cleanWatermarkHandle}`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-5"
          >
            <div className="border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                02. Kustomisasi Desain &amp; Watermark {cleanWatermarkHandle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur tampilan kartu pembuka, penutup di akhir video, rasio platform, dan watermark handle Anda.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="tpl-name"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Nama Template
                </label>
                <input
                  id="tpl-name"
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>

              <div>
                <label
                  htmlFor="tpl-handle"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Handle / Watermark Akhir
                </label>
                <input
                  id="tpl-handle"
                  type="text"
                  value={draft.brandHandle}
                  onChange={(e) =>
                    setDraft({ ...draft, brandHandle: e.target.value })
                  }
                  placeholder="@higayon"
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="tpl-aspect"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Rasio Output Video
                </label>
                <select
                  id="tpl-aspect"
                  value={draft.aspectRatio}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      aspectRatio: e.target.value as VideoTemplateAspectRatio,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-[#C83E1B]"
                >
                  {ASPECT_RATIO_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.hint})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="tpl-watermark-pos"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Posisi Watermark {cleanWatermarkHandle}
                </label>
                <select
                  id="tpl-watermark-pos"
                  value={draft.watermarkPosition}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      watermarkPosition: e.target.value as VideoWatermarkPosition,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white focus:outline-none focus:border-[#C83E1B]"
                >
                  {WATERMARK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Gaya Warna Template
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(Object.keys(VIDEO_TEMPLATE_THEMES) as VideoTemplateTheme[]).map(
                  (themeKey) => {
                    const t = VIDEO_TEMPLATE_THEMES[themeKey];
                    const selected = draft.theme === themeKey;
                    return (
                      <button
                        key={themeKey}
                        type="button"
                        onClick={() => setDraft({ ...draft, theme: themeKey })}
                        aria-pressed={selected}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'border-[#C83E1B] bg-orange-50/40'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className="w-4 h-4 rounded-sm border border-black/15"
                            style={{ backgroundColor: t.bgHex }}
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-sm"
                            style={{ backgroundColor: t.accentHex }}
                          />
                        </div>
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {t.label}
                        </p>
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <label
                  htmlFor="tpl-intro-title"
                  className="block text-xs font-medium text-slate-700"
                >
                  Judul Layar Pembuka
                </label>
                <input
                  id="tpl-intro-title"
                  type="text"
                  value={draft.introTitle}
                  onChange={(e) =>
                    setDraft({ ...draft, introTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
                <input
                  type="text"
                  aria-label="Subjudul layar pembuka"
                  value={draft.introSubtitle}
                  onChange={(e) =>
                    setDraft({ ...draft, introSubtitle: e.target.value })
                  }
                  placeholder="Subjudul pembuka..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>

              <div className="space-y-2.5">
                <label
                  htmlFor="tpl-outro-title"
                  className="block text-xs font-medium text-slate-700"
                >
                  Judul Layar Penutup Akhir
                </label>
                <input
                  id="tpl-outro-title"
                  type="text"
                  value={draft.outroTitle}
                  onChange={(e) =>
                    setDraft({ ...draft, outroTitle: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
                <input
                  type="text"
                  aria-label="Subjudul layar penutup akhir"
                  value={draft.outroSubtitle}
                  onChange={(e) =>
                    setDraft({ ...draft, outroSubtitle: e.target.value })
                  }
                  placeholder={`Ikuti terus karya terbaru di ${cleanWatermarkHandle}`}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Resolusi target: {resInfo.width}×{resInfo.height}px ({draft.aspectRatio})
              </span>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2.5 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Menyimpan...' : 'Simpan & Aktifkan Template'}</span>
              </button>
            </div>
          </form>
        </div>

        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Pratinjau Urutan Pembuka &rarr; Utama &rarr; Penutup
                </h3>
                <p className="text-xs text-slate-500">
                  {resInfo.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoCycleSequence((v) => !v)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {autoCycleSequence ? (
                  <>
                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Hentikan Simulasi</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Putar Urutan</span>
                  </>
                )}
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Tahap pratinjau template video"
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'intro', label: '01. Pembuka' },
                  { id: 'main', label: '02. Utama' },
                  { id: 'outro', label: '03. Penutup' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={previewStage === tab.id}
                  onClick={() => {
                    setAutoCycleSequence(false);
                    setPreviewStage(tab.id);
                  }}
                  className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    previewStage === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex justify-center bg-slate-100 rounded-xl p-4 border border-slate-200">
              <div
                className={`relative w-full mx-auto rounded-xl overflow-hidden border border-slate-800/40 shadow-sm flex items-center justify-center ${stageAspectClass}`}
                style={{ backgroundColor: themeSpec.bgHex }}
              >
                {previewStage === 'intro' && draft.introClip ? (
                  <video
                    src={draft.introClip.mediaUrl}
                    controls
                    muted
                    className="w-full h-full object-contain bg-black"
                  />
                ) : previewStage === 'outro' && draft.outroClip ? (
                  <video
                    src={draft.outroClip.mediaUrl}
                    controls
                    muted
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <div className="px-6 py-8 text-center space-y-2.5">
                    <div
                      className="w-12 h-1 rounded-full mx-auto"
                      style={{ backgroundColor: themeSpec.accentHex }}
                    />
                    <p
                      className="font-mono text-xs font-semibold"
                      style={{ color: themeSpec.accentHex }}
                    >
                      {cleanWatermarkHandle}
                    </p>
                    <h4
                      className="font-display text-base sm:text-lg font-bold leading-snug [text-wrap:balance]"
                      style={{ color: themeSpec.textHex }}
                    >
                      {previewStage === 'intro'
                        ? draft.introTitle || 'HIGAYON STUDIO'
                        : previewStage === 'outro'
                          ? draft.outroTitle || 'Terima Kasih Telah Menonton'
                          : 'Slot Video Konten Utama'}
                    </h4>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: themeSpec.subtextHex }}
                    >
                      {previewStage === 'intro'
                        ? draft.introSubtitle || 'Pembuka Video Resmi'
                        : previewStage === 'outro'
                          ? draft.outroSubtitle ||
                            `Ikuti karya terbaru di ${cleanWatermarkHandle}`
                          : 'Video utama dari Studio Posting diputar di sini bersama watermark Anda.'}
                    </p>
                  </div>
                )}

                {draft.watermarkPosition !== 'none' && (
                  <div
                    className={`absolute ${watermarkCoordClass} px-2.5 py-1 rounded bg-black/60 text-white font-mono text-[11px] font-medium pointer-events-none`}
                  >
                    {cleanWatermarkHandle}
                  </div>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {timeline.stages.map((stage) => (
                <div
                  key={stage.key}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{stage.label}</p>
                    <p className="text-[11px] text-slate-500 truncate">{stage.detail}</p>
                  </div>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      stage.ready ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {stage.ready ? 'Siap' : 'Opsional'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <GoogleDriveModal
        open={drivePickerSlot !== null}
        drive={drive}
        onClose={() => setDrivePickerSlot(null)}
        onMediaImported={(imported) => {
          if (!drivePickerSlot) return;
          if (imported.mediaType !== 'video') {
            setStatusMessage({
              type: 'error',
              text: 'Slot pembuka/penutup membutuhkan berkas video (MP4/WEBM/MOV).',
            });
            return;
          }
          const clip: VideoClipSlot = {
            mediaUrl: imported.mediaUrl,
            fileName: imported.driveMedia.fileName,
            byteSize: imported.byteSize,
            driveMedia: imported.driveMedia,
          };
          const updatedDraft: VideoTemplateConfig = {
            ...draft,
            introClip: drivePickerSlot === 'intro' ? clip : draft.introClip,
            outroClip: drivePickerSlot === 'outro' ? clip : draft.outroClip,
          };
          setDraft(updatedDraft);
          setPreviewStage(drivePickerSlot);
          void persistTemplate(
            updatedDraft,
            `Video ${drivePickerSlot === 'intro' ? 'pembuka' : 'penutup'} diimpor dari Google Drive.`
          );
        }}
      />
    </div>
  );
}
