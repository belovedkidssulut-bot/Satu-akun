import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Film,
  HardDrive,
  ImagePlus,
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
  inferClipMediaType,
  normalizeTemplateHandle,
  type TemplateOverlayImage,
  type TemplateOverlayPosition,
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
  onSendComposedVideoToStudio: (payload: {
    templateId: string;
    mediaUrl: string;
    fileName: string;
    byteSize: number;
    durationSec: number;
  }) => void;
}

const SAMPLE_INTRO_IMAGE_URL =
  '/src/assets/images/campaign_sample_visual_1796472482704.jpg';
const SAMPLE_OVERLAY_IMAGE_URL =
  '/src/assets/images/creator_workspace_avatar_1796472482928.jpg';

const WATERMARK_OPTIONS: Array<{
  value: VideoWatermarkPosition;
  label: string;
}> = [
  { value: 'bottom-right', label: 'Kanan Bawah' },
  { value: 'top-right', label: 'Kanan Atas' },
  { value: 'bottom-left', label: 'Kiri Bawah' },
  { value: 'none', label: 'Tanpa Watermark' },
];

const OVERLAY_POSITION_OPTIONS: Array<{
  value: TemplateOverlayPosition;
  label: string;
}> = [
  { value: 'top-left', label: 'Kiri Atas' },
  { value: 'top-right', label: 'Kanan Atas' },
  { value: 'bottom-left', label: 'Kiri Bawah' },
  { value: 'bottom-right', label: 'Kanan Bawah' },
  { value: 'center', label: 'Tengah Layar' },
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
  onSendComposedVideoToStudio,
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
  const [uploadingSlot, setUploadingSlot] = useState<
    'intro' | 'outro' | 'overlay' | 'main' | null
  >(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [generatingSlot, setGeneratingSlot] = useState<'intro' | 'outro' | null>(null);
  const [saving, setSaving] = useState(false);
  const [drivePickerSlot, setDrivePickerSlot] = useState<
    'intro' | 'outro' | 'overlay' | 'main' | null
  >(null);
  const [mainVideoDraft, setMainVideoDraft] = useState<{
    mediaUrl: string;
    fileName: string;
    byteSize: number;
  } | null>(null);
  const [composingVideo, setComposingVideo] = useState(false);
  const [composedVideo, setComposedVideo] = useState<{
    mediaUrl: string;
    fileName: string;
    byteSize: number;
    durationSec: number;
    segmentsUsed: Array<'intro' | 'main' | 'outro'>;
    appliedOverlayImage?: boolean;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const introInputRef = useRef<HTMLInputElement | null>(null);
  const outroInputRef = useRef<HTMLInputElement | null>(null);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const mainVideoInputRef = useRef<HTMLInputElement | null>(null);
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
  const timeline = buildTemplateTimelineSummary(draft, Boolean(mainVideoDraft));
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
      overlayImage: null,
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
        onlyVideo: false,
        onProgress: setUploadProgress,
        onSessionReady: (handle) => {
          abortRef.current = handle;
        },
      });
      const clip: VideoClipSlot = {
        mediaUrl: uploaded.mediaUrl,
        fileName: uploaded.fileName,
        byteSize: uploaded.byteSize,
        mediaType: uploaded.mediaType,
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
        `${uploaded.mediaType === 'image' ? 'Gambar' : 'Video'} ${slot === 'intro' ? 'pembuka (Intro)' : 'penutup akhir (Outro)'} berhasil dipasang ke template ${updatedDraft.brandHandle}.`
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah media template.',
      });
    } finally {
      abortRef.current = null;
      setUploadingSlot(null);
      setUploadProgress(null);
      if (slot === 'intro' && introInputRef.current) introInputRef.current.value = '';
      if (slot === 'outro' && outroInputRef.current) outroInputRef.current.value = '';
    }
  };

  const handleUseStudioImageForSlot = async (slot: 'intro' | 'outro') => {
    const mediaUrl =
      slot === 'intro' ? SAMPLE_INTRO_IMAGE_URL : SAMPLE_OVERLAY_IMAGE_URL;
    const clip: VideoClipSlot = {
      mediaUrl,
      fileName: slot === 'intro' ? 'gambar-pembuka-studio.jpg' : 'gambar-penutup-studio.jpg',
      byteSize: 0,
      mediaType: 'image',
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
      `Gambar studio berhasil dipasang sebagai ${slot === 'intro' ? 'pembuka' : 'penutup'} template.`
    );
  };

  const handleOverlayImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setUploadingSlot('overlay');
    try {
      const uploaded = await uploadMediaFileChunked(file, {
        onlyVideo: false,
        onProgress: setUploadProgress,
        onSessionReady: (handle) => {
          abortRef.current = handle;
        },
      });
      if (uploaded.mediaType !== 'image') {
        throw new Error('Gambar tempel template harus berupa foto (PNG, JPG, WEBP, atau GIF).');
      }
      const nextOverlay: TemplateOverlayImage = {
        mediaUrl: uploaded.mediaUrl,
        fileName: uploaded.fileName,
        byteSize: uploaded.byteSize,
        position: draft.overlayImage?.position ?? 'top-left',
      };
      const updatedDraft: VideoTemplateConfig = {
        ...draft,
        overlayImage: nextOverlay,
      };
      setDraft(updatedDraft);
      await persistTemplate(
        updatedDraft,
        `Gambar tempel "${uploaded.fileName}" berhasil ditambahkan ke template.`
      );
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah gambar tempel.',
      });
    } finally {
      abortRef.current = null;
      setUploadingSlot(null);
      setUploadProgress(null);
      if (overlayInputRef.current) overlayInputRef.current.value = '';
    }
  };

  const handleUseStudioOverlayImage = async () => {
    const nextOverlay: TemplateOverlayImage = {
      mediaUrl: SAMPLE_OVERLAY_IMAGE_URL,
      fileName: 'logo-studio-higayon.jpg',
      byteSize: 0,
      position: draft.overlayImage?.position ?? 'top-left',
    };
    const updatedDraft: VideoTemplateConfig = {
      ...draft,
      overlayImage: nextOverlay,
    };
    setDraft(updatedDraft);
    await persistTemplate(
      updatedDraft,
      'Gambar tempel studio berhasil dipasang ke template.'
    );
  };

  const handleRemoveOverlayImage = async () => {
    const updatedDraft: VideoTemplateConfig = {
      ...draft,
      overlayImage: null,
    };
    setDraft(updatedDraft);
    await persistTemplate(updatedDraft, 'Gambar tempel dilepaskan dari template.');
  };

  const handleUploadMainVideoInStudio = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    setComposedVideo(null);
    setUploadingSlot('main');
    try {
      const uploaded = await uploadMediaFileChunked(file, {
        onlyVideo: true,
        onProgress: setUploadProgress,
        onSessionReady: (handle) => {
          abortRef.current = handle;
        },
      });
      setMainVideoDraft({
        mediaUrl: uploaded.mediaUrl,
        fileName: uploaded.fileName,
        byteSize: uploaded.byteSize,
      });
      setPreviewStage('main');
      setStatusMessage({
        type: 'success',
        text: `Video utama "${uploaded.fileName}" siap digabungkan dengan template dan dikirim ke Studio Posting.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah video utama.',
      });
    } finally {
      abortRef.current = null;
      setUploadingSlot(null);
      setUploadProgress(null);
      if (mainVideoInputRef.current) mainVideoInputRef.current.value = '';
    }
  };

  const handleComposeVideoInStudio = async () => {
    const hasAnyInput = Boolean(
      mainVideoDraft?.mediaUrl || draft.introClip?.mediaUrl || draft.outroClip?.mediaUrl
    );
    if (!hasAnyInput) {
      setStatusMessage({
        type: 'error',
        text: 'Unggah minimal video utama atau gambar/video pembuka terlebih dahulu sebelum menggabungkan.',
      });
      return;
    }

    setStatusMessage(null);
    setComposingVideo(true);
    try {
      const rendered = await apiRequest<{
        mediaUrl: string;
        mediaType: 'video';
        byteSize: number;
        durationSec: number;
        segmentsUsed: Array<'intro' | 'main' | 'outro'>;
        appliedOverlayImage?: boolean;
      }>('/api/templates/compose-video', {
        method: 'POST',
        body: JSON.stringify({
          templateId: draft.id,
          introMediaUrl: draft.introClip?.mediaUrl || '',
          mainMediaUrl: mainVideoDraft?.mediaUrl || '',
          outroMediaUrl: draft.outroClip?.mediaUrl || '',
          overlayImageUrl: draft.overlayImage?.mediaUrl || '',
          overlayPosition: draft.overlayImage?.position || 'top-left',
          aspectRatio: draft.aspectRatio,
          watermarkHandle: cleanWatermarkHandle,
          watermarkPosition: draft.watermarkPosition,
        }),
      });
      const slug = cleanWatermarkHandle.replace(/^@+/, '') || 'higayon';
      const mergedFileName = `${slug}-template-gabungan-${draft.aspectRatio.replace(':', 'x')}.mp4`;
      setComposedVideo({
        ...rendered,
        fileName: mergedFileName,
      });
      setStatusMessage({
        type: 'success',
        text: `Video gabungan siap (${rendered.durationSec.toFixed(1)} dtk${rendered.appliedOverlayImage ? ' + gambar tempel' : ''}). Klik "Kirim Video Gabungan ke Studio Posting" untuk lanjut posting.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menggabungkan gambar/template dan video.',
      });
    } finally {
      setComposingVideo(false);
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
        introClip: slot === 'intro' ? { ...res.clip, mediaType: 'video' } : draft.introClip,
        outroClip: slot === 'outro' ? { ...res.clip, mediaType: 'video' } : draft.outroClip,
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
      `Slot ${slot === 'intro' ? 'pembuka' : 'penutup'} dilepaskan dari template.`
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

  const overlayCoordClass =
    draft.overlayImage?.position === 'top-right'
      ? 'top-3 right-3'
      : draft.overlayImage?.position === 'bottom-left'
        ? 'bottom-3 left-3'
        : draft.overlayImage?.position === 'bottom-right'
          ? 'bottom-3 right-3'
          : draft.overlayImage?.position === 'center'
            ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
            : 'top-3 left-3';

  return (
    <div className="space-y-5 sm:space-y-6">
      <section
        aria-label="Ringkasan Studio Template Video Higayon"
        className="bg-[#0B0F17] text-white border border-slate-800 rounded-2xl sm:rounded-xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs font-mono text-slate-400">
            <Clapperboard className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
            <span>EDIT TEMPEL SENDIRI · GAMBAR + VIDEO SEBELUM UPLOAD</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-200">{cleanWatermarkHandle}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400 tabular-nums">
              {templates.length} template tersimpan
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
            Edit Template Sendiri, Tempel Gambar &amp; Siapkan Video Sebelum Posting
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Masukkan gambar atau video untuk pembuka/penutup, tambahkan gambar tempel/logo di posisi pilihan Anda, lalu unggah dan gabungkan video utama Anda langsung menjadi 1 MP4 siap kirim ke 6 akun.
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
              Pilih template aktif atau buat desain tempel &amp; pembuka/penutup baru.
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
                    {tpl.overlayImage ? 'Stiker Ada' : 'Tanpa Stiker'}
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
                01. Pembuka &amp; Penutup Akhir (Masukkan Gambar atau Video)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Unggah foto (PNG, JPG, WEBP, GIF) atau video (MP4, WEBM, MOV) hingga 1 GB, impor dari Google Drive, atau buat klip {cleanWatermarkHandle} otomatis.
              </p>
            </div>

            {uploadingSlot && uploadProgress && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 tabular-nums">
                    Mengunggah berkas {uploadingSlot} (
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
                    heading: 'Pembuka (Intro · Gambar / Video)',
                    desc: 'Diputar di awal sebelum video utama (gambar otomatis tampil 3 detik).',
                    clip: draft.introClip,
                    inputRef: introInputRef,
                  },
                  {
                    slot: 'outro' as const,
                    heading: `Penutup Akhir (${cleanWatermarkHandle} · Gambar / Video)`,
                    desc: `Diputar paling akhir setelah video utama selesai.`,
                    clip: draft.outroClip,
                    inputRef: outroInputRef,
                  },
                ] as const
              ).map((item) => {
                const isBusy = uploadingSlot === item.slot || generatingSlot === item.slot;
                const clipKind = inferClipMediaType(item.clip);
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
                          {item.clip
                            ? clipKind === 'image'
                              ? 'Gambar Siap'
                              : 'Video Siap'
                            : 'Kosong'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{item.desc}</p>
                    </div>

                    {item.clip ? (
                      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                        {clipKind === 'image' ? (
                          <img
                            src={item.clip.mediaUrl}
                            alt={item.clip.fileName}
                            className="w-full h-36 object-contain bg-slate-950"
                          />
                        ) : (
                          <video
                            src={item.clip.mediaUrl}
                            controls
                            className="w-full h-36 object-contain bg-slate-950"
                          />
                        )}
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
                          Belum ada gambar/video {item.slot === 'intro' ? 'pembuka' : 'penutup'}
                        </p>
                      </div>
                    )}

                    <div className="space-y-2">
                      <input
                        ref={item.inputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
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
                              : 'Upload Gambar/Video'}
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
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUseStudioImageForSlot(item.slot)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-[#C83E1B] shrink-0" aria-hidden="true" />
                          <span>Pakai Gambar Studio</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateBrandedBumper(item.slot)}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <Wand2 className="w-3.5 h-3.5 text-[#C83E1B] shrink-0" aria-hidden="true" />
                          <span>
                            {generatingSlot === item.slot
                              ? 'Merender...'
                              : `Klip ${cleanWatermarkHandle}`}
                          </span>
                        </button>
                      </div>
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
                02. Edit Tempel Gambar / Logo Sendiri &amp; Desain {cleanWatermarkHandle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tempelkan gambar logo/stiker Anda di atas video, atur posisinya, rasio platform, dan watermark teks.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">
                    Gambar Tempel / Logo di Atas Video (Opsional)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Gambar PNG, JPG, WEBP, atau GIF yang Anda tempel akan muncul di atas video gabungan.
                  </p>
                </div>
                {draft.overlayImage && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveOverlayImage()}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Hapus Gambar Tempel
                  </button>
                )}
              </div>

              <input
                ref={overlayInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleOverlayImageUpload(e)}
                className="hidden"
                aria-label="Unggah gambar tempel template"
              />

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4">
                  {draft.overlayImage ? (
                    <div className="h-24 rounded-lg border border-slate-200 bg-slate-950 overflow-hidden flex items-center justify-center p-1.5">
                      <img
                        src={draft.overlayImage.mediaUrl}
                        alt={draft.overlayImage.fileName}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="h-24 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-center px-2">
                      <ImagePlus className="w-4 h-4 text-slate-400 mb-1" aria-hidden="true" />
                      <span className="text-[11px] text-slate-500">Belum ada gambar tempel</span>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-8 space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={uploadingSlot === 'overlay'}
                      onClick={() => overlayInputRef.current?.click()}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0B0F17] text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {uploadingSlot === 'overlay' ? 'Mengunggah...' : 'Unggah Gambar Tempel'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUseStudioOverlayImage()}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
                      <span>Pakai Logo Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrivePickerSlot('overlay')}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <HardDrive className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
                      <span>Dari Drive</span>
                    </button>
                  </div>

                  <div>
                    <label
                      htmlFor="tpl-overlay-pos"
                      className="block text-[11px] font-medium text-slate-700 mb-1"
                    >
                      Posisi Gambar Tempel
                    </label>
                    <select
                      id="tpl-overlay-pos"
                      value={draft.overlayImage?.position ?? 'top-left'}
                      disabled={!draft.overlayImage}
                      onChange={(e) => {
                        if (!draft.overlayImage) return;
                        setDraft({
                          ...draft,
                          overlayImage: {
                            ...draft.overlayImage,
                            position: e.target.value as TemplateOverlayPosition,
                          },
                        });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-900 bg-white disabled:opacity-50 focus:outline-none focus:border-[#C83E1B]"
                    >
                      {OVERLAY_POSITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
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

          <section
            aria-label="Upload video sebelum posting dan gabungkan"
            className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-4"
          >
            <div className="border-b border-slate-200 pb-3">
              <h3 className="font-display text-base font-semibold text-slate-900">
                03. Upload Video Utama Sebelum Posting &amp; Gabungkan (.mp4)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Unggah video konten Anda di sini untuk langsung digabungkan dengan pembuka, gambar tempel, dan penutup sebelum diupload ke 6 media sosial.
              </p>
            </div>

            <input
              ref={mainVideoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={(e) => void handleUploadMainVideoInStudio(e)}
              className="hidden"
              aria-label="Unggah video utama di editor template"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={uploadingSlot === 'main' || composingVideo}
                onClick={() => mainVideoInputRef.current?.click()}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {uploadingSlot === 'main'
                    ? 'Mengunggah Video...'
                    : mainVideoDraft
                      ? 'Ganti Video Utama'
                      : 'Upload Video Utama (Maks 1 GB)'}
                </span>
              </button>

              <button
                type="button"
                disabled={uploadingSlot === 'main' || composingVideo}
                onClick={() => setDrivePickerSlot('main')}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <HardDrive className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
                <span>Ambil Video dari Drive</span>
              </button>

              {mainVideoDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setMainVideoDraft(null);
                    setComposedVideo(null);
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  Hapus Video
                </button>
              )}
            </div>

            {mainVideoDraft ? (
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-950">
                <video
                  src={mainVideoDraft.mediaUrl}
                  controls
                  className="w-full max-h-56 object-contain"
                />
                <div className="px-3 py-2 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-800 truncate">
                    Video utama: {mainVideoDraft.fileName}
                  </span>
                  <span className="font-mono text-slate-500 whitespace-nowrap">
                    {mainVideoDraft.byteSize > 0
                      ? formatByteSize(mainVideoDraft.byteSize)
                      : 'Siap'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-500">
                Belum ada video utama diunggah di tahap ini. Klik <strong>Upload Video Utama</strong> di atas untuk melihat hasil gabungan sebelum posting.
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-500 tabular-nums">
                {timeline.readyClipsCount}/3 segmen ·{' '}
                {draft.overlayImage ? 'Gambar tempel aktif' : 'Tanpa gambar tempel'}
              </span>
              <button
                type="button"
                disabled={
                  composingVideo ||
                  (!mainVideoDraft && !draft.introClip && !draft.outroClip)
                }
                onClick={() => void handleComposeVideoInStudio()}
                className="min-h-[44px] px-4 py-2 rounded-xl sm:rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Clapperboard className="w-4 h-4" aria-hidden="true" />
                <span>
                  {composingVideo
                    ? 'Menggabungkan Gambar & Video (.mp4)...'
                    : 'Gabungkan Gambar + Template + Video (.mp4)'}
                </span>
              </button>
            </div>

            {composedVideo && (
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Hasil Gabungan Siap ({composedVideo.durationSec.toFixed(1)} dtk ·{' '}
                      {formatByteSize(composedVideo.byteSize)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSendComposedVideoToStudio({
                        templateId: draft.id,
                        mediaUrl: composedVideo.mediaUrl,
                        fileName: composedVideo.fileName,
                        byteSize: composedVideo.byteSize,
                        durationSec: composedVideo.durationSec,
                      })
                    }
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
                    <span>Kirim Video Gabungan ke Studio Posting</span>
                  </button>
                </div>
                <video
                  src={composedVideo.mediaUrl}
                  controls
                  className="w-full max-h-64 rounded-lg bg-slate-950 object-contain"
                />
              </div>
            )}
          </section>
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
                  inferClipMediaType(draft.introClip) === 'image' ? (
                    <img
                      src={draft.introClip.mediaUrl}
                      alt={draft.introClip.fileName}
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <video
                      src={draft.introClip.mediaUrl}
                      controls
                      muted
                      className="w-full h-full object-contain bg-black"
                    />
                  )
                ) : previewStage === 'main' && mainVideoDraft ? (
                  <video
                    src={mainVideoDraft.mediaUrl}
                    controls
                    muted
                    className="w-full h-full object-contain bg-black"
                  />
                ) : previewStage === 'outro' && draft.outroClip ? (
                  inferClipMediaType(draft.outroClip) === 'image' ? (
                    <img
                      src={draft.outroClip.mediaUrl}
                      alt={draft.outroClip.fileName}
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <video
                      src={draft.outroClip.mediaUrl}
                      controls
                      muted
                      className="w-full h-full object-contain bg-black"
                    />
                  )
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
                          : 'Unggah video utama di bagian 03 atau Studio Posting untuk digabungkan.'}
                    </p>
                  </div>
                )}

                {draft.overlayImage && (
                  <img
                    src={draft.overlayImage.mediaUrl}
                    alt={draft.overlayImage.fileName}
                    className={`absolute ${overlayCoordClass} w-14 h-14 object-contain rounded-md shadow-md border border-white/30 bg-black/25 pointer-events-none`}
                  />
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

          if (drivePickerSlot === 'overlay') {
            if (imported.mediaType !== 'image') {
              setStatusMessage({
                type: 'error',
                text: 'Gambar tempel membutuhkan berkas foto (PNG, JPG, WEBP, atau GIF).',
              });
              return;
            }
            const nextOverlay: TemplateOverlayImage = {
              mediaUrl: imported.mediaUrl,
              fileName: imported.driveMedia.fileName,
              byteSize: imported.byteSize,
              position: draft.overlayImage?.position ?? 'top-left',
            };
            const updatedDraft: VideoTemplateConfig = {
              ...draft,
              overlayImage: nextOverlay,
            };
            setDraft(updatedDraft);
            void persistTemplate(
              updatedDraft,
              'Gambar tempel template diimpor dari Google Drive.'
            );
            return;
          }

          if (drivePickerSlot === 'main') {
            if (imported.mediaType !== 'video') {
              setStatusMessage({
                type: 'error',
                text: 'Video utama membutuhkan berkas video (MP4/WEBM/MOV).',
              });
              return;
            }
            setMainVideoDraft({
              mediaUrl: imported.mediaUrl,
              fileName: imported.driveMedia.fileName,
              byteSize: imported.byteSize,
            });
            setPreviewStage('main');
            setStatusMessage({
              type: 'success',
              text: 'Video utama dari Google Drive siap digabungkan.',
            });
            return;
          }

          const clip: VideoClipSlot = {
            mediaUrl: imported.mediaUrl,
            fileName: imported.driveMedia.fileName,
            byteSize: imported.byteSize,
            mediaType: imported.mediaType,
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
            `${imported.mediaType === 'image' ? 'Gambar' : 'Video'} ${drivePickerSlot === 'intro' ? 'pembuka' : 'penutup'} diimpor dari Google Drive.`
          );
        }}
      />
    </div>
  );
}
