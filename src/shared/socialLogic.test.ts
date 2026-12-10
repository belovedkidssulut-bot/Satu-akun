import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MEDIA_BYTES,
  PLATFORM_ORDER,
  buildAutoFitOverrides,
  buildLinkedPostUrl,
  composePlatformPayload,
  computeWorkspaceMetrics,
  filterLinkedPosts,
  formatByteSize,
  formatHttpFailureMessage,
  getMediaDeliveryLabel,
  isRealOAuthCredentialValue,
  normalizeExternalUrlInput,
  normalizeHandle,
  normalizeHashtags,
  parseJsonTextSafe,
  resolvePublicMediaUrl,
  sanitizeExternalUrl,
  sanitizePlatformOverrides,
  validateMediaUpload,
  validatePostForPlatforms,
  type ConnectedAccount,
  type CrossPostRecord,
  type MasterPostInput,
} from './socialLogic';

test('PLATFORM_ORDER contains all 6 requested platforms', () => {
  assert.deepEqual(PLATFORM_ORDER, [
    'youtube',
    'instagram',
    'tiktok',
    'threads',
    'x',
    'facebook',
  ]);
});

test('normalizeHandle formats handles cleanly per platform', () => {
  assert.equal(normalizeHandle('x', 'satukan'), '@satukan');
  assert.equal(normalizeHandle('threads', '@creator.id'), '@creator.id');
  assert.equal(normalizeHandle('facebook', '@PageName'), 'PageName');
});

test('sanitizeExternalUrl rejects unsafe schemes and private network hosts', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,hi'), null);
  assert.equal(sanitizeExternalUrl('http://127.0.0.1:3000/test'), null);
  assert.equal(sanitizeExternalUrl('http://169.254.169.254/latest'), null);
  assert.equal(sanitizeExternalUrl('http://192.168.1.10/admin'), null);
  assert.equal(
    sanitizeExternalUrl('https://satukanpost.id/launch'),
    'https://satukanpost.id/launch'
  );
});

