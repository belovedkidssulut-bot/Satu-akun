import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MEDIA_BYTES,
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildAutoFitOverrides,
  buildLinkedPostUrl,
  buildTemplateTimelineSummary,
  buildUnifiedHubSlug,
  buildUnifiedHubUrl,
  composePlatformPayload,
  computeWorkspaceMetrics,
  createDefaultVideoTemplates,
  filterLinkedPosts,
  findMissingLoginPlatforms,
  formatByteSize,
  formatHttpFailureMessage,
  getMediaDeliveryLabel,
  getTemplateResolution,
  inferClipMediaType,
  isAccountLoggedIn,
  isRealOAuthCredentialValue,
  normalizeExternalUrlInput,
  normalizeHandle,
  normalizeHashtags,
  normalizeTemplateHandle,
  parseAndLinkSocialAddresses,
  parseJsonTextSafe,
  resolveAccountProfileUrl,
  resolvePublicMediaUrl,
  sanitizeExternalUrl,
  sanitizePlatformOverrides,
  shouldAutoComposeTemplateOnUpload,
  validateAccountLoginInput,
  validateMediaUpload,
  validatePostForPlatforms,
  validateVideoTemplate,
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

test('normalizeHandle formats handles cleanly per platform and extracts from URLs', () => {
  assert.equal(normalizeHandle('x', 'satukan'), '@satukan');
  assert.equal(normalizeHandle('threads', '@creator.id'), '@creator.id');
  assert.equal(normalizeHandle('facebook', '@PageName'), 'PageName');
  assert.equal(normalizeHandle('youtube', 'https://www.youtube.com/@tokokreatif'), '@tokokreatif');
  assert.equal(normalizeHandle('instagram', 'instagram.com/kreator.id/'), '@kreator.id');
  assert.equal(normalizeHandle('tiktok', 'https://www.tiktok.com/@studioid?lang=id'), '@studioid');
  assert.equal(normalizeHandle('facebook', 'https://www.facebook.com/HalamanResmi'), 'HalamanResmi');
});

test('resolveAccountProfileUrl normalizes domains, falls back for handles, and blocks unsafe URLs', () => {
  assert.deepEqual(resolveAccountProfileUrl('youtube', '@toko', ''), {
    valid: true,
    url: 'https://www.youtube.com/@toko',
  });
  assert.deepEqual(resolveAccountProfileUrl('instagram', '@toko', '@toko'), {
    valid: true,
    url: 'https://www.instagram.com/toko/',
  });
  assert.deepEqual(resolveAccountProfileUrl('x', '@toko', 'x.com/toko'), {
    valid: true,
    url: 'https://x.com/toko',
  });
  const bad = resolveAccountProfileUrl('x', '@toko', 'javascript:alert(1)');
  assert.equal(bad.valid, false);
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
      authVerified: true,
      loginIdentifier: 'studio@higayon.id',
    },
  ];

  const result = validatePostForPlatforms(input, ['x', 'threads'], accounts);
  assert.equal(result.valid, false);
  assert.equal(result.perPlatform.x.ready, false);
  assert.equal(result.perPlatform.threads.ready, false);
  assert.match(result.perPlatform.threads.errors[0], /wajib login/i);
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

