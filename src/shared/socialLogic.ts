export type PlatformId =
  | 'youtube'
  | 'instagram'
  | 'tiktok'
  | 'threads'
  | 'x'
  | 'facebook';

export type ContentFormat = 'feed' | 'short_video' | 'carousel';

export type ConnectionMode = 'oauth' | 'sandbox';

export type PostStatus = 'published' | 'scheduled' | 'partial' | 'failed';

export type PlatformDispatchStatus = 'published' | 'scheduled' | 'failed';

export interface PlatformSpec {
  id: PlatformId;
  name: string;
  shortLabel: string;
  brandColor: string;
  maxTitleLength: number;
  maxCaptionLength: number;
  recommendedHashtags: number;
  supportsTextOnly: boolean;
  requiresMediaHint: string | null;
  aspectRatios: string[];
  oauthEnvKeys: readonly [string, string];
  developerPortalUrl: string;
  scopes: string[];
  defaultSandboxHandle: string;
  defaultSandboxName: string;
}

export interface ConnectedAccount {
  id: string;
  platform: PlatformId;
  handle: string;
  displayName: string;
  profileUrl: string;
  connectionMode: ConnectionMode;
  autoSelectByDefault: boolean;
  connectedAt: string;
  lastSyncedAt: string;
  scopes: string[];
}

export interface PlatformPostLink {
  platform: PlatformId;
  accountId: string;
  accountHandle: string;
  accountDisplayName: string;
  accountProfileUrl: string;
  externalPostId: string;
  publishedUrl: string;
  formattedText: string;
  status: PlatformDispatchStatus;
  connectionMode: ConnectionMode;
  dispatchedAt: string;
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaDelivered?: boolean;
  mediaNote?: string;
  errorMessage?: string;
}

export interface DriveMediaLink {
  fileId: string;
  fileName: string;
  webViewLink: string;
  sizeBytes?: number;
}

export interface CrossPostRecord {
  id: string;
  title: string;
  caption: string;
  hashtags: string;
  linkUrl: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  driveMedia?: DriveMediaLink | null;
  format: ContentFormat;
  status: PostStatus;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
  platformOverrides: Partial<Record<PlatformId, string>>;
  platformLinks: PlatformPostLink[];
}

export interface MasterPostInput {
  title: string;
  caption: string;
  hashtags: string;
  linkUrl: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  driveMedia?: DriveMediaLink | null;
  format: ContentFormat;
  scheduledFor: string | null;
  platformOverrides?: Partial<Record<PlatformId, string>>;
}

export interface PlatformValidationResult {
  platform: PlatformId;
  ready: boolean;
  charCount: number;
  charLimit: number;
  formattedText: string;
  warnings: string[];
  errors: string[];
}

export const PLATFORM_ORDER: readonly PlatformId[] = [
  'youtube',
  'instagram',
  'tiktok',
  'threads',
  'x',
  'facebook',
];

