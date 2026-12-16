import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  Film,
  HardDrive,
  ImagePlus,
  Link as LinkIcon,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import type { GoogleDriveState } from '../hooks/useGoogleDrive';
import { uploadLocalMediaToGoogleDrive } from '../services/googleDriveApi';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildAutoFitOverrides,
  buildTemplateTimelineSummary,
  composePlatformPayload,
  findMissingLoginPlatforms,
  formatByteSize,
  getMediaDeliveryLabel,
  normalizeExternalUrlInput,
  shouldAutoComposeTemplateOnUpload,
  validatePostForPlatforms,
  type ConnectedAccount,
  type ContentFormat,
  type CrossPostRecord,
  type DriveMediaLink,
  type MasterPostInput,
  type PlatformId,
  type VideoClipSlot,
  type VideoTemplateConfig,
} from '../shared/socialLogic';
import { apiRequest } from '../utils/api';
import {
  abortChunkedUpload,
  uploadMediaFileChunked,
  type UploadProgressState,
} from '../utils/mediaUpload';
import { BroadcastTopology } from './BroadcastTopology';
import { GoogleDriveModal } from './GoogleDriveModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PlatformIcon } from './PlatformIcon';
import { PlatformPreviewFrame } from './PlatformPreviewFrame';

export interface PreloadedTemplateVideo {
  templateId: string;
  mediaUrl: string;
  fileName: string;
  byteSize: number;
  durationSec: number;
}

interface StudioComposerProps {
  accounts: ConnectedAccount[];
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
  isOnline?: boolean;
  drive: GoogleDriveState;
  preloadedVideo?: PreloadedTemplateVideo | null;
  onConsumePreloadedVideo?: () => void;
  onOpenConnectModal: (platform: PlatformId) => void;
  onOpenBatchLogin: () => void;
  onConnectAllSandbox: () => Promise<void>;
  onPostPublished: (post: CrossPostRecord) => void;
  onSelectActiveTemplate: (templateId: string) => Promise<void>;
  onTemplatesUpdated: (payload: {
    templates: VideoTemplateConfig[];
    activeTemplateId: string;
  }) => void;
  onOpenTemplateStudio: () => void;
  onOpenAccountsHub?: () => void;
  onViewHistory?: () => void;
  connectingAll: boolean;
}

const SAMPLE_MEDIA_URL = '/src/assets/images/campaign_sample_visual_1796472482704.jpg';

const CAMPAIGN_PRESETS: Array<{
  id: string;
  label: string;
  title: string;
  caption: string;
  hashtags: string;
  linkUrl: string;
  format: ContentFormat;
  attachSamplePhoto: boolean;
}> = [
  {
    id: 'product_launch',
    label: 'Rilis Produk + Foto',
    title: 'Koleksi Studio Kreator 2026 Resmi Dirilis',
    caption:
      'Semua peralatan produksi kini tersedia serentak. Satu unggahan ini terhubung langsung ke YouTube, Instagram, TikTok, Threads, X, dan Facebook kami.',
    hashtags: '#kreatorindonesia #produksikonten #satukanpost',
    linkUrl: 'https://satukanpost.id/rilis',
    format: 'feed',
    attachSamplePhoto: true,
  },
  {
    id: 'short_update',
    label: 'Pengumuman Cepat',
    title: 'Siaran Langsung Malam Ini Pukul 20.00 WIB',
    caption:
      'Bergabunglah di sesi tanya jawab malam ini. Tulis pertanyaan Anda di kolom komentar kanal favorit Anda.',
    hashtags: '#live #komunitas #update',
    linkUrl: 'https://satukanpost.id/live',
    format: 'short_video',
    attachSamplePhoto: false,
  },
];

