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
  authVerified?: boolean;
  loginIdentifier?: string;
  loggedInAt?: string;
}

export function isAccountLoggedIn(
  account: ConnectedAccount | null | undefined
): boolean {
  return Boolean(account && account.authVerified === true);
}

export function validateAccountLoginInput(payload: {
  loginIdentifier?: string;
  password?: string;
}): { valid: true; loginIdentifier: string } | { valid: false; error: string } {
  const identifier = (payload.loginIdentifier ?? '').trim();
  const password = payload.password ?? '';
  if (identifier.length < 3) {
    return {
      valid: false,
      error: 'Masukkan email, username, atau nomor HP login akun media sosial (minimal 3 karakter).',
    };
  }
  if (password.trim().length < 4) {
    return {
      valid: false,
      error: 'Masukkan kata sandi akun media sosial (minimal 4 karakter) untuk verifikasi login.',
    };
  }
  return { valid: true, loginIdentifier: identifier.slice(0, 120) };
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
    defaultSandboxHandle: '@higayon',
    defaultSandboxName: 'Higayon Channel',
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
    defaultSandboxHandle: '@higayon',
    defaultSandboxName: 'Higayon Official',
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
    defaultSandboxHandle: '@higayon',
    defaultSandboxName: 'Higayon',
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
    defaultSandboxHandle: '@higayon',
    defaultSandboxName: 'Higayon',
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
    defaultSandboxHandle: '@higayon',
    defaultSandboxName: 'Higayon',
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
    defaultSandboxHandle: 'higayon',
    defaultSandboxName: 'Higayon Page',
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
  let cleaned = rawHandle.trim();
  if (!cleaned) {
    return PLATFORM_SPECS[platform].defaultSandboxHandle;
  }

  // If user pasted a profile URL into the handle input, extract the handle segment cleanly
  if (
    /^https?:\/\//i.test(cleaned) ||
    /^(www\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|threads\.net|x\.com|twitter\.com|facebook\.com|fb\.com)\//i.test(
      cleaned
    )
  ) {
    try {
      const candidate = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
      const parsed = new URL(candidate);
      const segments = parsed.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const skipPrefixes = new Set(['c', 'user', 'channel', 'channelid', 'u', 'p', 'profile.php']);
      const picked =
        segments.find((s) => s.startsWith('@')) ||
        segments.find((s) => !skipPrefixes.has(s.toLowerCase())) ||
        '';
      if (picked) {
        cleaned = picked;
      }
    } catch {
      // fall through to standard handle normalization
    }
  }

  const trimmed = cleaned.replace(/\s+/g, '').replace(/^\/+|\/+$/g, '');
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