export const PLATFORM_SPECS: Record<PlatformId, PlatformSpec> = {
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    shortLabel: 'YT',
    brandColor: '#DC2626',
    maxTitleLength: 100,
    maxCaptionLength: 5000,
    recommendedHashtags: 5,
    supportsTextOnly: true,
    requiresMediaHint: 'Shorts / Video membutuhkan tautan atau berkas video untuk unggahan penuh; teks tetap diterbitkan ke Community.',
    aspectRatios: ['16:9', '9:16'],
    oauthEnvKeys: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'],
    developerPortalUrl: 'https://console.cloud.google.com/apis/credentials',
    scopes: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
    ],
    defaultSandboxHandle: '@SatukanStudioID',
    defaultSandboxName: 'Satukan Studio Channel',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    shortLabel: 'IG',
    brandColor: '#E1306C',
    maxTitleLength: 0,
    maxCaptionLength: 2200,
    recommendedHashtags: 8,
    supportsTextOnly: false,
    requiresMediaHint: 'Instagram membutuhkan minimal 1 gambar atau video (Feed / Reels).',
    aspectRatios: ['1:1', '4:5', '9:16'],
    oauthEnvKeys: ['INSTAGRAM_CLIENT_ID', 'INSTAGRAM_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    scopes: ['instagram_business_basic', 'instagram_business_content_publish'],
    defaultSandboxHandle: '@satukan.studio',
    defaultSandboxName: 'Satukan Studio Official',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    shortLabel: 'TT',
    brandColor: '#0F172A',
    maxTitleLength: 150,
    maxCaptionLength: 2200,
    recommendedHashtags: 5,
    supportsTextOnly: false,
    requiresMediaHint: 'TikTok membutuhkan media video atau foto carousel untuk publikasi.',
    aspectRatios: ['9:16', '1:1'],
    oauthEnvKeys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
    developerPortalUrl: 'https://developers.tiktok.com/apps/',
    scopes: ['user.info.basic', 'video.publish', 'video.upload'],
    defaultSandboxHandle: '@satukanstudio',
    defaultSandboxName: 'Satukan Studio',
  },
  threads: {
    id: 'threads',
    name: 'Threads',
    shortLabel: 'TH',
    brandColor: '#18181B',
    maxTitleLength: 0,
    maxCaptionLength: 500,
    recommendedHashtags: 3,
    supportsTextOnly: true,
    requiresMediaHint: null,
    aspectRatios: ['1:1', '4:5', '16:9'],
    oauthEnvKeys: ['THREADS_APP_ID', 'THREADS_APP_SECRET'],
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    scopes: ['threads_basic', 'threads_content_publish'],
    defaultSandboxHandle: '@satukan.studio',
    defaultSandboxName: 'Satukan Studio',
  },
  x: {
    id: 'x',
    name: 'X',
    shortLabel: 'X',
    brandColor: '#0F172A',
    maxTitleLength: 0,
    maxCaptionLength: 280,
    recommendedHashtags: 2,
    supportsTextOnly: true,
    requiresMediaHint: null,
    aspectRatios: ['16:9', '1:1'],
    oauthEnvKeys: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
    developerPortalUrl: 'https://developer.x.com/en/portal/dashboard',
    scopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
    defaultSandboxHandle: '@satukanstudio',
    defaultSandboxName: 'Satukan Studio',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    shortLabel: 'FB',
    brandColor: '#1877F2',
    maxTitleLength: 0,
    maxCaptionLength: 63206,
    recommendedHashtags: 3,
    supportsTextOnly: true,
    requiresMediaHint: null,
    aspectRatios: ['16:9', '1:1', '4:5'],
    oauthEnvKeys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
    developerPortalUrl: 'https://developers.facebook.com/apps/',
    scopes: ['pages_manage_posts', 'pages_read_engagement', 'public_profile'],
    defaultSandboxHandle: 'SatukanStudioID',
    defaultSandboxName: 'Satukan Studio Page',
  },
};

export function isPlatformId(value: string): value is PlatformId {
  return (PLATFORM_ORDER as readonly string[]).includes(value);
}

export function isRealOAuthCredentialValue(value: string | undefined | null): boolean {
  const trimmed = (value ?? '').trim();
  if (trimmed.length < 8) return false;
  if (/^(my_|your_|replace_|placeholder|example|dummy|test_|changeme|12345|00000|xxxxx)/i.test(trimmed)) {
    return false;
  }
  if (/^[0-9]+$/.test(trimmed) && trimmed.length < 10) {
    return false;
  }
  return true;
}

export function normalizeHandle(platform: PlatformId, rawHandle: string): string {
  const trimmed = rawHandle.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return PLATFORM_SPECS[platform].defaultSandboxHandle;
  }
  if (platform === 'facebook') {
    return trimmed.replace(/^@+/, '');
  }
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

export function buildProfileUrl(platform: PlatformId, handle: string): string {
  const clean = handle.replace(/^@+/, '').trim();
  switch (platform) {
    case 'youtube':
      return `https://www.youtube.com/@${clean}`;
    case 'instagram':
      return `https://www.instagram.com/${clean}/`;
    case 'tiktok':
      return `https://www.tiktok.com/@${clean}`;
    case 'threads':
      return `https://www.threads.net/@${clean}`;
    case 'x':
      return `https://x.com/${clean}`;
    case 'facebook':
      return `https://www.facebook.com/${clean}`;
  }
}