test('@higayon defaults and video intro/outro template helpers work accurately', () => {
  assert.equal(PLATFORM_SPECS.youtube.defaultSandboxHandle, '@higayon');
  assert.equal(PLATFORM_SPECS.instagram.defaultSandboxHandle, '@higayon');
  assert.equal(PLATFORM_SPECS.facebook.defaultSandboxHandle, 'higayon');

  assert.equal(normalizeTemplateHandle('higayon'), '@higayon');
  assert.equal(normalizeTemplateHandle(''), '@higayon');

  const templates = createDefaultVideoTemplates();
  assert.equal(templates.length, 3);
  assert.equal(templates[0].brandHandle, '@higayon');
  assert.equal(validateVideoTemplate(templates[0]).valid, true);

  const badTpl = validateVideoTemplate({
    name: 'Test',
    brandHandle: '@higayon',
    introClip: { mediaUrl: 'javascript:alert(1)', fileName: 'x.mp4', byteSize: 10 },
  });
  assert.equal(badTpl.valid, false);

  const res916 = getTemplateResolution('9:16');
  assert.equal(res916.width, 720);
  assert.equal(res916.height, 1280);

  const tplWithClips = {
    ...templates[0],
    introClip: { mediaUrl: '/api/media/intro.mp4', fileName: 'intro.mp4', byteSize: 1024 },
    outroClip: { mediaUrl: '/api/media/outro.mp4', fileName: 'outro.mp4', byteSize: 2048 },
  };
  const summaryReady = buildTemplateTimelineSummary(tplWithClips, true);
  assert.equal(summaryReady.readyClipsCount, 3);
  assert.equal(summaryReady.canAssemble, true);

  const summaryNoMain = buildTemplateTimelineSummary(tplWithClips, false);
  assert.equal(summaryNoMain.readyClipsCount, 2);
  assert.equal(summaryNoMain.canAssemble, false);

  assert.equal(shouldAutoComposeTemplateOnUpload(tplWithClips, true, 'video'), true);
  assert.equal(shouldAutoComposeTemplateOnUpload(tplWithClips, false, 'video'), false);
  assert.equal(shouldAutoComposeTemplateOnUpload(tplWithClips, true, 'image'), false);
  assert.equal(shouldAutoComposeTemplateOnUpload(templates[0], true, 'video'), false);
});

test('single upload validates across all 6 connected accounts simultaneously', () => {
  const allAccounts: ConnectedAccount[] = PLATFORM_ORDER.map((platform) => ({
    id: `acc_${platform}`,
    platform,
    handle: PLATFORM_SPECS[platform].defaultSandboxHandle,
    displayName: PLATFORM_SPECS[platform].defaultSandboxName,
    profileUrl: `https://example.com/${platform}`,
    connectionMode: 'sandbox',
    autoSelectByDefault: true,
    connectedAt: '2026-12-16T00:00:00.000Z',
    lastSyncedAt: '2026-12-16T00:00:00.000Z',
    scopes: [],
    authVerified: true,
    loginIdentifier: 'admin@higayon.id',
  }));

  const postWithOneUpload: MasterPostInput = {
    title: 'Satu Unggahan untuk Semua Kanal',
    caption: 'Satu kali unggah langsung terkirim ke YouTube, Instagram, TikTok, Threads, X, dan Facebook.',
    hashtags: '#higayon #satukanpost',
    linkUrl: 'https://satukanpost.id/rilis',
    mediaUrl: '/api/media/123e4567-e89b-12d3-a456-426614174000.mp4',
    mediaType: 'video',
    format: 'short_video',
    scheduledFor: null,
  };

  const result = validatePostForPlatforms(postWithOneUpload, [...PLATFORM_ORDER], allAccounts);
  assert.equal(result.valid, true);
  assert.equal(result.globalErrors.length, 0);
  for (const platform of PLATFORM_ORDER) {
    assert.equal(result.perPlatform[platform].ready, true);
  }
});