export function resolveAccountProfileUrl(
  platform: PlatformId,
  normalizedHandle: string,
  rawProfileUrl?: string | null
): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = (rawProfileUrl ?? '').trim();
  if (!trimmed || trimmed.startsWith('@')) {
    return { valid: true, url: buildProfileUrl(platform, normalizedHandle) };
  }
  const normalizedUrl = normalizeExternalUrlInput(trimmed);
  const sanitized = sanitizeExternalUrl(normalizedUrl);
  if (!sanitized) {
    return {
      valid: false,
      error: 'URL profil harus menggunakan skema http:// atau https:// publik yang valid.',
    };
  }
  return { valid: true, url: sanitized };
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
    return 'Login atau akses akun diperlukan terlebih dahulu. Silakan login lalu coba kembali.';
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
    globalErrors.push('Pilih minimal 1 akun media sosial yang sudah login sebagai target publikasi.');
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
      const account = connectedMap.get(platform);
      if (!account || !isAccountLoggedIn(account)) {
        errors.push(`Akun ${spec.name} wajib login terlebih dahulu sebelum posting.`);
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

export type VideoTemplateTheme =
  | 'obsidian'
  | 'terracotta'
  | 'minimal_light'
  | 'gold_cinema';

export type VideoTemplateAspectRatio = '9:16' | '16:9' | '1:1';

export type VideoWatermarkPosition =
  | 'bottom-right'
  | 'top-right'
  | 'bottom-left'
  | 'none';

export type TemplateOverlayPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export interface VideoClipSlot {
  mediaUrl: string;
  fileName: string;
  byteSize: number;
  mediaType?: 'image' | 'video';
  durationSec?: number;
  driveMedia?: DriveMediaLink | null;
}

export interface TemplateOverlayImage {
  mediaUrl: string;
  fileName: string;
  byteSize: number;
  position: TemplateOverlayPosition;
}

export interface VideoTemplateConfig {
  id: string;
  name: string;
  brandHandle: string;
  theme: VideoTemplateTheme;
  aspectRatio: VideoTemplateAspectRatio;
  watermarkPosition: VideoWatermarkPosition;
  introTitle: string;
  introSubtitle: string;
  outroTitle: string;
  outroSubtitle: string;
  introClip: VideoClipSlot | null;
  outroClip: VideoClipSlot | null;
  overlayImage?: TemplateOverlayImage | null;
  isDefault?: boolean;
  updatedAt: string;
}

export function isTemplateOverlayPosition(
  value: string
): value is TemplateOverlayPosition {
  return (
    value === 'top-left' ||
    value === 'top-right' ||
    value === 'bottom-left' ||
    value === 'bottom-right' ||
    value === 'center'
  );
}

export function inferClipMediaType(
  slot: Pick<VideoClipSlot, 'mediaUrl' | 'fileName' | 'mediaType'> | null | undefined
): 'image' | 'video' {
  if (!slot) return 'video';
  if (slot.mediaType === 'image' || slot.mediaType === 'video') {
    return slot.mediaType;
  }
  const probe = `${slot.mediaUrl} ${slot.fileName}`.toLowerCase();
  if (/\.(png|jpe?g|webp|gif)(\?|#|$|\s)/i.test(probe)) {
    return 'image';
  }
  return 'video';
}

export function findMissingLoginPlatforms(
  accounts: ConnectedAccount[]
): PlatformId[] {
  const loggedInSet = new Set(
    accounts.filter((a) => isAccountLoggedIn(a)).map((a) => a.platform)
  );
  return PLATFORM_ORDER.filter((platform) => !loggedInSet.has(platform));
}

export const DEFAULT_TEMPLATE_HANDLE = '@higayon';

export const VIDEO_TEMPLATE_THEMES: Record<
  VideoTemplateTheme,
  {
    id: VideoTemplateTheme;
    label: string;
    bgHex: string;
    accentHex: string;
    textHex: string;
    subtextHex: string;
    ffmpegBgHex: string;
    ffmpegAccentHex: string;
    ffmpegTextHex: string;
  }
> = {
  obsidian: {
    id: 'obsidian',
    label: 'Editorial Gelap',
    bgHex: '#0B0F17',
    accentHex: '#C83E1B',
    textHex: '#FFFFFF',
    subtextHex: '#CBD5E1',
    ffmpegBgHex: '0x0B0F17',
    ffmpegAccentHex: '0xC83E1B',
    ffmpegTextHex: 'white',
  },
  terracotta: {
    id: 'terracotta',
    label: 'Studio Terracotta',
    bgHex: '#231410',
    accentHex: '#F97316',
    textHex: '#FFF7ED',
    subtextHex: '#FED7AA',
    ffmpegBgHex: '0x231410',
    ffmpegAccentHex: '0xF97316',
    ffmpegTextHex: 'white',
  },
  minimal_light: {
    id: 'minimal_light',
    label: 'Minimalis Terang',
    bgHex: '#F8FAFC',
    accentHex: '#C83E1B',
    textHex: '#0F172A',
    subtextHex: '#475569',
    ffmpegBgHex: '0xF8FAFC',
    ffmpegAccentHex: '0xC83E1B',
    ffmpegTextHex: '0x0F172A',
  },
  gold_cinema: {
    id: 'gold_cinema',
    label: 'Sinematik Emas',
    bgHex: '#111113',
    accentHex: '#D97706',
    textHex: '#FEF3C7',
    subtextHex: '#D4D4D8',
    ffmpegBgHex: '0x111113',
    ffmpegAccentHex: '0xD97706',
    ffmpegTextHex: '0xFEF3C7',
  },
};

export function normalizeTemplateHandle(rawHandle: string): string {
  const cleaned = rawHandle.trim().replace(/\s+/g, '');
  if (!cleaned) return DEFAULT_TEMPLATE_HANDLE;
  return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
}

export function isVideoTemplateTheme(value: string): value is VideoTemplateTheme {
  return (
    value === 'obsidian' ||
    value === 'terracotta' ||
    value === 'minimal_light' ||
    value === 'gold_cinema'
  );
}

export function isVideoTemplateAspectRatio(
  value: string
): value is VideoTemplateAspectRatio {
  return value === '9:16' || value === '16:9' || value === '1:1';
}

export function isVideoWatermarkPosition(
  value: string
): value is VideoWatermarkPosition {
  return (
    value === 'bottom-right' ||
    value === 'top-right' ||
    value === 'bottom-left' ||
    value === 'none'
  );
}

export function getTemplateResolution(aspectRatio: VideoTemplateAspectRatio): {
  width: number;
  height: number;
  label: string;
} {
  switch (aspectRatio) {
    case '9:16':
      return { width: 720, height: 1280, label: 'Vertikal 9:16 (Reels / TikTok / Shorts)' };
    case '1:1':
      return { width: 720, height: 720, label: 'Persegi 1:1 (Feed Instagram / Threads / FB)' };
    case '16:9':
    default:
      return { width: 1280, height: 720, label: 'Lanskap 16:9 (YouTube / X)' };
  }
}

export function createDefaultVideoTemplates(): VideoTemplateConfig[] {
  const now = '2026-12-15T00:00:00.000Z';
  return [
    {
      id: 'tpl_higayon_vertical',
      name: 'Higayon Reels & Shorts (9:16)',
      brandHandle: '@higayon',
      theme: 'obsidian',
      aspectRatio: '9:16',
      watermarkPosition: 'bottom-right',
      introTitle: 'HIGAYON STUDIO',
      introSubtitle: 'Karya Visual & Cerita Harian · @higayon',
      outroTitle: 'Terima Kasih Telah Menonton',
      outroSubtitle: 'Ikuti terus pembaruan kami di @higayon',
      introClip: null,
      outroClip: null,
      overlayImage: null,
      isDefault: true,
      updatedAt: now,
    },
    {
      id: 'tpl_higayon_youtube',
      name: 'Higayon YouTube Sinematik (16:9)',
      brandHandle: '@higayon',
      theme: 'gold_cinema',
      aspectRatio: '16:9',
      watermarkPosition: 'top-right',
      introTitle: '@higayon',
      introSubtitle: 'Serial Edukasi & Produksi Kreatif',
      outroTitle: 'Subscribe & Aktifkan Notifikasi',
      outroSubtitle: 'Temukan konten lainnya bersama @higayon',
      introClip: null,
      outroClip: null,
      overlayImage: null,
      updatedAt: now,
    },
    {
      id: 'tpl_higayon_square',
      name: 'Higayon Minimalis Feed (1:1)',
      brandHandle: '@higayon',
      theme: 'minimal_light',
      aspectRatio: '1:1',
      watermarkPosition: 'bottom-left',
      introTitle: 'Edisi @higayon',
      introSubtitle: 'Sorotan Mingguan Lintas Platform',
      outroTitle: 'Simpan & Bagikan Postingan Ini',
      outroSubtitle: 'Terhubung resmi dengan @higayon',
      introClip: null,
      outroClip: null,
      overlayImage: null,
      updatedAt: now,
    },
  ];
}

export function validateVideoTemplate(
  tpl: Partial<VideoTemplateConfig>
): { valid: true } | { valid: false; error: string } {
  const name = (tpl.name ?? '').trim();
  if (!name) {
    return { valid: false, error: 'Nama template video wajib diisi.' };
  }
  if (name.length > 80) {
    return { valid: false, error: 'Nama template maksimal 80 karakter.' };
  }
  const handle = normalizeTemplateHandle(tpl.brandHandle ?? '');
  if (handle.length > 40) {
    return { valid: false, error: 'Handle watermark maksimal 40 karakter.' };
  }
  if (tpl.introClip?.mediaUrl && !sanitizeMediaOrExternalUrl(tpl.introClip.mediaUrl)) {
    return { valid: false, error: 'URL media pembuka (intro) tidak valid.' };
  }
  if (tpl.outroClip?.mediaUrl && !sanitizeMediaOrExternalUrl(tpl.outroClip.mediaUrl)) {
    return { valid: false, error: 'URL media penutup (outro) tidak valid.' };
  }
  if (tpl.overlayImage?.mediaUrl && !sanitizeMediaOrExternalUrl(tpl.overlayImage.mediaUrl)) {
    return { valid: false, error: 'URL gambar tempel/logo template tidak valid.' };
  }
  return { valid: true };
}

export function buildTemplateTimelineSummary(
  tpl: VideoTemplateConfig,
  hasMainVideo: boolean
): {
  stages: Array<{
    key: 'intro' | 'main' | 'outro';
    label: string;
    ready: boolean;
    detail: string;
  }>;
  readyClipsCount: number;
  canAssemble: boolean;
} {
  const hasIntro = Boolean(tpl.introClip?.mediaUrl);
  const hasOutro = Boolean(tpl.outroClip?.mediaUrl);
  const hasOverlay = Boolean(tpl.overlayImage?.mediaUrl);
  const stages = [
    {
      key: 'intro' as const,
      label: '01. Pembuka (Gambar / Video)',
      ready: hasIntro,
      detail: hasIntro
        ? `${inferClipMediaType(tpl.introClip) === 'image' ? 'Gambar' : 'Video'} · ${tpl.introClip!.fileName}`
        : `Opsional · Belum ada gambar/video pembuka`,
    },
    {
      key: 'main' as const,
      label: '02. Video Konten Utama',
      ready: hasMainVideo,
      detail: hasMainVideo
        ? hasOverlay
          ? `Video utama siap + gambar tempel ${tpl.overlayImage!.fileName}`
          : 'Video utama siap digabungkan'
        : 'Unggah video utama di editor template atau Studio Posting',
    },
    {
      key: 'outro' as const,
      label: `03. Penutup (${tpl.brandHandle})`,
      ready: hasOutro,
      detail: hasOutro
        ? `${inferClipMediaType(tpl.outroClip) === 'image' ? 'Gambar' : 'Video'} · ${tpl.outroClip!.fileName}`
        : `Opsional · Penutup akhir ${tpl.brandHandle}`,
    },
  ];
  const readyClipsCount =
    (hasIntro ? 1 : 0) + (hasMainVideo ? 1 : 0) + (hasOutro ? 1 : 0);
  const canAssemble =
    hasMainVideo &&
    (hasIntro || hasOutro || hasOverlay || tpl.watermarkPosition !== 'none');

  return {
    stages,
    readyClipsCount,
    canAssemble,
  };
}

export function shouldAutoComposeTemplateOnUpload(
  tpl: VideoTemplateConfig | null | undefined,
  autoApplyEnabled: boolean,
  mediaType: 'none' | 'image' | 'video'
): boolean {
  if (!autoApplyEnabled || mediaType !== 'video' || !tpl) {
    return false;
  }
  return Boolean(
    tpl.introClip?.mediaUrl ||
      tpl.outroClip?.mediaUrl ||
      tpl.overlayImage?.mediaUrl
  );
}

export interface UnifiedSocialHub {
  masterName: string;
  slug: string;
  updatedAt: string;
}

export interface ParsedSocialAddressItem {
  platform: PlatformId;
  handle: string;
  displayName: string;
  profileUrl: string;
}

export function buildUnifiedHubSlug(
  masterName: string,
  fallbackHandle?: string
): string {
  const base = (fallbackHandle || masterName || 'higayon')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'higayon';
}

export function buildUnifiedHubUrl(appBaseUrl: string, slug: string): string {
  const cleanBase = appBaseUrl.replace(/\/+$/, '');
  const cleanSlug = encodeURIComponent(buildUnifiedHubSlug(slug));
  return `${cleanBase}/?hub=${cleanSlug}`;
}

export function parseAndLinkSocialAddresses(
  entries: Partial<Record<PlatformId, string>>,
  opts?: { masterName?: string }
):
  | {
      valid: true;
      masterName: string;
      slug: string;
      items: ParsedSocialAddressItem[];
    }
  | {
      valid: false;
      firstError: string;
      errors: Partial<Record<PlatformId, string>>;
    } {
  const masterName = (opts?.masterName ?? '').trim() || 'Higayon Studio';
  const errors: Partial<Record<PlatformId, string>> = {};
  const items: ParsedSocialAddressItem[] = [];

  for (const platform of PLATFORM_ORDER) {
    const spec = PLATFORM_SPECS[platform];
    const rawValue = (entries[platform] ?? '').trim();

    if (!rawValue) {
      errors[platform] = `Alamat ${spec.name} wajib diisi (URL profil atau @username).`;
      continue;
    }

    const handle = normalizeHandle(platform, rawValue);
    const looksLikeUrl =
      /^[a-z][a-z0-9+.-]*:/i.test(rawValue) ||
      /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(rawValue) ||
      rawValue.includes('/');

    const resolved = resolveAccountProfileUrl(
      platform,
      handle,
      looksLikeUrl ? rawValue : ''
    );
    if (!resolved.valid) {
      errors[platform] = `${spec.name}: ${resolved.error}`;
      continue;
    }

    items.push({
      platform,
      handle,
      displayName: masterName || spec.defaultSandboxName,
      profileUrl: resolved.url,
    });
  }

  const firstError = Object.values(errors).find(Boolean);
  if (firstError) {
    return { valid: false, firstError, errors };
  }

  const slug = buildUnifiedHubSlug(
    masterName,
    items.find((i) => i.platform === 'youtube')?.handle || items[0]?.handle
  );

  return {
    valid: true,
    masterName,
    slug,
    items,
  };
}