export function buildLinkedPostUrl(
  platform: PlatformId,
  handle: string,
  externalPostId: string
): string {
  const cleanHandle = handle.replace(/^@+/, '').trim() || 'account';
  const safeId = encodeURIComponent(externalPostId);
  switch (platform) {
    case 'youtube':
      return `https://www.youtube.com/watch?v=${safeId}`;
    case 'instagram':
      return `https://www.instagram.com/p/${safeId}/`;
    case 'tiktok':
      return `https://www.tiktok.com/@${cleanHandle}/video/${safeId}`;
    case 'threads':
      return `https://www.threads.net/@${cleanHandle}/post/${safeId}`;
    case 'x':
      return `https://x.com/${cleanHandle}/status/${safeId}`;
    case 'facebook':
      return `https://www.facebook.com/${cleanHandle}/posts/${safeId}`;
  }
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  const match172 = lower.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeMediaOrExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  // Allow same-origin relative uploaded/generated asset paths
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) {
    if (trimmed.includes('..')) return null;
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

export function normalizeExternalUrlInput(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function sanitizePlatformOverrides(
  raw: unknown
): Partial<Record<PlatformId, string>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: Partial<Record<PlatformId, string>> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (isPlatformId(key) && typeof val === 'string') {
      clean[key] = val;
    }
  }
  return clean;
}

export function parseJsonTextSafe(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }
}

export function formatHttpFailureMessage(
  status: number,
  parsedBody: unknown,
  fallbackMessage?: string
): string {
  if (
    parsedBody &&
    typeof parsedBody === 'object' &&
    'error' in parsedBody &&
    typeof (parsedBody as { error?: unknown }).error === 'string' &&
    (parsedBody as { error: string }).error.trim()
  ) {
    return (parsedBody as { error: string }).error.trim();
  }
  if (status === 401 || status === 403) {
    return 'Akses permintaan ditolak sementara. Silakan muat ulang halaman lalu coba kembali.';
  }
  if (status === 404) {
    return 'Layanan yang diminta tidak ditemukan di server. Silakan muat ulang aplikasi.';
  }
  if (status === 413) {
    return 'Ukuran data melebihi batas satu permintaan. Gunakan tombol Unggah Foto / Video (maks 1 GB).';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Server sedang memulai ulang atau sibuk. Tunggu beberapa detik lalu coba kembali.';
  }
  return (
    fallbackMessage ||
    `Terjadi gangguan server (kode ${status}). Silakan coba kembali.`
  );
}

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const MAX_MEDIA_BYTES = 1024 * 1024 * 1024; // 1 GB
export const MAX_IMAGE_BYTES = MAX_MEDIA_BYTES;
export const MAX_VIDEO_BYTES = MAX_MEDIA_BYTES;

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function validateMediaUpload(
  mimeType: string,
  byteLength: number
):
  | { valid: true; mediaType: 'image' | 'video'; ext: string }
  | { valid: false; error: string } {
  const normalizedMime = mimeType.toLowerCase().split(';')[0].trim();
  const extMap: Record<string, { mediaType: 'image' | 'video'; ext: string }> = {
    'image/png': { mediaType: 'image', ext: '.png' },
    'image/jpeg': { mediaType: 'image', ext: '.jpg' },
    'image/webp': { mediaType: 'image', ext: '.webp' },
    'image/gif': { mediaType: 'image', ext: '.gif' },
    'video/mp4': { mediaType: 'video', ext: '.mp4' },
    'video/webm': { mediaType: 'video', ext: '.webm' },
    'video/quicktime': { mediaType: 'video', ext: '.mov' },
  };

  const spec = extMap[normalizedMime];
  if (!spec) {
    return {
      valid: false,
      error: 'Format berkas harus foto (PNG, JPG, WEBP, GIF) atau video (MP4, WEBM, MOV).',
    };
  }

  if (byteLength <= 0) {
    return { valid: false, error: 'Berkas media kosong.' };
  }

  const maxBytes = spec.mediaType === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (byteLength > maxBytes) {
    return {
      valid: false,
      error: `Ukuran ${spec.mediaType === 'video' ? 'video' : 'foto'} maksimal 1 GB.`,
    };
  }

  return { valid: true, mediaType: spec.mediaType, ext: spec.ext };
}

export function resolvePublicMediaUrl(mediaUrl: string, appBaseUrl: string): string {
  const trimmed = mediaUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    const cleanBase = appBaseUrl.replace(/\/+$/, '');
    return `${cleanBase}${trimmed}`;
  }
  return trimmed;
}