export function StudioComposer({
  accounts,
  templates,
  activeTemplateId,
  isOnline = true,
  drive,
  preloadedVideo,
  onConsumePreloadedVideo,
  onOpenConnectModal,
  onOpenBatchLogin,
  onConnectAllSandbox,
  onPostPublished,
  onSelectActiveTemplate,
  onTemplatesUpdated,
  onOpenTemplateStudio,
  onOpenAccountsHub,
  onViewHistory,
  connectingAll,
}: StudioComposerProps) {
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [format, setFormat] = useState<ContentFormat>('feed');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaFileInfo, setMediaFileInfo] = useState<{
    name: string;
    byteSize: number;
  } | null>(null);
  const [driveMedia, setDriveMedia] = useState<DriveMediaLink | null>(null);
  const [autoBackupToDrive, setAutoBackupToDrive] = useState(true);
  const [savingToDrive, setSavingToDrive] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [showOverrides, setShowOverrides] = useState(false);
  const [platformOverrides, setPlatformOverrides] = useState<
    Partial<Record<PlatformId, string>>
  >({});
  const [previewPlatform, setPreviewPlatform] = useState<PlatformId>('youtube');
  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformId[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [showVideoTemplatePanel, setShowVideoTemplatePanel] = useState(true);
  const [autoApplyTemplateOnUpload, setAutoApplyTemplateOnUpload] = useState(true);
  const [rawMainVideo, setRawMainVideo] = useState<{
    mediaUrl: string;
    fileName: string;
    byteSize: number;
  } | null>(null);
  const [templateSlotUploading, setTemplateSlotUploading] = useState<'intro' | 'outro' | null>(null);
  const [composingTemplateVideo, setComposingTemplateVideo] = useState(false);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastPublishedResult, setLastPublishedResult] =
    useState<CrossPostRecord | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const introSlotInputRef = useRef<HTMLInputElement | null>(null);
  const outroSlotInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<{ controller: AbortController; uploadId?: string } | null>(null);
  const previousConnectedRef = useRef<Set<PlatformId>>(new Set());

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === activeTemplateId) ??
      templates[0] ??
      null,
    [templates, activeTemplateId]
  );

  const accountMap = useMemo(() => {
    const map = new Map<PlatformId, ConnectedAccount>();
    for (const acc of accounts) {
      map.set(acc.platform, acc);
    }
    return map;
  }, [accounts]);

  useEffect(() => {
    const prevKnown = previousConnectedRef.current;
    const currentSet = new Set(accounts.map((a) => a.platform));
    previousConnectedRef.current = currentSet;

    const newlyAdded = accounts
      .filter((acc) => !prevKnown.has(acc.platform) && acc.autoSelectByDefault)
      .map((acc) => acc.platform);

    setSelectedPlatforms((prev) => {
      const kept = prev.filter((p) => currentSet.has(p));
      const merged = [...kept];
      for (const p of newlyAdded) {
        if (!merged.includes(p)) {
          merged.push(p);
        }
      }
      return merged;
    });
  }, [accounts]);

  useEffect(() => {
    if (!preloadedVideo) return;
    setFormError(null);
    setMediaUrl(preloadedVideo.mediaUrl);
    setMediaType('video');
    setMediaUrlInput(preloadedVideo.mediaUrl);
    setMediaFileInfo({
      name: preloadedVideo.fileName,
      byteSize: preloadedVideo.byteSize,
    });
    setRawMainVideo(null);
    setFormat('short_video');
    setTemplateNotice(
      `Video gabungan (${preloadedVideo.durationSec.toFixed(1)} dtk) dari editor template siap diposting ke semua akun yang sudah login.`
    );
    onConsumePreloadedVideo?.();
  }, [preloadedVideo, onConsumePreloadedVideo]);

  const masterInput: MasterPostInput = useMemo(
    () => ({
      title,
      caption,
      hashtags,
      linkUrl,
      mediaUrl,
      mediaType,
      format,
      scheduledFor: scheduleEnabled && scheduledFor ? scheduledFor : null,
      platformOverrides,
    }),
    [
      title,
      caption,
      hashtags,
      linkUrl,
      mediaUrl,
      mediaType,
      format,
      scheduleEnabled,
      scheduledFor,
      platformOverrides,
    ]
  );

  const validation = useMemo(
    () => validatePostForPlatforms(masterInput, selectedPlatforms, accounts),
    [masterInput, selectedPlatforms, accounts]
  );

  const togglePlatform = (platform: PlatformId) => {
    if (!accountMap.has(platform)) {
      onOpenConnectModal(platform);
      return;
    }
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    );
  };

  const selectAllConnected = () => {
    setSelectedPlatforms(accounts.map((a) => a.platform));
  };

  const clearSelection = () => {
    setSelectedPlatforms([]);
  };

  const missingLogins = findMissingLoginPlatforms(accounts);
  const allSixConnected = missingLogins.length === 0;
  const allSixSelected =
    allSixConnected &&
    PLATFORM_ORDER.every((p) => selectedPlatforms.includes(p));

  const handleToggleSendToAllSocial = async (checked: boolean) => {
    if (!checked) {
      clearSelection();
      return;
    }
    if (!allSixConnected) {
      onOpenBatchLogin();
      return;
    }
    setSelectedPlatforms([...PLATFORM_ORDER]);
  };

  const applyPreset = (presetId: string) => {
    const found = CAMPAIGN_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setFormError(null);
    setTitle(found.title);
    setCaption(found.caption);
    setHashtags(found.hashtags);
    setLinkUrl(found.linkUrl);
    setFormat(found.format);
    if (found.attachSamplePhoto) {
      setMediaUrl(SAMPLE_MEDIA_URL);
      setMediaUrlInput(SAMPLE_MEDIA_URL);
      setMediaType('image');
      setMediaFileInfo({ name: 'studio-sample.jpg', byteSize: 0 });
    } else {
      setMediaUrl('');
      setMediaUrlInput('');
      setMediaType('none');
      setMediaFileInfo(null);
    }
  };

  const saveAttachedToDrive = async (
    targetMediaUrl: string,
    fileName: string
  ) => {
    if (!drive.accessToken) return;
    setSavingToDrive(true);
    try {
      const archived = await uploadLocalMediaToGoogleDrive(
        drive.accessToken,
        targetMediaUrl,
        fileName
      );
      setDriveMedia(archived);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan salinan ke Google Drive.';
      setFormError(msg);
      if (msg.includes('berakhir')) {
        drive.handleTokenExpired();
      }
    } finally {
      setSavingToDrive(false);
    }
  };

  const cancelCurrentUpload = () => {
    abortChunkedUpload(uploadAbortRef.current);
  };

  const runTemplateMerge = async (
    targetMainVideoUrl: string,
    templateOverride?: VideoTemplateConfig
  ): Promise<{ mediaUrl: string; fileName: string } | null> => {
    const tpl = templateOverride ?? activeTemplate;
    if (!tpl) return null;
    setFormError(null);
    setTemplateNotice(null);
    setComposingTemplateVideo(true);
    try {
      const rendered = await apiRequest<{
        mediaUrl: string;
        mediaType: 'video';
        byteSize: number;
        durationSec: number;
        segmentsUsed: Array<'intro' | 'main' | 'outro'>;
      }>('/api/templates/compose-video', {
        method: 'POST',
        body: JSON.stringify({
          templateId: tpl.id,
          introMediaUrl: tpl.introClip?.mediaUrl || '',
          mainMediaUrl: targetMainVideoUrl,
          outroMediaUrl: tpl.outroClip?.mediaUrl || '',
          overlayImageUrl: tpl.overlayImage?.mediaUrl || '',
          overlayPosition: tpl.overlayImage?.position || 'top-left',
          aspectRatio: tpl.aspectRatio,
          watermarkHandle: tpl.brandHandle,
          watermarkPosition: tpl.watermarkPosition,
        }),
      });
      const slug = tpl.brandHandle.replace(/^@+/, '') || 'higayon';
      const mergedFileName = `${slug}-gabungan-${tpl.aspectRatio.replace(':', 'x')}.mp4`;
      setMediaUrl(rendered.mediaUrl);
      setMediaType('video');
      setMediaUrlInput(rendered.mediaUrl);
      setMediaFileInfo({
        name: mergedFileName,
        byteSize: rendered.byteSize,
      });
      if (format === 'feed') {
        setFormat('short_video');
      }
      setTemplateNotice(
        `Video final (${rendered.segmentsUsed.map((s) => (s === 'intro' ? 'Pembuka' : s === 'main' ? 'Utama' : `Penutup ${tpl.brandHandle}`)).join(' → ')}) berdurasi ${rendered.durationSec.toFixed(1)} dtk siap diposting ke 6 akun.`
      );
      return { mediaUrl: rendered.mediaUrl, fileName: mergedFileName };
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menggabungkan video pembuka, utama, dan penutup.'
      );
      return null;
    } finally {
      setComposingTemplateVideo(false);
    }
  };

  const uploadMediaFile = async (file: File) => {
    setFormError(null);
    setTemplateNotice(null);
    setUploadingMedia(true);
    setDriveMedia(null);
    try {
      const payload = await uploadMediaFileChunked(file, {
        onProgress: setUploadProgress,
        onSessionReady: (handle) => {
          uploadAbortRef.current = handle;
        },
      });
      setMediaUrl(payload.mediaUrl);
      setMediaType(payload.mediaType);
      setMediaUrlInput(payload.mediaUrl);
      setMediaFileInfo({
        name: payload.fileName,
        byteSize: payload.byteSize,
      });
      if (payload.mediaType === 'video') {
        setRawMainVideo({
          mediaUrl: payload.mediaUrl,
          fileName: payload.fileName,
          byteSize: payload.byteSize,
        });
        if (format === 'feed') {
          setFormat('short_video');
        }
      } else {
        setRawMainVideo(null);
      }

      let finalMediaUrl = payload.mediaUrl;
      let finalFileName = payload.fileName;

      if (
        shouldAutoComposeTemplateOnUpload(
          activeTemplate,
          autoApplyTemplateOnUpload,
          payload.mediaType
        )
      ) {
        const merged = await runTemplateMerge(payload.mediaUrl);
        if (merged) {
          finalMediaUrl = merged.mediaUrl;
          finalFileName = merged.fileName;
        }
      }

      if (drive.accessToken && autoBackupToDrive) {
        await saveAttachedToDrive(finalMediaUrl, finalFileName);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unggah media gagal.');
    } finally {
      uploadAbortRef.current = null;
      setUploadingMedia(false);
      setUploadProgress(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleUploadTemplateClip = async (
    slot: 'intro' | 'outro',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !activeTemplate) return;
    setFormError(null);
    setTemplateNotice(null);
    setTemplateSlotUploading(slot);
    try {
      const uploaded = await uploadMediaFileChunked(file, { onlyVideo: false });
      const clip: VideoClipSlot = {
        mediaUrl: uploaded.mediaUrl,
        fileName: uploaded.fileName,
        byteSize: uploaded.byteSize,
        mediaType: uploaded.mediaType,
      };
      const updated = {
        ...activeTemplate,
        introClip: slot === 'intro' ? clip : activeTemplate.introClip,
        outroClip: slot === 'outro' ? clip : activeTemplate.outroClip,
      };
      const res = await apiRequest<{
        templates: VideoTemplateConfig[];
        activeTemplateId: string;
      }>('/api/templates', {
        method: 'POST',
        body: JSON.stringify({ ...updated, activate: true }),
      });
      onTemplatesUpdated(res);
      setTemplateNotice(
        `Video ${slot === 'intro' ? 'pembuka' : 'penutup akhir'} (${uploaded.fileName}) berhasil dipasang ke template ${activeTemplate.brandHandle}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah video template.');
    } finally {
      setTemplateSlotUploading(null);
      if (slot === 'intro' && introSlotInputRef.current) introSlotInputRef.current.value = '';
      if (slot === 'outro' && outroSlotInputRef.current) outroSlotInputRef.current.value = '';
    }
  };

  const handleGenerateInlineBumper = async (slot: 'intro' | 'outro') => {
    if (!activeTemplate) return;
    setFormError(null);
    setTemplateNotice(null);
    setTemplateSlotUploading(slot);
    try {
      const generated = await apiRequest<{ clip: VideoClipSlot }>(
        '/api/templates/generate-bumper',
        {
          method: 'POST',
          body: JSON.stringify({
            kind: slot,
            brandHandle: activeTemplate.brandHandle,
            titleText:
              slot === 'intro' ? activeTemplate.introTitle : activeTemplate.outroTitle,
            subtitleText:
              slot === 'intro'
                ? activeTemplate.introSubtitle
                : activeTemplate.outroSubtitle,
            theme: activeTemplate.theme,
            aspectRatio: activeTemplate.aspectRatio,
          }),
        }
      );
      const updated = {
        ...activeTemplate,
        introClip: slot === 'intro' ? generated.clip : activeTemplate.introClip,
        outroClip: slot === 'outro' ? generated.clip : activeTemplate.outroClip,
      };
      const res = await apiRequest<{
        templates: VideoTemplateConfig[];
        activeTemplateId: string;
      }>('/api/templates', {
        method: 'POST',
        body: JSON.stringify({ ...updated, activate: true }),
      });
      onTemplatesUpdated(res);
      setTemplateNotice(
        `Klip ${slot === 'intro' ? 'pembuka' : 'penutup akhir'} ${activeTemplate.brandHandle} siap digabungkan.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membuat klip template.');
    } finally {
      setTemplateSlotUploading(null);
    }
  };

  const handleComposeTemplateVideo = async () => {
    if (!activeTemplate) return;
    const sourceMainUrl =
      rawMainVideo?.mediaUrl || (mediaType === 'video' ? mediaUrl : '');
    const merged = await runTemplateMerge(sourceMainUrl);
    if (merged && drive.accessToken && autoBackupToDrive) {
      await saveAttachedToDrive(merged.mediaUrl, merged.fileName);
    }
  };

  const handleRestoreRawVideo = () => {
    if (!rawMainVideo) return;
    setMediaUrl(rawMainVideo.mediaUrl);
    setMediaType('video');
    setMediaUrlInput(rawMainVideo.mediaUrl);
    setMediaFileInfo({
      name: rawMainVideo.fileName,
      byteSize: rawMainVideo.byteSize,
    });
    setTemplateNotice('Dikembalikan ke video utama asli tanpa penggabungan template.');
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadMediaFile(file);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await uploadMediaFile(file);
  };

  const getDefaultScheduleString = () => {
    const dt = new Date(Date.now() + 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };

  const hasLengthOverflow = useMemo(
    () =>
      selectedPlatforms.some((p) =>
        validation.perPlatform[p].errors.some((e) => e.includes('melebihi batas'))
      ),
    [selectedPlatforms, validation]
  );

  const handleAutoFitOverrides = () => {
    const fitted = buildAutoFitOverrides(masterInput, selectedPlatforms);
    setPlatformOverrides(fitted);
    setShowOverrides(true);
    setFormError(null);
  };

  const handleApplyMediaUrl = () => {
    const trimmed = normalizeExternalUrlInput(mediaUrlInput);
    if (!trimmed) {
      setMediaUrl('');
      setMediaType('none');
      setMediaFileInfo(null);
      setDriveMedia(null);
      return;
    }
    if (
      !trimmed.startsWith('http://') &&
      !trimmed.startsWith('https://') &&
      !trimmed.startsWith('/')
    ) {
      setFormError('URL media harus dimulai dengan https:// atau http://.');
      return;
    }
    setFormError(null);
    const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(trimmed);
    setMediaUrl(trimmed);
    setMediaUrlInput(trimmed);
    setMediaType(isVideo ? 'video' : 'image');
    setMediaFileInfo(null);
    setDriveMedia(null);
  };

  const handleUseSampleImage = () => {
    setFormError(null);
    setMediaUrl(SAMPLE_MEDIA_URL);
    setMediaUrlInput(SAMPLE_MEDIA_URL);
    setMediaType('image');
    setMediaFileInfo({ name: 'studio-sample.jpg', byteSize: 0 });
    setRawMainVideo(null);
    setDriveMedia(null);
  };

  const handleClearMedia = () => {
    setMediaUrl('');
    setMediaUrlInput('');
    setMediaType('none');
    setMediaFileInfo(null);
    setRawMainVideo(null);
    setDriveMedia(null);
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setLastPublishedResult(null);

    if (scheduleEnabled && !scheduledFor) {
      setFormError('Pilih tanggal dan jam terbit terlebih dahulu, atau matikan opsi penjadwalan.');
      return;
    }

    const normalizedLink = normalizeExternalUrlInput(linkUrl);
    if (normalizedLink !== linkUrl) {
      setLinkUrl(normalizedLink);
    }

    let effectiveMediaUrl = mediaUrl;
    let effectiveMediaType = mediaType;
    const rawUrlInput = normalizeExternalUrlInput(mediaUrlInput);
    if (rawUrlInput && rawUrlInput !== mediaUrl) {
      if (
        !rawUrlInput.startsWith('http://') &&
        !rawUrlInput.startsWith('https://') &&
        !rawUrlInput.startsWith('/')
      ) {
        setFormError('URL media harus dimulai dengan https:// atau http://.');
        return;
      }
      effectiveMediaUrl = rawUrlInput;
      effectiveMediaType = /\.(mp4|webm|mov)(\?|$)/i.test(rawUrlInput) ? 'video' : 'image';
      setMediaUrl(effectiveMediaUrl);
      setMediaUrlInput(effectiveMediaUrl);
      setMediaType(effectiveMediaType);
    }

    const effectiveValidation = validatePostForPlatforms(
      {
        ...masterInput,
        linkUrl: normalizedLink,
        mediaUrl: effectiveMediaUrl,
        mediaType: effectiveMediaType,
      },
      selectedPlatforms,
      accounts
    );

    if (!effectiveValidation.valid) {
      const firstErr =
        effectiveValidation.globalErrors[0] ||
        selectedPlatforms
          .flatMap((p) => effectiveValidation.perPlatform[p].errors)
          .find(Boolean) ||
        'Periksa kembali isi postingan Anda.';
      setFormError(firstErr);
      return;
    }

    setPublishing(true);
    try {
      const res = await apiRequest<{ post: CrossPostRecord }>('/api/posts/publish', {
        method: 'POST',
        body: JSON.stringify({
          title,
          caption,
          hashtags,
          linkUrl: normalizedLink,
          mediaUrl: effectiveMediaUrl,
          mediaType: effectiveMediaType,
          driveMedia,
          format,
          scheduledFor: scheduleEnabled && scheduledFor ? scheduledFor : null,
          selectedPlatforms,
          platformOverrides,
        }),
      });

      setLastPublishedResult(res.post);
      onPostPublished(res.post);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      setTitle('');
      setCaption('');
      setHashtags('');
      setLinkUrl('');
      setPlatformOverrides({});
      setShowOverrides(false);
      setScheduleEnabled(false);
      setScheduledFor('');
      handleClearMedia();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menerbitkan postingan.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const activePreviewAccount = accountMap.get(previewPlatform) ?? null;
  const activePreviewText = composePlatformPayload(masterInput, previewPlatform);
  const activePreviewValidation = validation.perPlatform[previewPlatform];

  return (
    <div className="space-y-6">
      <BroadcastTopology
        accounts={accounts}
        selectedPlatforms={selectedPlatforms}
        publishing={publishing}
        onTogglePlatform={togglePlatform}
        onConnectAllSandbox={async () => {
          if (allSixConnected) {
            await onConnectAllSandbox();
          } else {
            onOpenBatchLogin();
          }
        }}
        onSelectAll={selectAllConnected}
        onOpenAccountsHub={onOpenAccountsHub}
        connectingAll={connectingAll}
      />

      {lastPublishedResult && (
        <div
          role="status"
          className="p-5 rounded-xl border border-emerald-200 bg-white space-y-3"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {lastPublishedResult.status === 'scheduled'
                    ? 'Postingan dijadwalkan & ditautkan ke akun target'
                    : 'Postingan terbit dan langsung terhubung ke akun media sosial'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lastPublishedResult.platformLinks.length} platform diproses secara serentak.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {onViewHistory && (
                <button
                  type="button"
                  onClick={onViewHistory}
                  className="text-xs font-semibold text-[#C83E1B] hover:underline whitespace-nowrap"
                >
                  Lihat Riwayat & Tautan
                </button>
              )}
              <button
                type="button"
                onClick={() => setLastPublishedResult(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Tutup
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {lastPublishedResult.platformLinks.map((link) => {
              const spec = PLATFORM_SPECS[link.platform];
              const deliveryLabel = getMediaDeliveryLabel(
                link.mediaType ?? lastPublishedResult.mediaType,
                link.status,
                link.mediaDelivered
              );
              return (
                <a
                  key={link.platform}
                  href={link.publishedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 hover:border-slate-300 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: spec.brandColor }}
                    >
                      <PlatformIcon platform={link.platform} className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {spec.name} · {link.accountHandle}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {link.status === 'failed'
                          ? link.errorMessage || 'Gagal'
                          : `${deliveryLabel} · ${link.externalPostId}`}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      link.status === 'failed'
                        ? 'text-red-600'
                        : 'text-emerald-700'
                    }`}
                  >
                    {link.status === 'scheduled'
                      ? 'Terjadwal'
                      : link.status === 'failed'
                        ? 'Gagal'
                        : 'Terhubung'}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      <form
        onSubmit={handlePublish}
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start"
      >
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Editor Konten Terpadu
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tulis satu kali, otomatis disesuaikan dan ditautkan ke semua akun pilihan.
              </p>
            </div>
            <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg shrink-0 w-full sm:w-auto">
              {(
                [
                  { id: 'feed', label: 'Feed' },
                  { id: 'short_video', label: 'Reels / Shorts' },
                  { id: 'carousel', label: 'Carousel' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id)}
                  className={`min-h-[38px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap ${
                    format === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">Isi cepat contoh kampanye:</span>
            <div className="flex flex-wrap items-center gap-2">
              {CAMPAIGN_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 font-medium transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2.5 text-sm text-red-700"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
              {hasLengthOverflow && (
                <button
                  type="button"
                  onClick={handleAutoFitOverrides}
                  className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 whitespace-nowrap shrink-0"
                >
                  Ringkas Otomatis (X/Threads)
                </button>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="post-title"
                className="text-xs font-medium text-slate-700"
              >
                Judul Konten (YouTube / TikTok / Highlight)
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {title.length}/100
              </span>
            </div>
            <input
              id="post-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Rilis Fitur Baru SatukanPost 2026"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="post-caption"
                className="text-xs font-medium text-slate-700"
              >
                Teks / Caption Utama
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {caption.length} karakter
              </span>
            </div>
            <textarea
              id="post-caption"
              rows={5}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Tulis cerita, pembaruan produk, atau pengumuman untuk YouTube, Instagram, TikTok, Threads, X, dan Facebook..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="post-hashtags"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Tagar (Hashtags)
              </label>
              <input
                id="post-hashtags"
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#konten #kreator #indonesia"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
              />
            </div>
            <div>
              <label
                htmlFor="post-link"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Tautan CTA (Opsional)
              </label>
              <div className="relative">
                <LinkIcon
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="post-link"
                  type="text"
                  inputMode="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onBlur={() => {
                    const norm = normalizeExternalUrlInput(linkUrl);
                    if (norm !== linkUrl) setLinkUrl(norm);
                  }}
                  placeholder="https://situsanda.id/promo"
                  className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Lampiran Media (Foto atau Video · Maks 1 GB)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Unggah berkas foto atau video hingga 1 GB"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{uploadingMedia ? 'Mengunggah...' : 'Unggah Foto / Video'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDriveModalOpen(true)}
                  disabled={uploadingMedia}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <HardDrive className="w-3.5 h-3.5 text-[#C83E1B]" aria-hidden="true" />
                  <span>Pilih dari Google Drive</span>
                </button>
                <button
                  type="button"
                  onClick={handleUseSampleImage}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pakai Foto Studio</span>
                </button>
                {mediaUrl && (
                  <button
                    type="button"
                    onClick={handleClearMedia}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-1 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            </div>

            {uploadingMedia && uploadProgress && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 tabular-nums">
                    Mengunggah media ({formatByteSize(uploadProgress.loaded)} /{' '}
                    {formatByteSize(uploadProgress.total)} · {uploadProgress.percent}%)
                  </span>
                  <button
                    type="button"
                    onClick={cancelCurrentUpload}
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

            {!mediaUrl && !uploadingMedia && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`p-4 rounded-xl border border-dashed text-center transition-colors ${
                  isDragOver
                    ? 'border-[#C83E1B] bg-orange-50/40'
                    : 'border-slate-300 bg-slate-50/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="w-full py-1 text-center space-y-1 focus-visible:outline-2 focus-visible:outline-[#C83E1B] rounded-lg"
                >
                  <p className="text-xs font-semibold text-slate-800">
                    Ketuk untuk pilih foto (PNG, JPG, WEBP, GIF) atau video (MP4, WEBM, MOV) — maks 1 GB
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Unggahan besar dikirim bertahap (streaming) & terhubung ke Google Drive serta akun YouTube, Instagram, TikTok, Threads, X, dan Facebook.
                  </p>
                </button>
              </div>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className="w-4 h-4 text-[#C83E1B] shrink-0" aria-hidden="true" />
                {drive.connected ? (
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBackupToDrive}
                      onChange={(e) => setAutoBackupToDrive(e.target.checked)}
                      className="rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B]"
                    />
                    <span>
                      Simpan otomatis unggahan ke Google Drive ({drive.profile?.emailAddress || 'Terhubung'})
                    </span>
                  </label>
                ) : (
                  <span className="text-slate-600">
                    Hubungkan Google Drive untuk memilih & mencadangkan media hingga 1 GB.
                  </span>
                )}
              </div>

              {!drive.connected && (
                <div className="shrink-0">
                  <GoogleSignInButton
                    onClick={() => void drive.connect()}
                    loading={drive.connecting}
                    label="Sign in with Google"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="URL media eksternal"
                value={mediaUrlInput}
                onChange={(e) => setMediaUrlInput(e.target.value)}
                onBlur={() => {
                  const trimmed = mediaUrlInput.trim();
                  if (
                    trimmed &&
                    trimmed !== mediaUrl &&
                    (trimmed.startsWith('http://') ||
                      trimmed.startsWith('https://') ||
                      trimmed.startsWith('/'))
                  ) {
                    handleApplyMediaUrl();
                  }
                }}
                placeholder="Atau tempel URL foto/video https://..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
              />
              <button
                type="button"
                onClick={handleApplyMediaUrl}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Terapkan URL
              </button>
            </div>

            {mediaUrl && (
              <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
                <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {mediaType === 'video' ? (
                      <Film className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-medium text-slate-900 truncate">
                      {mediaFileInfo?.name ||
                        (mediaType === 'video' ? 'Video terlampir' : 'Foto terlampir')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {mediaType === 'video' ? 'Video' : 'Foto'}
                      {mediaFileInfo && mediaFileInfo.byteSize > 0
                        ? ` · ${formatByteSize(mediaFileInfo.byteSize)}`
                        : ''}
                    </span>
                    {driveMedia ? (
                      <a
                        href={driveMedia.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
                      >
                        <HardDrive className="w-3 h-3" aria-hidden="true" />
                        <span>Di Google Drive</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : drive.connected && mediaUrl.startsWith('/api/media/') ? (
                      <button
                        type="button"
                        disabled={savingToDrive}
                        onClick={() =>
                          void saveAttachedToDrive(
                            mediaUrl,
                            mediaFileInfo?.name || 'satukanpost-media'
                          )
                        }
                        className="text-[11px] font-semibold text-[#C83E1B] hover:underline whitespace-nowrap disabled:opacity-50"
                      >
                        {savingToDrive ? 'Menyimpan ke Drive...' : 'Simpan ke Google Drive'}
                      </button>
                    ) : null}
                  </div>
                </div>
                {mediaType === 'video' ? (
                  <video
                    src={mediaUrl}
                    controls
                    className="w-full max-h-56 object-contain bg-slate-950"
                  />
                ) : (
                  <img
                    src={mediaUrl}
                    alt="Pratinjau media lampiran postingan"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-56 object-cover"
                  />
                )}
              </div>
            )}

            {activeTemplate && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Clapperboard className="w-4 h-4 text-[#C83E1B] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        Template Pembuka &amp; Penutup ({activeTemplate.brandHandle})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {activeTemplate.name} · {activeTemplate.aspectRatio}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowVideoTemplatePanel((v) => !v)}
                      aria-expanded={showVideoTemplatePanel}
                      className="text-xs font-medium text-slate-700 hover:text-slate-900 underline"
                    >
                      {showVideoTemplatePanel ? 'Sembunyikan' : 'Atur Pembuka & Penutup'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenTemplateStudio}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                    >
                      Desain Lengkap
                    </button>
                  </div>
                </div>

                {showVideoTemplatePanel && (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    {templates.length > 1 && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label
                          htmlFor="studio-template-select"
                          className="text-[11px] font-medium text-slate-600 whitespace-nowrap"
                        >
                          Pilih Desain Template:
                        </label>
                        <select
                          id="studio-template-select"
                          value={activeTemplate.id}
                          onChange={(e) => void onSelectActiveTemplate(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                        >
                          {templates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name} ({tpl.brandHandle})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <input
                      ref={introSlotInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                      onChange={(e) => void handleUploadTemplateClip('intro', e)}
                      className="hidden"
                      aria-label="Unggah gambar atau video pembuka template"
                    />
                    <input
                      ref={outroSlotInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                      onChange={(e) => void handleUploadTemplateClip('outro', e)}
                      className="hidden"
                      aria-label="Unggah gambar atau video penutup akhir template"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-slate-900">01. Pembuka</span>
                          <span
                            className={`text-[10px] font-mono ${
                              activeTemplate.introClip ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {activeTemplate.introClip ? 'Siap' : 'Kosong'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {activeTemplate.introClip?.fileName || 'Belum ada video pembuka'}
                        </p>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            disabled={templateSlotUploading === 'intro' || composingTemplateVideo}
                            onClick={() => introSlotInputRef.current?.click()}
                            className="flex-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {templateSlotUploading === 'intro' ? '...' : 'Unggah'}
                          </button>
                          <button
                            type="button"
                            disabled={templateSlotUploading === 'intro' || composingTemplateVideo}
                            onClick={() => void handleGenerateInlineBumper('intro')}
                            title="Buat klip pembuka otomatis"
                            className="px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-[#C83E1B] hover:bg-orange-50 whitespace-nowrap inline-flex items-center gap-1"
                          >
                            <Wand2 className="w-3 h-3" aria-hidden="true" />
                            <span>Otomatis</span>
                          </button>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-slate-900">02. Video Utama</span>
                          <span
                            className={`text-[10px] font-mono ${
                              mediaType === 'video' && mediaUrl ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {mediaType === 'video' && mediaUrl ? 'Siap' : 'Kosong'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {rawMainVideo
                            ? rawMainVideo.fileName
                            : mediaType === 'video' && mediaUrl
                              ? mediaFileInfo?.name || 'Video utama terlampir'
                              : 'Unggah di atas (maks 1 GB)'}
                        </p>
                        <button
                          type="button"
                          disabled={uploadingMedia}
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                        >
                          {mediaType === 'video' && mediaUrl ? 'Ganti Video Utama' : 'Pilih Video Utama'}
                        </button>
                      </div>

                      <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-slate-900 truncate">
                            03. Penutup {activeTemplate.brandHandle}
                          </span>
                          <span
                            className={`text-[10px] font-mono shrink-0 ${
                              activeTemplate.outroClip ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {activeTemplate.outroClip ? 'Siap' : 'Kosong'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {activeTemplate.outroClip?.fileName || 'Belum ada video penutup'}
                        </p>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            disabled={templateSlotUploading === 'outro' || composingTemplateVideo}
                            onClick={() => outroSlotInputRef.current?.click()}
                            className="flex-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {templateSlotUploading === 'outro' ? '...' : 'Unggah'}
                          </button>
                          <button
                            type="button"
                            disabled={templateSlotUploading === 'outro' || composingTemplateVideo}
                            onClick={() => void handleGenerateInlineBumper('outro')}
                            title="Buat klip penutup otomatis"
                            className="px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-[#C83E1B] hover:bg-orange-50 whitespace-nowrap inline-flex items-center gap-1"
                          >
                            <Wand2 className="w-3 h-3" aria-hidden="true" />
                            <span>Otomatis</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={autoApplyTemplateOnUpload}
                        onChange={(e) => setAutoApplyTemplateOnUpload(e.target.checked)}
                        className="rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B]"
                      />
                      <span>
                        Satu upload otomatis pasang Pembuka &amp; Penutup ({activeTemplate.brandHandle}) saat video diunggah
                      </span>
                    </label>

                    {composingTemplateVideo && (
                      <p role="status" className="text-xs text-[#C83E1B] font-medium">
                        Sedang menggabungkan Pembuka + Utama + Penutup ({activeTemplate.brandHandle})...
                      </p>
                    )}

                    {templateNotice && (
                      <p role="status" className="text-xs text-emerald-700 font-medium">
                        {templateNotice}
                      </p>
                    )}

                    {(() => {
                      const summary = buildTemplateTimelineSummary(
                        activeTemplate,
                        Boolean(rawMainVideo) || (mediaType === 'video' && Boolean(mediaUrl))
                      );
                      const hasAnyTemplateClip =
                        Boolean(activeTemplate.introClip?.mediaUrl) ||
                        Boolean(activeTemplate.outroClip?.mediaUrl) ||
                        Boolean(rawMainVideo) ||
                        (mediaType === 'video' && Boolean(mediaUrl));
                      const isShowingMerged =
                        rawMainVideo !== null && mediaUrl !== rawMainVideo.mediaUrl;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {summary.readyClipsCount}/3 segmen siap · Watermark {activeTemplate.brandHandle}
                            {activeTemplate.overlayImage
                              ? ` · Gambar tempel: ${activeTemplate.overlayImage.fileName}`
                              : ''}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {isShowingMerged && (
                              <button
                                type="button"
                                onClick={handleRestoreRawVideo}
                                disabled={composingTemplateVideo}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 whitespace-nowrap"
                              >
                                Pakai Video Asli
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!hasAnyTemplateClip || composingTemplateVideo}
                              onClick={() => void handleComposeTemplateVideo()}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Clapperboard className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
                              <span>
                                {composingTemplateVideo
                                  ? 'Menggabungkan Video (.mp4)...'
                                  : 'Gabungkan Pembuka + Utama + Penutup (.mp4)'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setShowOverrides((v) => !v)}
                aria-expanded={showOverrides}
                className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {showOverrides
                    ? 'Sembunyikan penyesuaian teks per platform'
                    : 'Sesuaikan teks khusus per platform (opsional)'}
                </span>
              </button>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setScheduleEnabled(checked);
                    if (checked && !scheduledFor) {
                      setScheduledFor(getDefaultScheduleString());
                    }
                  }}
                  className="rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B]"
                />
                <CalendarClock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Jadwalkan waktu terbit</span>
              </label>
            </div>

            {scheduleEnabled && (
              <div>
                <label
                  htmlFor="schedule-datetime"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tanggal & Jam Publikasi
                </label>
                <input
                  id="schedule-datetime"
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                />
              </div>
            )}

            {showOverrides && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {PLATFORM_ORDER.map((platform) => {
                  const spec = PLATFORM_SPECS[platform];
                  return (
                    <div key={platform}>
                      <label
                        htmlFor={`override-${platform}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Teks Khusus {spec.name} (maks {spec.maxCaptionLength})
                      </label>
                      <textarea
                        id={`override-${platform}`}
                        rows={2}
                        value={platformOverrides[platform] ?? ''}
                        onChange={(e) =>
                          setPlatformOverrides((prev) => ({
                            ...prev,
                            [platform]: e.target.value,
                          }))
                        }
                        placeholder={`Kosongkan untuk memakai teks utama (${spec.name})`}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#C83E1B]"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 space-y-5 sm:space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Target Akun Sekali Posting
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {selectedPlatforms.length} dipilih · {accounts.length}/6 terhubung
                </p>
              </div>
              {onOpenAccountsHub && (
                <button
                  type="button"
                  onClick={onOpenAccountsHub}
                  className="min-h-[36px] px-2 text-xs font-semibold text-[#C83E1B] hover:text-[#B03516] whitespace-nowrap"
                >
                  Hubungkan Semua Akun
                </button>
              )}
            </div>

            <label
              htmlFor="send-to-all-social"
              className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                allSixSelected
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : 'border-slate-200 bg-slate-50 hover:border-slate-300'
              }`}
            >
              <input
                id="send-to-all-social"
                type="checkbox"
                checked={allSixSelected}
                disabled={connectingAll}
                onChange={(e) => void handleToggleSendToAllSocial(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B]"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Kirim ke Semua Media Sosial (6/6 Akun)
                  </span>
                  <span
                    className={`text-[11px] font-mono font-medium whitespace-nowrap ${
                      allSixSelected ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {allSixSelected ? 'Aktif Semua' : 'Sebagian'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Tanda ini memastikan 1 postingan &amp; 1 upload langsung terhubung serta terposting ke YouTube, Instagram, TikTok, Threads, X, dan Facebook sekaligus.
                </p>
              </div>
            </label>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl sm:rounded-lg overflow-hidden">
              {PLATFORM_ORDER.map((platform) => {
                const spec = PLATFORM_SPECS[platform];
                const account = accountMap.get(platform);
                const isSelected = selectedPlatforms.includes(platform);
                const pValidation = validation.perPlatform[platform];

                return (
                  <div
                    key={platform}
                    className={`px-3.5 py-3 min-h-[52px] flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-slate-50/80' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        id={`target-${platform}`}
                        type="checkbox"
                        checked={isSelected}
                        disabled={!account}
                        onChange={() => togglePlatform(platform)}
                        aria-label={`Pilih target ${spec.name}`}
                        className="w-4 h-4 rounded border-slate-300 text-[#C83E1B] focus:ring-[#C83E1B] disabled:opacity-40"
                      />
                      <span
                        className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: spec.brandColor }}
                      >
                        <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                      </span>
                      <label
                        htmlFor={`target-${platform}`}
                        className="min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {spec.name}
                          {account && (
                            <span className="font-normal text-slate-500 font-mono">
                              {' · '}
                              {account.handle}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {account
                            ? `${account.connectionMode === 'oauth' ? 'OAuth Live' : 'Terhubung'} · ${pValidation.charCount}/${pValidation.charLimit} kar`
                            : 'Belum terhubung'}
                        </div>
                      </label>
                    </div>

                    {account ? (
                      <span
                        className={`text-[11px] font-medium whitespace-nowrap ${
                          !isSelected
                            ? 'text-slate-400'
                            : pValidation.errors.length > 0
                              ? 'text-red-600'
                              : pValidation.warnings.length > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                        }`}
                      >
                        {!isSelected
                          ? 'Dilewati'
                          : pValidation.errors.length > 0
                            ? 'Melebihi batas'
                            : pValidation.warnings.length > 0
                              ? 'Saran media'
                              : 'Siap'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Hubungkan akun ${spec.name}`}
                        onClick={() => onOpenConnectModal(platform)}
                        className="min-h-[36px] px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        Hubungkan
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {hasLengthOverflow && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs">
                <span className="text-amber-900">
                  Caption melebihi batas karakter X atau Threads.
                </span>
                <button
                  type="button"
                  onClick={handleAutoFitOverrides}
                  className="px-2.5 py-1.5 rounded-md bg-amber-900 text-white font-semibold hover:bg-amber-950 whitespace-nowrap shrink-0"
                >
                  Ringkas Otomatis
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={!isOnline || publishing || selectedPlatforms.length === 0}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#C83E1B] text-white text-sm font-semibold hover:bg-[#B03516] active:scale-[0.99] disabled:opacity-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {!isOnline
                  ? 'Offline — Sambungkan Internet'
                  : publishing
                    ? 'Mengirim ke semua akun...'
                    : scheduleEnabled
                      ? allSixSelected
                        ? 'Jadwalkan ke Semua 6 Medsos'
                        : `Jadwalkan ke ${selectedPlatforms.length} Akun`
                      : allSixSelected
                        ? '1 Upload · Posting ke Semua 6 Medsos'
                        : `Posting ke ${selectedPlatforms.length} Akun Sekaligus`}
              </span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Pratinjau Asli Platform
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {activePreviewValidation.charCount}/{activePreviewValidation.charLimit}
              </span>
            </div>

            <div
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
              role="tablist"
              aria-label="Pratinjau per platform"
            >
              {PLATFORM_ORDER.map((platform) => {
                const spec = PLATFORM_SPECS[platform];
                const isActive = previewPlatform === platform;
                return (
                  <button
                    key={platform}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setPreviewPlatform(platform)}
                    className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <PlatformIcon platform={platform} className="w-3.5 h-3.5 shrink-0" />
                    <span>{spec.name}</span>
                  </button>
                );
              })}
            </div>

            <PlatformPreviewFrame
              platform={previewPlatform}
              account={activePreviewAccount}
              title={title}
              formattedText={activePreviewText}
              mediaUrl={mediaUrl}
              mediaType={mediaType}
            />

            {(activePreviewValidation.errors.length > 0 ||
              activePreviewValidation.warnings.length > 0) && (
              <div className="pt-2 border-t border-slate-200 space-y-1">
                {activePreviewValidation.errors.map((errMsg, idx) => (
                  <p key={idx} className="text-[11px] text-red-600">
                    {errMsg}
                  </p>
                ))}
                {activePreviewValidation.warnings.map((warnMsg, idx) => (
                  <p key={idx} className="text-[11px] text-amber-700">
                    {warnMsg}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      </form>

      <GoogleDriveModal
        open={driveModalOpen}
        drive={drive}
        onClose={() => setDriveModalOpen(false)}
        onMediaImported={(imported) => {
          setFormError(null);
          setTemplateNotice(null);
          setMediaUrl(imported.mediaUrl);
          setMediaUrlInput(imported.mediaUrl);
          setMediaType(imported.mediaType);
          setMediaFileInfo({
            name: imported.driveMedia.fileName,
            byteSize: imported.byteSize,
          });
          setDriveMedia(imported.driveMedia);
          if (imported.mediaType === 'video') {
            setRawMainVideo({
              mediaUrl: imported.mediaUrl,
              fileName: imported.driveMedia.fileName,
              byteSize: imported.byteSize,
            });
            if (format === 'feed') {
              setFormat('short_video');
            }
            if (
              shouldAutoComposeTemplateOnUpload(
                activeTemplate,
                autoApplyTemplateOnUpload,
                imported.mediaType
              )
            ) {
              void runTemplateMerge(imported.mediaUrl);
            }
          } else {
            setRawMainVideo(null);
          }
        }}
      />
    </div>
  );
}