test('composePlatformPayload respects overrides and formats platform text', () => {
  const input: MasterPostInput = {
    title: 'Peluncuran Produk Baru',
    caption: 'Sekarang tersedia di seluruh kanal resmi kami.',
    hashtags: 'launch, #produkBaru Launch',
    linkUrl: 'https://example.com/produk',
    mediaUrl: '',
    mediaType: 'none',
    format: 'feed',
    scheduledFor: null,
    platformOverrides: {
      x: 'Produk baru sudah rilis! https://example.com/produk',
    },
  };

  assert.equal(
    composePlatformPayload(input, 'x'),
    'Produk baru sudah rilis! https://example.com/produk'
  );

  const ytText = composePlatformPayload(input, 'youtube');
  assert.match(ytText, /Peluncuran Produk Baru/);
  assert.match(ytText, /#launch #produkBaru/);
});

test('normalizeHashtags deduplicates case-insensitively and adds #', () => {
  assert.equal(normalizeHashtags('video, #Video #konten'), '#video #konten');
});

test('validatePostForPlatforms catches X 280-char limit and missing connection', () => {
  const longCaption = 'a'.repeat(300);
  const input: MasterPostInput = {
    title: '',
    caption: longCaption,
    hashtags: '',
    linkUrl: '',
    mediaUrl: '',
    mediaType: 'none',
    format: 'feed',
    scheduledFor: null,
  };

  const accounts: ConnectedAccount[] = [
    {
      id: 'acc_x',
      platform: 'x',
      handle: '@studio',
      displayName: 'Studio',
      profileUrl: 'https://x.com/studio',
      connectionMode: 'sandbox',
      autoSelectByDefault: true,
      connectedAt: '2026-12-05T00:00:00.000Z',
      lastSyncedAt: '2026-12-05T00:00:00.000Z',
      scopes: ['tweet.write'],
    },
  ];

  const result = validatePostForPlatforms(input, ['x', 'threads'], accounts);
  assert.equal(result.valid, false);
  assert.equal(result.perPlatform.x.ready, false);
  assert.equal(result.perPlatform.threads.ready, false);
});

test('buildLinkedPostUrl binds published content directly to account handle', () => {
  assert.equal(
    buildLinkedPostUrl('tiktok', '@satukan', 'vid123'),
    'https://www.tiktok.com/@satukan/video/vid123'
  );
  assert.equal(
    buildLinkedPostUrl('threads', '@satukan', 'th456'),
    'https://www.threads.net/@satukan/post/th456'
  );
  assert.equal(
    buildLinkedPostUrl('x', '@satukan', 'tw789'),
    'https://x.com/satukan/status/tw789'
  );
});

test('filterLinkedPosts and computeWorkspaceMetrics calculate accurate counts', () => {
  const accounts: ConnectedAccount[] = [
    {
      id: '1',
      platform: 'youtube',
      handle: '@yt',
      displayName: 'YT',
      profileUrl: 'https://youtube.com/@yt',
      connectionMode: 'sandbox',
      autoSelectByDefault: true,
      connectedAt: '2026-12-05T00:00:00Z',
      lastSyncedAt: '2026-12-05T00:00:00Z',
      scopes: [],
    },
  ];
  const posts: CrossPostRecord[] = [
    {
      id: 'p1',
      title: 'Campaign A',
      caption: 'Hello world',
      hashtags: '#promo',
      linkUrl: '',
      mediaUrl: '',
      mediaType: 'none',
      format: 'feed',
      status: 'published',
      scheduledFor: null,
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
      platformOverrides: {},
      platformLinks: [
        {
          platform: 'youtube',
          accountId: '1',
          accountHandle: '@yt',
          accountDisplayName: 'YT',
          accountProfileUrl: 'https://youtube.com/@yt',
          externalPostId: 'abc',
          publishedUrl: 'https://www.youtube.com/watch?v=abc',
          formattedText: 'Campaign A',
          status: 'published',
          connectionMode: 'sandbox',
          dispatchedAt: '2026-12-05T00:00:00Z',
        },
      ],
    },
  ];

  assert.equal(
    filterLinkedPosts(posts, { platform: 'youtube', status: 'all', query: '@yt' }).length,
    1
  );
  assert.equal(
    filterLinkedPosts(posts, { platform: 'instagram', status: 'all', query: '' }).length,
    0
  );

  const metrics = computeWorkspaceMetrics(accounts, posts);
  assert.equal(metrics.connectedCount, 1);
  assert.equal(metrics.totalPlatforms, 6);
  assert.equal(metrics.totalLinkedDeliveries, 1);
  assert.equal(metrics.successfulDeliveries, 1);
});

test('validateMediaUpload accepts images and videos up to 1 GB and rejects over 1 GB or unsupported types', () => {
  const img = validateMediaUpload('image/jpeg', 20 * 1024 * 1024);
  assert.equal(img.valid, true);
  if (img.valid) {
    assert.equal(img.mediaType, 'image');
    assert.equal(img.ext, '.jpg');
  }

  const vid1Gb = validateMediaUpload('video/mp4', MAX_MEDIA_BYTES);
  assert.equal(vid1Gb.valid, true);
  if (vid1Gb.valid) {
    assert.equal(vid1Gb.mediaType, 'video');
    assert.equal(vid1Gb.ext, '.mp4');
  }

  const badType = validateMediaUpload('text/plain', 100);
  assert.equal(badType.valid, false);

  const over1GbImg = validateMediaUpload('image/png', MAX_MEDIA_BYTES + 1);
  assert.equal(over1GbImg.valid, false);

  const over1GbVid = validateMediaUpload('video/mp4', MAX_MEDIA_BYTES + 1024);
  assert.equal(over1GbVid.valid, false);

  assert.equal(formatByteSize(MAX_MEDIA_BYTES), '1.00 GB');
  assert.equal(formatByteSize(25 * 1024 * 1024), '25.0 MB');
});

test('resolvePublicMediaUrl turns local uploaded paths into public APP_URL URLs', () => {
  assert.equal(
    resolvePublicMediaUrl('/api/media/abc.mp4', 'https://app.example.run.app/'),
    'https://app.example.run.app/api/media/abc.mp4'
  );
  assert.equal(
    resolvePublicMediaUrl('https://cdn.example.com/pic.jpg', 'https://app.example.run.app'),
    'https://cdn.example.com/pic.jpg'
  );
});

test('getMediaDeliveryLabel produces accurate photo/video delivery status labels', () => {
  assert.equal(getMediaDeliveryLabel('image', 'published', true), 'Foto terkirim');
  assert.equal(getMediaDeliveryLabel('video', 'published', true), 'Video terkirim');
  assert.equal(getMediaDeliveryLabel('video', 'failed', false), 'Video gagal dikirim');
  assert.equal(getMediaDeliveryLabel('none', 'published', false), 'Teks terkirim');
});

test('buildAutoFitOverrides shortens long text to fit X and Threads while keeping CTA link', () => {
  const longText =
    'Hari ini kami merilis koleksi produk terbaru yang dirancang khusus untuk para kreator video, fotografer, dan penulis konten di seluruh Indonesia agar bisa berkarya lebih cepat dan efisien setiap hari tanpa kendala teknis sama sekali. '.repeat(
      3
    );
  const input: MasterPostInput = {
    title: 'Rilis Produk',
    caption: longText,
    hashtags: '#kreator #indonesia',
    linkUrl: 'https://satukanpost.id/rilis',
    mediaUrl: '',
    mediaType: 'none',
    format: 'feed',
    scheduledFor: null,
  };

  const overrides = buildAutoFitOverrides(input, ['youtube', 'x', 'threads', 'facebook']);
  assert.equal(overrides.youtube, undefined);
  assert.equal(overrides.facebook, undefined);
  assert.ok(overrides.x && overrides.x.length <= 280);
  assert.ok(overrides.x?.includes('https://satukanpost.id/rilis'));
  assert.ok(overrides.threads && overrides.threads.length <= 500);
});

test('isRealOAuthCredentialValue rejects dummy placeholder secrets like 12345', () => {
  assert.equal(isRealOAuthCredentialValue(''), false);
  assert.equal(isRealOAuthCredentialValue('12345'), false);
  assert.equal(isRealOAuthCredentialValue('MY_YOUTUBE_CLIENT_ID'), false);
  assert.equal(isRealOAuthCredentialValue('placeholder_secret_123'), false);
  assert.equal(isRealOAuthCredentialValue('649334202799-o9js31qksjmnvbadtglm07i1uftjejce.apps.googleusercontent.com'), true);
  assert.equal(isRealOAuthCredentialValue('GOCSPX-realSecretValue9876'), true);
});

test('parseJsonTextSafe and formatHttpFailureMessage handle HTML or empty errors cleanly', () => {
  assert.equal(parseJsonTextSafe(''), null);
  assert.equal(parseJsonTextSafe('<!doctype html><html>502</html>'), null);
  assert.deepEqual(parseJsonTextSafe('{"error":"Gagal validasi"}'), {
    error: 'Gagal validasi',
  });

  assert.equal(
    formatHttpFailureMessage(400, { error: 'Judul terlalu panjang' }),
    'Judul terlalu panjang'
  );
  assert.match(formatHttpFailureMessage(502, null), /Server sedang memulai ulang/);
  assert.match(formatHttpFailureMessage(413, null), /1 GB/);
  assert.doesNotMatch(formatHttpFailureMessage(500, null), /Permintaan gagal/);
});

test('normalizeExternalUrlInput and sanitizePlatformOverrides sanitize inputs safely', () => {
  assert.equal(normalizeExternalUrlInput('instagram.com/satukan'), 'https://instagram.com/satukan');
  assert.equal(normalizeExternalUrlInput('https://youtube.com/@test'), 'https://youtube.com/@test');
  assert.equal(normalizeExternalUrlInput('/api/media/a.jpg'), '/api/media/a.jpg');

  const clean = sanitizePlatformOverrides({
    x: 'Teks singkat X',
    unknown: 'ignored',
    threads: 123,
  });
  assert.deepEqual(clean, { x: 'Teks singkat X' });
  assert.deepEqual(sanitizePlatformOverrides(null), {});
});