export function getMediaDeliveryLabel(
  mediaType: 'none' | 'image' | 'video' | undefined,
  status: PlatformDispatchStatus,
  mediaDelivered?: boolean
): string {
  if (!mediaType || mediaType === 'none') {
    return status === 'scheduled' ? 'Teks terjadwal' : 'Teks terkirim';
  }
  const kind = mediaType === 'video' ? 'Video' : 'Foto';
  if (status === 'failed') {
    return `${kind} gagal dikirim`;
  }
  if (status === 'scheduled') {
    return `${kind} siap terbit`;
  }
  return mediaDelivered === false ? `${kind} belum terlampir` : `${kind} terkirim`;
}

export function normalizeHashtags(rawTags: string): string {
  const tokens = rawTags
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith('#') ? t : `#${t}`))
    .map((t) => t.replace(/[^#\p{L}\p{N}_]/gu, ''));

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tag of tokens) {
    const lower = tag.toLowerCase();
    if (tag.length > 1 && !seen.has(lower)) {
      seen.add(lower);
      unique.push(tag);
    }
  }
  return unique.join(' ');
}

export function composePlatformPayload(
  input: MasterPostInput,
  platform: PlatformId
): string {
  const override = input.platformOverrides?.[platform]?.trim();
  if (override) {
    return override;
  }

  const title = input.title.trim();
  const caption = input.caption.trim();
  const tags = normalizeHashtags(input.hashtags);
  const link = sanitizeExternalUrl(input.linkUrl) ?? '';

  if (platform === 'youtube') {
    const parts = [title, caption, tags, link].filter(Boolean);
    return parts.join('\n\n');
  }

  if (platform === 'x') {
    const parts = [caption || title, tags, link].filter(Boolean);
    return parts.join(' ').trim();
  }

  if (platform === 'threads') {
    const body = caption || title;
    const parts = [body, tags, link].filter(Boolean);
    return parts.join('\n\n');
  }

  const body = title && caption ? `${title}\n\n${caption}` : caption || title;
  const parts = [body, tags, link].filter(Boolean);
  return parts.join('\n\n');
}

export function fitTextToCharLimit(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  if (maxChars <= 3) return trimmed.slice(0, maxChars);

  const cutoff = maxChars - 1;
  const slice = trimmed.slice(0, cutoff);
  const lastSpace = slice.lastIndexOf(' ');
  const cleanCut =
    lastSpace >= Math.floor(cutoff * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cleanCut.trimEnd()}…`;
}

export function buildAutoFitOverrides(
  input: MasterPostInput,
  selectedPlatforms: PlatformId[]
): Partial<Record<PlatformId, string>> {
  const nextOverrides: Partial<Record<PlatformId, string>> = {
    ...(input.platformOverrides ?? {}),
  };
  const link = sanitizeExternalUrl(input.linkUrl) ?? '';
  const baseBody = (input.caption.trim() || input.title.trim()).trim();
  const tags = normalizeHashtags(input.hashtags);

  for (const platform of selectedPlatforms) {
    const spec = PLATFORM_SPECS[platform];
    const composed = composePlatformPayload(
      { ...input, platformOverrides: nextOverrides },
      platform
    );
    if (composed.length <= spec.maxCaptionLength) continue;

    if (link && link.length + 12 <= spec.maxCaptionLength) {
      const budget = spec.maxCaptionLength - link.length - 2;
      const bodyWithTags = [baseBody, tags].filter(Boolean).join(' ');
      const fittedBody = fitTextToCharLimit(bodyWithTags, budget);
      nextOverrides[platform] = fittedBody ? `${fittedBody} ${link}` : link.slice(0, spec.maxCaptionLength);
    } else {
      nextOverrides[platform] = fitTextToCharLimit(composed, spec.maxCaptionLength);
    }
  }

  return nextOverrides;
}

export function validatePostForPlatforms(
  input: MasterPostInput,
  selectedPlatforms: PlatformId[],
  connectedAccounts: ConnectedAccount[]
): {
  valid: boolean;
  globalErrors: string[];
  perPlatform: Record<PlatformId, PlatformValidationResult>;
} {
  const globalErrors: string[] = [];
  const hasAnyText = Boolean(input.title.trim() || input.caption.trim());
  const hasMedia = input.mediaType !== 'none' && Boolean(input.mediaUrl.trim());

  if (!hasAnyText && !hasMedia) {
    globalErrors.push('Isi judul atau teks postingan, atau lampirkan media terlebih dahulu.');
  }

  if (selectedPlatforms.length === 0) {
    globalErrors.push('Pilih minimal 1 akun media sosial terhubung sebagai target publikasi.');
  }

  if (input.linkUrl.trim() && !sanitizeExternalUrl(input.linkUrl)) {
    globalErrors.push('Tautan eksternal harus berupa URL http:// atau https:// publik yang valid.');
  }

  if (input.scheduledFor) {
    const ts = Date.parse(input.scheduledFor);
    if (Number.isNaN(ts)) {
      globalErrors.push('Format tanggal penjadwalan tidak valid.');
    }
  }

  const connectedMap = new Map<PlatformId, ConnectedAccount>();
  for (const acc of connectedAccounts) {
    connectedMap.set(acc.platform, acc);
  }

  const perPlatform = {} as Record<PlatformId, PlatformValidationResult>;

  for (const platform of PLATFORM_ORDER) {
    const spec = PLATFORM_SPECS[platform];
    const isSelected = selectedPlatforms.includes(platform);
    const formattedText = composePlatformPayload(input, platform);
    const charCount = formattedText.length;
    const charLimit = spec.maxCaptionLength;
    const errors: string[] = [];
    const warnings: string[] = [];

    if (isSelected) {
      if (!connectedMap.has(platform)) {
        errors.push(`Akun ${spec.name} belum terhubung.`);
      }
      if (charCount > charLimit) {
        errors.push(
          `Teks melebihi batas ${spec.name} (${charCount}/${charLimit} karakter). Gunakan penyesuaian teks khusus ${spec.name}.`
        );
      }
      if (!spec.supportsTextOnly && !hasMedia) {
        warnings.push(
          spec.requiresMediaHint ?? `${spec.name} disarankan menyertakan media.`
        );
      }
      if (platform === 'youtube' && input.title.trim().length > spec.maxTitleLength) {
        errors.push(
          `Judul YouTube melebihi ${spec.maxTitleLength} karakter.`
        );
      }
    }

    perPlatform[platform] = {
      platform,
      ready: errors.length === 0,
      charCount,
      charLimit,
      formattedText,
      warnings,
      errors,
    };
  }

  const hasPlatformErrors = selectedPlatforms.some(
    (p) => perPlatform[p].errors.length > 0
  );

  return {
    valid: globalErrors.length === 0 && !hasPlatformErrors,
    globalErrors,
    perPlatform,
  };
}

export function filterLinkedPosts(
  posts: CrossPostRecord[],
  filters: {
    platform: PlatformId | 'all';
    status: PostStatus | 'all';
    query: string;
  }
): CrossPostRecord[] {
  const q = filters.query.trim().toLowerCase();
  return posts.filter((post) => {
    if (filters.status !== 'all' && post.status !== filters.status) {
      return false;
    }
    if (filters.platform !== 'all') {
      const hasPlatform = post.platformLinks.some(
        (link) => link.platform === filters.platform
      );
      if (!hasPlatform) return false;
    }
    if (q) {
      const inTitle = post.title.toLowerCase().includes(q);
      const inCaption = post.caption.toLowerCase().includes(q);
      const inHashtags = post.hashtags.toLowerCase().includes(q);
      const inHandles = post.platformLinks.some((l) =>
        l.accountHandle.toLowerCase().includes(q)
      );
      if (!inTitle && !inCaption && !inHashtags && !inHandles) {
        return false;
      }
    }
    return true;
  });
}

export function computeWorkspaceMetrics(
  accounts: ConnectedAccount[],
  posts: CrossPostRecord[]
): {
  connectedCount: number;
  totalPlatforms: number;
  totalPosts: number;
  totalLinkedDeliveries: number;
  successfulDeliveries: number;
  scheduledPosts: number;
} {
  let totalLinkedDeliveries = 0;
  let successfulDeliveries = 0;
  let scheduledPosts = 0;

  for (const post of posts) {
    if (post.status === 'scheduled') {
      scheduledPosts += 1;
    }
    for (const link of post.platformLinks) {
      totalLinkedDeliveries += 1;
      if (link.status === 'published' || link.status === 'scheduled') {
        successfulDeliveries += 1;
      }
    }
  }

  return {
    connectedCount: accounts.length,
    totalPlatforms: PLATFORM_ORDER.length,
    totalPosts: posts.length,
    totalLinkedDeliveries,
    successfulDeliveries,
    scheduledPosts,
  };
}