test('parseAndLinkSocialAddresses unites all 6 social URLs into one hub cleanly', () => {
  const parsed = parseAndLinkSocialAddresses(
    {
      youtube: 'https://www.youtube.com/@higayon',
      instagram: 'instagram.com/higayon_id',
      tiktok: 'https://www.tiktok.com/@higayon.tt',
      threads: '@higayon_threads',
      x: 'https://x.com/higayon_x',
      facebook: 'https://www.facebook.com/HigayonOfficial',
    },
    { masterName: 'Higayon Media' }
  );

  assert.equal(parsed.valid, true);
  if (parsed.valid) {
    assert.equal(parsed.items.length, 6);
    assert.equal(parsed.masterName, 'Higayon Media');
    assert.equal(parsed.slug, 'higayon');
    assert.equal(parsed.items[0].handle, '@higayon');
    assert.equal(parsed.items[0].profileUrl, 'https://www.youtube.com/@higayon');
    assert.equal(parsed.items[1].handle, '@higayon_id');
    assert.equal(parsed.items[1].profileUrl, 'https://instagram.com/higayon_id');
    assert.equal(parsed.items[3].handle, '@higayon_threads');
    assert.equal(parsed.items[3].profileUrl, 'https://www.threads.net/@higayon_threads');
    assert.equal(parsed.items[5].handle, 'HigayonOfficial');
    assert.equal(
      buildUnifiedHubUrl('https://satukanpost.id/', parsed.slug),
      'https://satukanpost.id/?hub=higayon'
    );
  }

  assert.equal(buildUnifiedHubSlug('Toko Kreatif 2026'), 'toko-kreatif-2026');

  const missingField = parseAndLinkSocialAddresses({
    youtube: 'https://youtube.com/@a',
    instagram: '',
    tiktok: 'https://tiktok.com/@a',
    threads: 'https://threads.net/@a',
    x: 'https://x.com/a',
    facebook: 'https://facebook.com/a',
  });
  assert.equal(missingField.valid, false);

  const unsafeUrl = parseAndLinkSocialAddresses({
    youtube: 'javascript:alert(1)',
    instagram: '@a',
    tiktok: '@a',
    threads: '@a',
    x: '@a',
    facebook: 'a',
  });
  assert.equal(unsafeUrl.valid, false);
});

test('mandatory login helpers and template image/overlay helpers behave accurately', () => {
  assert.equal(validateAccountLoginInput({ loginIdentifier: 'ab', password: '1234' }).valid, false);
  assert.equal(validateAccountLoginInput({ loginIdentifier: 'user@higayon.id', password: '12' }).valid, false);
  assert.deepEqual(
    validateAccountLoginInput({ loginIdentifier: ' user@higayon.id ', password: 'secret12' }),
    { valid: true, loginIdentifier: 'user@higayon.id' }
  );

  const partialAccounts: ConnectedAccount[] = [
    {
      id: '1',
      platform: 'youtube',
      handle: '@higayon',
      displayName: 'Higayon',
      profileUrl: 'https://www.youtube.com/@higayon',
      connectionMode: 'sandbox',
      autoSelectByDefault: true,
      connectedAt: '2026-12-16T00:00:00Z',
      lastSyncedAt: '2026-12-16T00:00:00Z',
      scopes: [],
      authVerified: true,
    },
    {
      id: '2',
      platform: 'instagram',
      handle: '@higayon',
      displayName: 'Higayon',
      profileUrl: 'https://www.instagram.com/higayon/',
      connectionMode: 'sandbox',
      autoSelectByDefault: true,
      connectedAt: '2026-12-16T00:00:00Z',
      lastSyncedAt: '2026-12-16T00:00:00Z',
      scopes: [],
      authVerified: false,
    },
  ];
  assert.equal(isAccountLoggedIn(partialAccounts[0]), true);
  assert.equal(isAccountLoggedIn(partialAccounts[1]), false);
  assert.deepEqual(findMissingLoginPlatforms(partialAccounts), [
    'instagram',
    'tiktok',
    'threads',
    'x',
    'facebook',
  ]);

  assert.equal(
    inferClipMediaType({ mediaUrl: '/src/assets/images/campaign_sample_visual_1796472482704.jpg', fileName: 'sample.jpg' }),
    'image'
  );
  assert.equal(
    inferClipMediaType({ mediaUrl: '/api/media/clip.mp4', fileName: 'clip.mp4' }),
    'video'
  );

  const templates = createDefaultVideoTemplates();
  const withOverlay = {
    ...templates[0],
    overlayImage: {
      mediaUrl: '/src/assets/images/creator_workspace_avatar_1796472482928.jpg',
      fileName: 'logo.jpg',
      byteSize: 0,
      position: 'top-right' as const,
    },
  };
  assert.equal(validateVideoTemplate(withOverlay).valid, true);
  assert.equal(shouldAutoComposeTemplateOnUpload(withOverlay, true, 'video'), true);
  const summary = buildTemplateTimelineSummary(withOverlay, true);
  assert.equal(summary.canAssemble, true);
  assert.match(summary.stages[1].detail, /logo\.jpg/);
});
