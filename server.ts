import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_TEMPLATE_HANDLE,
  MAX_MEDIA_BYTES,
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildProfileUrl,
  buildUnifiedHubSlug,
  composePlatformPayload,
  computeWorkspaceMetrics,
  findMissingLoginPlatforms,
  inferClipMediaType,
  isAccountLoggedIn,
  isPlatformId,
  isTemplateOverlayPosition,
  isVideoTemplateAspectRatio,
  isVideoTemplateTheme,
  isVideoWatermarkPosition,
  normalizeExternalUrlInput,
  normalizeHandle,
  normalizeHashtags,
  normalizeTemplateHandle,
  parseAndLinkSocialAddresses,
  resolveAccountProfileUrl,
  sanitizeExternalUrl,
  sanitizeMediaOrExternalUrl,
  sanitizePlatformOverrides,
  validateAccountLoginInput,
  validateMediaUpload,
  validatePostForPlatforms,
  validateVideoTemplate,
  type ContentFormat,
  type CrossPostRecord,
  type DriveMediaLink,
  type MasterPostInput,
  type PlatformId,
  type PlatformPostLink,
  type PostStatus,
  type TemplateOverlayImage,
  type VideoClipSlot,
  type VideoTemplateConfig,
} from './src/shared/socialLogic.ts';
import {
  consumeOAuthState,
  deletePostById,
  deleteVideoTemplateById,
  getChunksDir,
  getPostById,
  getUploadsDir,
  getStoredAccount,
  getUnifiedHub,
  getVideoTemplateById,
  listPosts,
  listPublicAccounts,
  listVideoTemplates,
  removeStoredAccount,
  savePost,
  saveVideoTemplate,
  setActiveVideoTemplate,
  setUnifiedHub,
  toPublicAccount,
  updatePublicAccountSettings,
  upsertManyStoredAccounts,
  upsertStoredAccount,
} from './src/server/store.ts';
import {
  DriveServiceError,
  importMediaFromDrive,
  isValidDriveFileId,
  uploadLocalMediaToDrive,
} from './src/server/driveService.ts';
import {
  composeTemplateVideo,
  renderBrandedBumperVideo,
} from './src/server/videoTemplateEngine.ts';
import {
  buildPlatformAuthorizationUrl,
  createSandboxAccountRecord,
  dispatchToPlatformAccount,
  exchangePlatformOAuthCode,
  getAllPlatformOAuthStatuses,
  getAppBaseUrl,
} from './src/server/oauthAdapters.ts';

const PORT = 3000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRequestOrigin(req: Request): string | undefined {
  const forwardedHost = req.get('X-Forwarded-Host') || req.get('Host');
  if (!forwardedHost) return undefined;
  const cleanHost = forwardedHost.split(',')[0]?.trim();
  if (!cleanHost || /[\s\\/@]/.test(cleanHost)) return undefined;
  const rawProto = (req.get('X-Forwarded-Proto') || req.protocol || 'http').split(',')[0]?.trim().toLowerCase();
  const proto = rawProto === 'https' ? 'https' : 'http';
  return `${proto}://${cleanHost}`;
}

function extractPrimaryHost(rawHost: string | undefined): string | null {
  if (!rawHost) return null;
  const first = rawHost.split(',')[0]?.trim().toLowerCase();
  if (!first || /[\s\\/@]/.test(first)) return null;
  return first;
}

function verifyMutationOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const customHeader = req.get('X-Requested-With');
  if (customHeader === 'SatukanPost') {
    next();
    return;
  }

  const secFetchSite = (req.get('Sec-Fetch-Site') || '').toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site') {
    next();
    return;
  }

  const host =
    extractPrimaryHost(req.get('X-Forwarded-Host')) ||
    extractPrimaryHost(req.get('Host'));
  const origin = req.get('Origin');
  const referer = req.get('Referer');
  const appBase = getAppBaseUrl(getRequestOrigin(req));

  const candidateOrigins = [origin, referer].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );

  for (const candidate of candidateOrigins) {
    try {
      const candidateUrl = new URL(candidate);
      const candidateHost = candidateUrl.host.toLowerCase();
      if (host && candidateHost === host) {
        next();
        return;
      }
      if (appBase) {
        const appHost = new URL(appBase).host.toLowerCase();
        if (candidateHost === appHost) {
          next();
          return;
        }
      }
      if (candidateUrl.hostname.endsWith('.run.app')) {
        next();
        return;
      }
    } catch {
      // ignore invalid URL headers
    }
  }

  res.status(403).json({ error: 'Permintaan lintas situs ditolak.' });
}

type AsyncRouteHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function deriveOverallPostStatus(
  links: PlatformPostLink[],
  scheduledFor: string | null
): PostStatus {
  if (scheduledFor && links.every((l) => l.status === 'scheduled')) {
    return 'scheduled';
  }
  const okCount = links.filter((l) => l.status === 'published' || l.status === 'scheduled').length;
  if (okCount === 0) return 'failed';
  if (okCount < links.length) return 'partial';
  return 'published';
}

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', true);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use('/api', verifyMutationOrigin);

  interface PendingChunkUpload {
    id: string;
    ext: string;
    mediaType: 'image' | 'video';
    mimeType: string;
    expectedTotal: number;
    bytesReceived: number;
    tempPath: string;
    createdAt: number;
  }

  const chunkSessions = new Map<string, PendingChunkUpload>();
  const CHUNK_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
  const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB chunks for up to 1 GB uploads
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function extractBearerToken(req: Request): string | null {
    const authHeader = req.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim() || '';
    return token.length >= 16 ? token : null;
  }

  app.post(
    '/api/media/upload-raw',
    express.raw({
      type: ['image/*', 'video/*', 'application/octet-stream'],
      limit: '52mb',
    }),
    (req, res) => {
      const mimeHeader =
        req.get('X-Media-Mime') || req.get('Content-Type') || '';
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const check = validateMediaUpload(mimeHeader, buffer.byteLength);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const safeFilename = `${crypto.randomUUID()}${check.ext}`;
      const uploadsDir = getUploadsDir();
      const targetPath = path.resolve(uploadsDir, safeFilename);
      if (!targetPath.startsWith(uploadsDir + path.sep)) {
        res.status(400).json({ error: 'Nama berkas tidak valid.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.json({
        mediaUrl: `/api/media/${safeFilename}`,
        mediaType: check.mediaType,
        byteSize: buffer.byteLength,
      });
    }
  );

  app.post(
    '/api/media/upload-chunk/:uploadId',
    express.raw({
      type: ['application/octet-stream', 'image/*', 'video/*'],
      limit: '16mb',
    }),
    asyncHandler(async (req, res) => {
      const uploadId = req.params.uploadId;
      if (!UUID_RE.test(uploadId)) {
        res.status(400).json({ error: 'ID sesi unggahan tidak valid.' });
        return;
      }
      const session = chunkSessions.get(uploadId);
      if (!session) {
        res.status(404).json({ error: 'Sesi unggahan tidak ditemukan atau sudah berakhir.' });
        return;
      }

      const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (chunk.byteLength <= 0) {
        res.status(400).json({ error: 'Potongan berkas kosong.' });
        return;
      }

      const offsetHeader = req.get('X-Chunk-Offset');
      if (offsetHeader !== undefined) {
        const chunkOffset = Number(offsetHeader);
        if (!Number.isInteger(chunkOffset) || chunkOffset < 0) {
          res.status(400).json({ error: 'Offset potongan berkas tidak valid.' });
          return;
        }
        if (chunkOffset + chunk.byteLength <= session.bytesReceived) {
          res.json({
            uploadId: session.id,
            bytesReceived: session.bytesReceived,
            totalBytes: session.expectedTotal,
          });
          return;
        }
        if (chunkOffset !== session.bytesReceived) {
          res.status(409).json({
            error: 'Urutan potongan unggahan tidak sinkron. Silakan ulangi unggahan media.',
          });
          return;
        }
      }

      if (
        session.bytesReceived + chunk.byteLength > session.expectedTotal ||
        session.bytesReceived + chunk.byteLength > MAX_MEDIA_BYTES
      ) {
        res.status(400).json({ error: 'Ukuran berkas melebihi batas maksimal 1 GB.' });
        return;
      }

      try {
        await fs.promises.appendFile(session.tempPath, chunk);
        session.bytesReceived += chunk.byteLength;
        res.json({
          uploadId: session.id,
          bytesReceived: session.bytesReceived,
          totalBytes: session.expectedTotal,
        });
      } catch {
        res.status(500).json({ error: 'Gagal menyimpan potongan berkas.' });
      }
    })
  );

  app.use(express.json({ limit: '22mb' }));

  app.post('/api/media/upload-init', (req, res) => {
    const now = Date.now();
    for (const [id, sess] of chunkSessions.entries()) {
      if (now - sess.createdAt > CHUNK_SESSION_TTL_MS) {
        chunkSessions.delete(id);
        fs.promises.unlink(sess.tempPath).catch(() => {});
      }
    }

    const body = (req.body || {}) as {
      mimeType?: string;
      totalBytes?: number;
    };
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const totalBytes = typeof body.totalBytes === 'number' ? body.totalBytes : 0;

    const check = validateMediaUpload(mimeType, totalBytes);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const uploadId = crypto.randomUUID();
    const chunksDir = getChunksDir();
    const tempPath = path.resolve(chunksDir, `${uploadId}.part`);
    if (!tempPath.startsWith(chunksDir + path.sep)) {
      res.status(400).json({ error: 'Lokasi unggahan sementara tidak valid.' });
      return;
    }

    fs.writeFileSync(tempPath, Buffer.alloc(0));
    chunkSessions.set(uploadId, {
      id: uploadId,
      ext: check.ext,
      mediaType: check.mediaType,
      mimeType,
      expectedTotal: totalBytes,
      bytesReceived: 0,
      tempPath,
      createdAt: now,
    });

    res.json({
      uploadId,
      chunkSize: UPLOAD_CHUNK_BYTES,
      maxBytes: MAX_MEDIA_BYTES,
    });
  });

  app.post('/api/media/upload-complete/:uploadId', asyncHandler(async (req, res) => {
    const uploadId = req.params.uploadId;
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'ID sesi unggahan tidak valid.' });
      return;
    }
    const session = chunkSessions.get(uploadId);
    if (!session) {
      res.status(404).json({ error: 'Sesi unggahan tidak ditemukan.' });
      return;
    }

    chunkSessions.delete(uploadId);

    try {
      const stat = await fs.promises.stat(session.tempPath);
      if (
        stat.size !== session.expectedTotal ||
        session.bytesReceived !== session.expectedTotal ||
        stat.size > MAX_MEDIA_BYTES
      ) {
        await fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(400).json({
          error: 'Ukuran akhir berkas tidak sesuai atau melebihi batas 1 GB.',
        });
        return;
      }

      const safeFilename = `${crypto.randomUUID()}${session.ext}`;
      const uploadsDir = getUploadsDir();
      const targetPath = path.resolve(uploadsDir, safeFilename);
      if (!targetPath.startsWith(uploadsDir + path.sep)) {
        await fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(400).json({ error: 'Nama berkas tidak valid.' });
        return;
      }

      await fs.promises.rename(session.tempPath, targetPath);
      res.json({
        mediaUrl: `/api/media/${safeFilename}`,
        mediaType: session.mediaType,
        byteSize: stat.size,
      });
    } catch {
      await fs.promises.unlink(session.tempPath).catch(() => {});
      res.status(500).json({ error: 'Gagal menyelesaikan perakitan berkas media.' });
    }
  }));

  app.delete('/api/media/upload-abort/:uploadId', asyncHandler(async (req, res) => {
    const uploadId = req.params.uploadId;
    if (!UUID_RE.test(uploadId)) {
      res.status(400).json({ error: 'ID sesi unggahan tidak valid.' });
      return;
    }
    const session = chunkSessions.get(uploadId);
    if (session) {
      chunkSessions.delete(uploadId);
      await fs.promises.unlink(session.tempPath).catch(() => {});
    }
    res.json({ ok: true });
  }));

  app.post('/api/drive/import', asyncHandler(async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Token Google Drive tidak ditemukan. Silakan masuk dengan Google.' });
      return;
    }
    const body = (req.body || {}) as { fileId?: string };
    const fileId = typeof body.fileId === 'string' ? body.fileId : '';
    try {
      const imported = await importMediaFromDrive(token, fileId);
      res.json(imported);
    } catch (err) {
      if (err instanceof DriveServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Gagal mengimpor media dari Google Drive.' });
    }
  }));

  app.post('/api/drive/upload-local', asyncHandler(async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Token Google Drive tidak ditemukan. Silakan masuk dengan Google.' });
      return;
    }
    const body = (req.body || {}) as { mediaUrl?: string; fileName?: string };
    const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;
    try {
      const driveMedia = await uploadLocalMediaToDrive(token, mediaUrl, fileName);
      res.json({ driveMedia });
    } catch (err) {
      if (err instanceof DriveServiceError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Gagal menyimpan media ke Google Drive.' });
    }
  }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/workspace', (req, res) => {
    const reqOrigin = getRequestOrigin(req);
    const accounts = listPublicAccounts();
    const posts = listPosts();
    const { templates, activeTemplateId } = listVideoTemplates();
    const unifiedHub = getUnifiedHub();
    res.json({
      appUrl: getAppBaseUrl(reqOrigin),
      platformsConfigStatus: getAllPlatformOAuthStatuses(reqOrigin),
      accounts,
      posts,
      templates,
      activeTemplateId,
      unifiedHub,
      metrics: computeWorkspaceMetrics(accounts, posts),
    });
  });

  app.get('/api/oauth/:platform/url', (req, res) => {
    const rawPlatform = req.params.platform;
    if (!isPlatformId(rawPlatform)) {
      res.status(400).json({ error: 'Platform tidak dikenal.' });
      return;
    }
    const authPayload = buildPlatformAuthorizationUrl(rawPlatform, getRequestOrigin(req));
    res.json(authPayload);
  });

  const handleOAuthCallback = async (req: Request, res: Response) => {
    const rawPlatform = req.params.platform;
    if (!isPlatformId(rawPlatform)) {
      res.status(400).send('<p>Platform tidak valid.</p>');
      return;
    }

    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (errorParam || !code || !state) {
      const safeMsg = escapeHtml(errorParam || 'Otorisasi dibatalkan atau kode tidak ditemukan.');
      res.status(400).send(`<!doctype html>
<html>
  <body style="font-family:sans-serif;padding:24px;color:#0f172a;max-width:480px;margin:40px auto">
    <p>Gagal menghubungkan akun: ${safeMsg}</p>
    <p><a href="/" style="color:#C83E1B;font-weight:600">Kembali ke SatukanPost</a></p>
    <script>
      var errPayload = { type: 'OAUTH_AUTH_ERROR', platform: '${rawPlatform}', message: ${JSON.stringify(errorParam || 'Otorisasi dibatalkan.')} };
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('satukanpost_oauth');
        ch.postMessage(errPayload);
        ch.close();
      }
      if (window.opener) {
        window.opener.postMessage(errPayload, '*');
      }
    </script>
  </body>
</html>`);
      return;
    }

    const pendingState = consumeOAuthState(state, rawPlatform);
    if (!pendingState) {
      res.status(400).send(`<!doctype html>
<html>
  <body style="font-family:sans-serif;padding:24px;color:#0f172a;max-width:480px;margin:40px auto">
    <p>Sesi OAuth kadaluarsa atau tidak cocok. Silakan coba hubungkan kembali dari aplikasi.</p>
    <p><a href="/" style="color:#C83E1B;font-weight:600">Kembali ke SatukanPost</a></p>
  </body>
</html>`);
      return;
    }

    try {
      const storedRecord = await exchangePlatformOAuthCode(
        rawPlatform,
        code,
        pendingState.codeVerifier,
        getRequestOrigin(req)
      );
      const publicAccount = upsertStoredAccount(storedRecord);
      res.send(`<!doctype html>
<html>
  <body style="font-family:sans-serif;padding:24px;color:#0f172a;max-width:480px;margin:40px auto">
    <p>Akun ${escapeHtml(PLATFORM_SPECS[rawPlatform].name)} (${escapeHtml(publicAccount.handle)}) berhasil terhubung.</p>
    <p><a href="/?oauth_connected=${encodeURIComponent(rawPlatform)}" style="color:#C83E1B;font-weight:600">Kembali ke SatukanPost</a></p>
    <script>
      var okPayload = { type: 'OAUTH_AUTH_SUCCESS', platform: '${rawPlatform}', account: ${JSON.stringify(publicAccount)} };
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('satukanpost_oauth');
        ch.postMessage(okPayload);
        ch.close();
      }
      if (window.opener) {
        window.opener.postMessage(okPayload, '*');
        try { window.close(); } catch (e) {}
        setTimeout(function () {
          window.location.href = '/?oauth_connected=' + encodeURIComponent('${rawPlatform}');
        }, 1200);
      } else {
        window.location.href = '/?oauth_connected=' + encodeURIComponent('${rawPlatform}');
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Pertukaran token OAuth gagal.';
      res.status(500).send(`<!doctype html>
<html>
  <body style="font-family:sans-serif;padding:24px;color:#b91c1c;max-width:480px;margin:40px auto">
    <p>Koneksi gagal: ${escapeHtml(message)}</p>
    <p><a href="/" style="color:#C83E1B;font-weight:600">Kembali ke SatukanPost</a></p>
    <script>
      var failPayload = { type: 'OAUTH_AUTH_ERROR', platform: '${rawPlatform}', message: ${JSON.stringify(message)} };
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('satukanpost_oauth');
        ch.postMessage(failPayload);
        ch.close();
      }
      if (window.opener) {
        window.opener.postMessage(failPayload, '*');
      }
    </script>
  </body>
</html>`);
    }
  };

  app.get(['/auth/callback/:platform', '/auth/callback/:platform/'], handleOAuthCallback);

  app.post('/api/accounts/login', (req, res) => {
    const body = (req.body || {}) as {
      platform?: string;
      loginIdentifier?: string;
      password?: string;
      handle?: string;
      displayName?: string;
      profileUrl?: string;
    };

    if (!body.platform || !isPlatformId(body.platform)) {
      res.status(400).json({ error: 'Platform tidak valid.' });
      return;
    }

    const loginCheck = validateAccountLoginInput({
      loginIdentifier: body.loginIdentifier,
      password: body.password,
    });
    if (!loginCheck.valid) {
      res.status(400).json({ error: loginCheck.error });
      return;
    }

    const handleInput = typeof body.handle === 'string' ? body.handle.trim() : '';
    const rawDisplayName =
      typeof body.displayName === 'string' ? body.displayName.trim() : '';

    const normalizedHandle = normalizeHandle(
      body.platform,
      handleInput || loginCheck.loginIdentifier.split('@')[0] || PLATFORM_SPECS[body.platform].defaultSandboxHandle
    );
    const displayNameInput =
      rawDisplayName || normalizedHandle.replace(/^@+/, '');

    const resolvedProfile = resolveAccountProfileUrl(
      body.platform,
      normalizedHandle,
      typeof body.profileUrl === 'string' ? body.profileUrl : ''
    );
    if (!resolvedProfile.valid) {
      res.status(400).json({ error: resolvedProfile.error });
      return;
    }

    const existing = getStoredAccount(body.platform);
    const record = createSandboxAccountRecord(
      body.platform,
      normalizedHandle,
      displayNameInput,
      resolvedProfile.url,
      loginCheck.loginIdentifier
    );
    if (existing) {
      record.autoSelectByDefault = existing.autoSelectByDefault;
    }
    const saved = upsertStoredAccount(record);
    res.json({ account: saved });
  });

  app.post('/api/accounts/login-all', (req, res) => {
    const body = (req.body || {}) as {
      loginIdentifier?: string;
      password?: string;
      masterName?: string;
      brandHandle?: string;
      addresses?: Partial<Record<PlatformId, string>>;
      overwrite?: boolean;
    };

    const loginCheck = validateAccountLoginInput({
      loginIdentifier: body.loginIdentifier,
      password: body.password,
    });
    if (!loginCheck.valid) {
      res.status(400).json({ error: loginCheck.error });
      return;
    }

    const brandHandle =
      typeof body.brandHandle === 'string' && body.brandHandle.trim()
        ? body.brandHandle.trim()
        : '';
    const masterName =
      typeof body.masterName === 'string' && body.masterName.trim()
        ? body.masterName.trim()
        : '';
    const shouldOverwrite = body.overwrite !== false;

    const customAddresses =
      body.addresses && typeof body.addresses === 'object' ? body.addresses : null;

    let parsedBundleItems: Map<PlatformId, { handle: string; displayName: string; profileUrl: string }> | null =
      null;
    let bundleMeta: { masterName: string; slug: string } | null = null;
    if (customAddresses && PLATFORM_ORDER.every((p) => Boolean(customAddresses[p]?.trim()))) {
      const parsed = parseAndLinkSocialAddresses(customAddresses, { masterName });
      if (!parsed.valid) {
        res.status(400).json({ error: parsed.firstError, errors: parsed.errors });
        return;
      }
      parsedBundleItems = new Map(parsed.items.map((item) => [item.platform, item]));
      bundleMeta = { masterName: parsed.masterName, slug: parsed.slug };
    }

    const recordsToSave = PLATFORM_ORDER.map((platform) => {
      const existing = getStoredAccount(platform);
      if (existing && existing.connectionMode === 'oauth' && isAccountLoggedIn(existing)) {
        return existing;
      }
      const bundleItem = parsedBundleItems?.get(platform);
      const nextHandle =
        bundleItem?.handle ||
        (brandHandle
          ? normalizeHandle(platform, brandHandle)
          : existing?.handle || PLATFORM_SPECS[platform].defaultSandboxHandle);
      const nextName =
        bundleItem?.displayName ||
        masterName ||
        existing?.displayName ||
        PLATFORM_SPECS[platform].defaultSandboxName;
      const nextProfileUrl =
        bundleItem?.profileUrl || buildProfileUrl(platform, nextHandle);

      const record = createSandboxAccountRecord(
        platform,
        nextHandle,
        nextName,
        nextProfileUrl,
        loginCheck.loginIdentifier
      );
      record.autoSelectByDefault =
        existing && !shouldOverwrite ? existing.autoSelectByDefault : true;
      return record;
    });

    const savedAccounts = upsertManyStoredAccounts(recordsToSave);
    const unifiedHub = setUnifiedHub({
      masterName:
        bundleMeta?.masterName || masterName || getUnifiedHub().masterName || 'Higayon Studio',
      slug:
        bundleMeta?.slug ||
        buildUnifiedHubSlug(
          masterName || 'Higayon Studio',
          brandHandle || savedAccounts[0]?.handle
        ),
      updatedAt: new Date().toISOString(),
    });

    res.json({ accounts: savedAccounts, unifiedHub });
  });

  app.post('/api/accounts/connect-sandbox', (req, res) => {
    const body = (req.body || {}) as {
      platform?: string;
      handle?: string;
      displayName?: string;
      profileUrl?: string;
      loginIdentifier?: string;
      password?: string;
    };

    if (!body.platform || !isPlatformId(body.platform)) {
      res.status(400).json({ error: 'Platform tidak valid.' });
      return;
    }

    const existing = getStoredAccount(body.platform);
    const hasCredentials =
      typeof body.loginIdentifier === 'string' &&
      body.loginIdentifier.trim().length > 0;
    let verifiedLoginId = existing?.loginIdentifier || '';

    if (hasCredentials || !existing || !isAccountLoggedIn(existing)) {
      const loginCheck = validateAccountLoginInput({
        loginIdentifier: body.loginIdentifier,
        password: body.password,
      });
      if (!loginCheck.valid) {
        res.status(401).json({ error: loginCheck.error, requiresLogin: true });
        return;
      }
      verifiedLoginId = loginCheck.loginIdentifier;
    }

    const handleInput = typeof body.handle === 'string' ? body.handle.trim() : '';
    const rawDisplayName =
      typeof body.displayName === 'string' ? body.displayName.trim() : '';

    if (!handleInput && !rawDisplayName) {
      res.status(400).json({
        error: 'Nama tampilan atau username/handle akun wajib diisi.',
      });
      return;
    }

    const normalizedHandle = normalizeHandle(
      body.platform,
      handleInput || rawDisplayName
    );
    const displayNameInput =
      rawDisplayName || normalizedHandle.replace(/^@+/, '');

    const resolvedProfile = resolveAccountProfileUrl(
      body.platform,
      normalizedHandle,
      typeof body.profileUrl === 'string' ? body.profileUrl : ''
    );
    if (!resolvedProfile.valid) {
      res.status(400).json({ error: resolvedProfile.error });
      return;
    }

    const record = createSandboxAccountRecord(
      body.platform,
      normalizedHandle,
      displayNameInput,
      resolvedProfile.url,
      verifiedLoginId
    );
    if (existing) {
      record.autoSelectByDefault = existing.autoSelectByDefault;
    }
    const saved = upsertStoredAccount(record);
    res.json({ account: saved });
  });

  app.post('/api/accounts/connect-all-sandbox', (req, res) => {
    const body = (req.body || {}) as {
      brandHandle?: string;
      brandName?: string;
      overwrite?: boolean;
      loginIdentifier?: string;
      password?: string;
    };

    const existingAccounts = listPublicAccounts();
    const missingLogin = findMissingLoginPlatforms(existingAccounts);
    let verifiedLoginId: string | undefined;

    if (missingLogin.length > 0) {
      const loginCheck = validateAccountLoginInput({
        loginIdentifier: body.loginIdentifier,
        password: body.password,
      });
      if (!loginCheck.valid) {
        const missingNames = missingLogin.map((p) => PLATFORM_SPECS[p].name).join(', ');
        res.status(401).json({
          error: `Silakan login media sosial terlebih dahulu untuk: ${missingNames}.`,
          requiresLogin: true,
          missingLoginPlatforms: missingLogin,
        });
        return;
      }
      verifiedLoginId = loginCheck.loginIdentifier;
    }

    const brandHandle =
      typeof body.brandHandle === 'string' && body.brandHandle.trim()
        ? body.brandHandle.trim()
        : '';
    const brandName =
      typeof body.brandName === 'string' && body.brandName.trim()
        ? body.brandName.trim()
        : '';
    const shouldOverwrite = Boolean(body.overwrite);

    const recordsToSave = [] as ReturnType<typeof createSandboxAccountRecord>[];
    const finalAccounts = PLATFORM_ORDER.map((platform) => {
      const existing = getStoredAccount(platform);
      if (
        existing &&
        isAccountLoggedIn(existing) &&
        (!shouldOverwrite || existing.connectionMode === 'oauth')
      ) {
        return existing;
      }
      const nextHandle = brandHandle
        ? normalizeHandle(platform, brandHandle)
        : existing?.handle || PLATFORM_SPECS[platform].defaultSandboxHandle;
      const nextName =
        brandName || existing?.displayName || PLATFORM_SPECS[platform].defaultSandboxName;
      const record = createSandboxAccountRecord(
        platform,
        nextHandle,
        nextName,
        undefined,
        verifiedLoginId || existing?.loginIdentifier
      );
      if (existing && !shouldOverwrite) {
        record.autoSelectByDefault = existing.autoSelectByDefault;
      } else {
        record.autoSelectByDefault = true;
      }
      recordsToSave.push(record);
      return record;
    });

    if (recordsToSave.length > 0) {
      upsertManyStoredAccounts(recordsToSave);
    }

    const unifiedHub = setUnifiedHub({
      masterName: brandName || getUnifiedHub().masterName || 'Higayon Studio',
      slug: buildUnifiedHubSlug(
        brandName || 'Higayon Studio',
        brandHandle || finalAccounts[0]?.handle
      ),
      updatedAt: new Date().toISOString(),
    });

    res.json({ accounts: finalAccounts.map(toPublicAccount), unifiedHub });
  });

  app.post('/api/accounts/link-bundle', (req, res) => {
    const body = (req.body || {}) as {
      masterName?: string;
      addresses?: Partial<Record<PlatformId, string>>;
      loginIdentifier?: string;
      password?: string;
    };
    const addresses =
      body.addresses && typeof body.addresses === 'object' ? body.addresses : {};
    const masterName =
      typeof body.masterName === 'string' ? body.masterName.trim() : '';

    const parsed = parseAndLinkSocialAddresses(addresses, { masterName });
    if (!parsed.valid) {
      res.status(400).json({ error: parsed.firstError, errors: parsed.errors });
      return;
    }

    const missingLogin = findMissingLoginPlatforms(listPublicAccounts());
    let fallbackLoginId: string | undefined;
    if (missingLogin.length > 0) {
      const hasInlineCreds =
        typeof body.loginIdentifier === 'string' && body.loginIdentifier.trim().length > 0;
      if (!hasInlineCreds) {
        const names = missingLogin.map((p) => PLATFORM_SPECS[p].name).join(', ');
        res.status(401).json({
          error: `Semua media sosial harus login terlebih dahulu sebelum ditautkan (${names}).`,
          requiresLogin: true,
          missingLoginPlatforms: missingLogin,
        });
        return;
      }
      const loginCheck = validateAccountLoginInput({
        loginIdentifier: body.loginIdentifier,
        password: body.password,
      });
      if (!loginCheck.valid) {
        res.status(401).json({
          error: loginCheck.error,
          requiresLogin: true,
          missingLoginPlatforms: missingLogin,
        });
        return;
      }
      fallbackLoginId = loginCheck.loginIdentifier;
    }

    const recordsToSave = parsed.items.map((item) => {
      const existing = getStoredAccount(item.platform);
      if (existing && existing.connectionMode === 'oauth') {
        return {
          ...existing,
          handle: item.handle,
          displayName: item.displayName,
          profileUrl: item.profileUrl,
          autoSelectByDefault: true,
          authVerified: true,
          lastSyncedAt: new Date().toISOString(),
        };
      }
      const record = createSandboxAccountRecord(
        item.platform,
        item.handle,
        item.displayName,
        item.profileUrl,
        existing?.loginIdentifier || fallbackLoginId
      );
      record.autoSelectByDefault = true;
      return record;
    });

    const savedAccounts = upsertManyStoredAccounts(recordsToSave);
    const unifiedHub = setUnifiedHub({
      masterName: parsed.masterName,
      slug: parsed.slug,
      updatedAt: new Date().toISOString(),
    });

    res.json({ accounts: savedAccounts, unifiedHub });
  });

  app.patch('/api/accounts/:platform', (req, res) => {
    const rawPlatform = req.params.platform;
    if (!isPlatformId(rawPlatform)) {
      res.status(400).json({ error: 'Platform tidak dikenal.' });
      return;
    }

    const existing = getStoredAccount(rawPlatform);
    if (!existing || !isAccountLoggedIn(existing)) {
      res.status(401).json({
        error: `Akun ${PLATFORM_SPECS[rawPlatform].name} wajib login terlebih dahulu.`,
        requiresLogin: true,
      });
      return;
    }

    const body = (req.body || {}) as {
      handle?: string;
      displayName?: string;
      profileUrl?: string;
      autoSelectByDefault?: boolean;
    };

    const nextHandle =
      typeof body.handle === 'string' && body.handle.trim()
        ? normalizeHandle(rawPlatform, body.handle)
        : undefined;

    let nextProfileUrl: string | undefined;
    if (typeof body.profileUrl === 'string' && body.profileUrl.trim()) {
      const resolvedProfile = resolveAccountProfileUrl(
        rawPlatform,
        nextHandle || PLATFORM_SPECS[rawPlatform].defaultSandboxHandle,
        body.profileUrl
      );
      if (!resolvedProfile.valid) {
        res.status(400).json({ error: resolvedProfile.error });
        return;
      }
      nextProfileUrl = resolvedProfile.url;
    }

    const updated = updatePublicAccountSettings(rawPlatform, {
      handle: nextHandle,
      displayName:
        typeof body.displayName === 'string' && body.displayName.trim()
          ? body.displayName.trim()
          : undefined,
      profileUrl: nextProfileUrl,
      autoSelectByDefault: body.autoSelectByDefault,
    });

    if (!updated) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    res.json({ account: updated });
  });

  app.delete('/api/accounts/:platform', (req, res) => {
    const rawPlatform = req.params.platform;
    if (!isPlatformId(rawPlatform)) {
      res.status(400).json({ error: 'Platform tidak dikenal.' });
      return;
    }
    const removed = removeStoredAccount(rawPlatform);
    if (!removed) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, platform: rawPlatform });
  });

  app.post('/api/media/upload', (req, res) => {
    const body = req.body as { dataUrl?: string; fileName?: string };
    if (typeof body.dataUrl !== 'string') {
      res.status(400).json({ error: 'Data media tidak valid.' });
      return;
    }

    const match = body.dataUrl.match(
      /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) {
      res.status(400).json({
        error: 'Format data media tidak valid.',
      });
      return;
    }

    const mimeType = match[1];
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, 'base64');
    const check = validateMediaUpload(mimeType, buffer.byteLength);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const safeFilename = `${crypto.randomUUID()}${check.ext}`;
    const uploadsDir = getUploadsDir();
    const targetPath = path.resolve(uploadsDir, safeFilename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Nama berkas tidak valid.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.json({
      mediaUrl: `/api/media/${safeFilename}`,
      mediaType: check.mediaType,
      byteSize: buffer.byteLength,
    });
  });

  app.get('/api/media/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[0-9a-f-]+\.(png|jpg|webp|gif|mp4|webm|mov)$/i.test(filename)) {
      res.status(400).json({ error: 'Berkas media tidak valid.' });
      return;
    }
    const uploadsDir = getUploadsDir();
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media tidak ditemukan.' });
      return;
    }
    res.sendFile(resolved);
  });

  app.post('/api/posts/publish', asyncHandler(async (req, res) => {
    const body = (req.body || {}) as {
      title?: string;
      caption?: string;
      hashtags?: string;
      linkUrl?: string;
      mediaUrl?: string;
      mediaType?: 'none' | 'image' | 'video';
      driveMedia?: {
        fileId?: string;
        fileName?: string;
        webViewLink?: string;
        sizeBytes?: number;
      } | null;
      format?: ContentFormat;
      scheduledFor?: string | null;
      selectedPlatforms?: string[];
      platformOverrides?: Partial<Record<PlatformId, string>>;
    };

    const selectedPlatforms = Array.isArray(body.selectedPlatforms)
      ? body.selectedPlatforms.filter(
          (p): p is PlatformId => typeof p === 'string' && isPlatformId(p)
        )
      : [];

    const normalizedLinkInput =
      typeof body.linkUrl === 'string' && body.linkUrl.trim()
        ? normalizeExternalUrlInput(body.linkUrl)
        : '';

    const safeLinkUrl = normalizedLinkInput
      ? sanitizeExternalUrl(normalizedLinkInput)
      : '';

    if (normalizedLinkInput && !safeLinkUrl) {
      res.status(400).json({
        error: 'URL tautan eksternal harus berupa http:// atau https:// publik yang valid.',
      });
      return;
    }

    const normalizedMediaInput =
      typeof body.mediaUrl === 'string' && body.mediaUrl.trim()
        ? normalizeExternalUrlInput(body.mediaUrl)
        : '';

    const safeMediaUrl = normalizedMediaInput
      ? sanitizeMediaOrExternalUrl(normalizedMediaInput)
      : '';

    if (normalizedMediaInput && !safeMediaUrl) {
      res.status(400).json({ error: 'URL media tidak valid.' });
      return;
    }

    let safeDriveMedia: DriveMediaLink | null = null;
    if (body.driveMedia && typeof body.driveMedia.fileId === 'string') {
      const cleanId = body.driveMedia.fileId.trim();
      const safeView = sanitizeExternalUrl(body.driveMedia.webViewLink || '');
      if (isValidDriveFileId(cleanId) && safeView) {
        safeDriveMedia = {
          fileId: cleanId,
          fileName:
            typeof body.driveMedia.fileName === 'string' && body.driveMedia.fileName.trim()
              ? body.driveMedia.fileName.trim().slice(0, 140)
              : 'Media Google Drive',
          webViewLink: safeView,
          sizeBytes:
            typeof body.driveMedia.sizeBytes === 'number' && body.driveMedia.sizeBytes > 0
              ? body.driveMedia.sizeBytes
              : undefined,
        };
      }
    }

    const input: MasterPostInput = {
      title: typeof body.title === 'string' ? body.title.trim() : '',
      caption: typeof body.caption === 'string' ? body.caption.trim() : '',
      hashtags: typeof body.hashtags === 'string' ? normalizeHashtags(body.hashtags) : '',
      linkUrl: safeLinkUrl ?? '',
      mediaUrl: safeMediaUrl ?? '',
      mediaType:
        body.mediaType === 'image' || body.mediaType === 'video'
          ? body.mediaType
          : 'none',
      driveMedia: safeDriveMedia,
      format:
        body.format === 'short_video' || body.format === 'carousel'
          ? body.format
          : 'feed',
      scheduledFor:
        typeof body.scheduledFor === 'string' && body.scheduledFor.trim()
          ? body.scheduledFor.trim()
          : null,
      platformOverrides: sanitizePlatformOverrides(body.platformOverrides),
    };

    const connectedAccounts = listPublicAccounts();
    const validation = validatePostForPlatforms(
      input,
      selectedPlatforms,
      connectedAccounts
    );

    if (!validation.valid) {
      const firstError =
        validation.globalErrors[0] ||
        selectedPlatforms
          .flatMap((p) => validation.perPlatform[p].errors)
          .find(Boolean) ||
        'Validasi postingan gagal.';
      res.status(400).json({ error: firstError, validation });
      return;
    }

    const dispatchResults = await Promise.all(
      selectedPlatforms.map(async (platform) => {
        const storedAccount = getStoredAccount(platform);
        if (!storedAccount) {
          throw new Error(`Akun ${platform} tidak ditemukan.`);
        }
        const formattedText = composePlatformPayload(input, platform);
        return dispatchToPlatformAccount({
          account: storedAccount,
          formattedText,
          title: input.title,
          mediaUrl: input.mediaUrl,
          mediaType: input.mediaType,
          scheduledFor: input.scheduledFor,
        });
      })
    );

    const now = new Date().toISOString();
    const postRecord: CrossPostRecord = {
      id: `post_${crypto.randomBytes(5).toString('hex')}`,
      title: input.title,
      caption: input.caption,
      hashtags: input.hashtags,
      linkUrl: input.linkUrl,
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      driveMedia: safeDriveMedia,
      format: input.format,
      status: deriveOverallPostStatus(dispatchResults, input.scheduledFor),
      scheduledFor: input.scheduledFor,
      createdAt: now,
      updatedAt: now,
      platformOverrides: input.platformOverrides ?? {},
      platformLinks: dispatchResults,
    };

    savePost(postRecord);
    res.json({ post: postRecord });
  }));

  app.post('/api/posts/:id/sync-missing', asyncHandler(async (req, res) => {
    const existing = getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Postingan tidak ditemukan.' });
      return;
    }

    const linkedSet = new Set(existing.platformLinks.map((l) => l.platform));
    const missingConnected = listPublicAccounts().filter(
      (acc) => !linkedSet.has(acc.platform)
    );

    if (missingConnected.length === 0) {
      res.json({ post: existing });
      return;
    }

    const input: MasterPostInput = {
      title: existing.title,
      caption: existing.caption,
      hashtags: existing.hashtags,
      linkUrl: existing.linkUrl,
      mediaUrl: existing.mediaUrl,
      mediaType: existing.mediaType,
      format: existing.format,
      scheduledFor: existing.scheduledFor,
      platformOverrides: existing.platformOverrides,
    };

    const newLinks = await Promise.all(
      missingConnected.map(async (acc) => {
        const stored = getStoredAccount(acc.platform);
        if (!stored) return null;
        return dispatchToPlatformAccount({
          account: stored,
          formattedText: composePlatformPayload(input, acc.platform),
          title: existing.title,
          mediaUrl: existing.mediaUrl,
          mediaType: existing.mediaType,
          scheduledFor: existing.scheduledFor,
        });
      })
    );

    const mergedLinks = [
      ...existing.platformLinks,
      ...newLinks.filter((l): l is PlatformPostLink => l !== null),
    ];

    const updated: CrossPostRecord = {
      ...existing,
      platformLinks: mergedLinks,
      status: deriveOverallPostStatus(mergedLinks, existing.scheduledFor),
      updatedAt: new Date().toISOString(),
    };

    savePost(updated);
    res.json({ post: updated });
  }));

  app.post('/api/posts/:id/retry/:platform', asyncHandler(async (req, res) => {
    const rawPlatform = req.params.platform;
    if (!isPlatformId(rawPlatform)) {
      res.status(400).json({ error: 'Platform tidak valid.' });
      return;
    }
    const existing = getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Postingan tidak ditemukan.' });
      return;
    }
    const storedAccount = getStoredAccount(rawPlatform);
    if (!storedAccount) {
      res.status(400).json({ error: `Akun ${PLATFORM_SPECS[rawPlatform].name} belum terhubung.` });
      return;
    }

    const formattedText = composePlatformPayload(existing, rawPlatform);
    const retried = await dispatchToPlatformAccount({
      account: storedAccount,
      formattedText,
      title: existing.title,
      mediaUrl: existing.mediaUrl,
      mediaType: existing.mediaType,
      scheduledFor: existing.scheduledFor,
    });

    const nextLinks = existing.platformLinks.some((l) => l.platform === rawPlatform)
      ? existing.platformLinks.map((l) => (l.platform === rawPlatform ? retried : l))
      : [...existing.platformLinks, retried];

    const updated: CrossPostRecord = {
      ...existing,
      platformLinks: nextLinks,
      status: deriveOverallPostStatus(nextLinks, existing.scheduledFor),
      updatedAt: new Date().toISOString(),
    };

    savePost(updated);
    res.json({ post: updated });
  }));

  app.post('/api/posts/:id/publish-now', asyncHandler(async (req, res) => {
    const existing = getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Postingan tidak ditemukan.' });
      return;
    }

    const targets = existing.platformLinks.map((l) => l.platform);
    const updatedLinks = await Promise.all(
      targets.map(async (platform) => {
        const storedAccount = getStoredAccount(platform);
        if (!storedAccount) {
          const prev = existing.platformLinks.find((l) => l.platform === platform)!;
          return {
            ...prev,
            status: 'failed' as const,
            errorMessage: `Akun ${PLATFORM_SPECS[platform].name} tidak lagi terhubung.`,
          };
        }
        return dispatchToPlatformAccount({
          account: storedAccount,
          formattedText: composePlatformPayload(existing, platform),
          title: existing.title,
          mediaUrl: existing.mediaUrl,
          mediaType: existing.mediaType,
          scheduledFor: null,
        });
      })
    );

    const updated: CrossPostRecord = {
      ...existing,
      scheduledFor: null,
      platformLinks: updatedLinks,
      status: deriveOverallPostStatus(updatedLinks, null),
      updatedAt: new Date().toISOString(),
    };

    savePost(updated);
    res.json({ post: updated });
  }));

  app.delete('/api/posts/:id', (req, res) => {
    const deleted = deletePostById(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Postingan tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  function sanitizeClipSlot(raw: unknown): VideoClipSlot | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const mediaUrl =
      typeof obj.mediaUrl === 'string'
        ? sanitizeMediaOrExternalUrl(obj.mediaUrl)
        : null;
    if (!mediaUrl) return null;
    const fileName =
      typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim().slice(0, 120)
        : 'klip-template';
    const byteSize =
      typeof obj.byteSize === 'number' && obj.byteSize >= 0 ? obj.byteSize : 0;
    const durationSec =
      typeof obj.durationSec === 'number' && obj.durationSec > 0
        ? obj.durationSec
        : undefined;
    const mediaType = inferClipMediaType({
      mediaUrl,
      fileName,
      mediaType:
        obj.mediaType === 'image' || obj.mediaType === 'video'
          ? obj.mediaType
          : undefined,
    });
    return {
      mediaUrl,
      fileName,
      byteSize,
      mediaType,
      durationSec,
    };
  }

  function sanitizeOverlayImage(raw: unknown): TemplateOverlayImage | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const mediaUrl =
      typeof obj.mediaUrl === 'string'
        ? sanitizeMediaOrExternalUrl(obj.mediaUrl)
        : null;
    if (!mediaUrl) return null;
    const fileName =
      typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim().slice(0, 120)
        : 'gambar-tempel.png';
    const byteSize =
      typeof obj.byteSize === 'number' && obj.byteSize >= 0 ? obj.byteSize : 0;
    const position =
      typeof obj.position === 'string' && isTemplateOverlayPosition(obj.position)
        ? obj.position
        : 'top-left';
    return {
      mediaUrl,
      fileName,
      byteSize,
      position,
    };
  }

  app.get('/api/templates', (_req, res) => {
    res.json(listVideoTemplates());
  });

  app.post('/api/templates', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawId = typeof body.id === 'string' ? body.id.trim() : '';
    const existing = rawId ? getVideoTemplateById(rawId) : null;
    const id =
      existing?.id ||
      (rawId && /^[a-z0-9_-]{3,48}$/i.test(rawId)
        ? rawId
        : `tpl_${crypto.randomBytes(4).toString('hex')}`);

    const candidate: VideoTemplateConfig = {
      id,
      name:
        typeof body.name === 'string'
          ? body.name.trim()
          : existing?.name || 'Template @higayon',
      brandHandle: normalizeTemplateHandle(
        typeof body.brandHandle === 'string'
          ? body.brandHandle
          : existing?.brandHandle || DEFAULT_TEMPLATE_HANDLE
      ),
      theme:
        typeof body.theme === 'string' && isVideoTemplateTheme(body.theme)
          ? body.theme
          : existing?.theme || 'obsidian',
      aspectRatio:
        typeof body.aspectRatio === 'string' &&
        isVideoTemplateAspectRatio(body.aspectRatio)
          ? body.aspectRatio
          : existing?.aspectRatio || '9:16',
      watermarkPosition:
        typeof body.watermarkPosition === 'string' &&
        isVideoWatermarkPosition(body.watermarkPosition)
          ? body.watermarkPosition
          : existing?.watermarkPosition || 'bottom-right',
      introTitle:
        typeof body.introTitle === 'string'
          ? body.introTitle.trim().slice(0, 90)
          : existing?.introTitle || 'HIGAYON STUDIO',
      introSubtitle:
        typeof body.introSubtitle === 'string'
          ? body.introSubtitle.trim().slice(0, 120)
          : existing?.introSubtitle || 'Karya Visual & Cerita Harian · @higayon',
      outroTitle:
        typeof body.outroTitle === 'string'
          ? body.outroTitle.trim().slice(0, 90)
          : existing?.outroTitle || 'Terima Kasih Telah Menonton',
      outroSubtitle:
        typeof body.outroSubtitle === 'string'
          ? body.outroSubtitle.trim().slice(0, 120)
          : existing?.outroSubtitle || 'Ikuti terus pembaruan kami di @higayon',
      introClip:
        body.introClip === null
          ? null
          : body.introClip !== undefined
            ? sanitizeClipSlot(body.introClip)
            : existing?.introClip ?? null,
      outroClip:
        body.outroClip === null
          ? null
          : body.outroClip !== undefined
            ? sanitizeClipSlot(body.outroClip)
            : existing?.outroClip ?? null,
      overlayImage:
        body.overlayImage === null
          ? null
          : body.overlayImage !== undefined
            ? sanitizeOverlayImage(body.overlayImage)
            : existing?.overlayImage ?? null,
      isDefault: existing?.isDefault,
      updatedAt: new Date().toISOString(),
    };

    const check = validateVideoTemplate(candidate);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const activate = body.activate !== false;
    res.json(saveVideoTemplate(candidate, activate));
  });

  app.post('/api/templates/:id/activate', (req, res) => {
    const result = setActiveVideoTemplate(req.params.id);
    if (!result) {
      res.status(404).json({ error: 'Template video tidak ditemukan.' });
      return;
    }
    res.json(result);
  });

  app.delete('/api/templates/:id', (req, res) => {
    const result = deleteVideoTemplateById(req.params.id);
    if (!result) {
      res.status(400).json({
        error: 'Template tidak dapat dihapus (minimal harus tersisa 1 template aktif).',
      });
      return;
    }
    res.json(result);
  });

  app.post('/api/templates/generate-bumper', asyncHandler(async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const kind = body.kind === 'outro' ? 'outro' : 'intro';
    const handle = normalizeTemplateHandle(
      typeof body.brandHandle === 'string'
        ? body.brandHandle
        : DEFAULT_TEMPLATE_HANDLE
    );
    const theme =
      typeof body.theme === 'string' && isVideoTemplateTheme(body.theme)
        ? body.theme
        : 'obsidian';
    const aspectRatio =
      typeof body.aspectRatio === 'string' &&
      isVideoTemplateAspectRatio(body.aspectRatio)
        ? body.aspectRatio
        : '9:16';

    const generated = await renderBrandedBumperVideo({
      kind,
      handle,
      titleText: typeof body.titleText === 'string' ? body.titleText : '',
      subtitleText: typeof body.subtitleText === 'string' ? body.subtitleText : '',
      theme,
      aspectRatio,
    });

    res.json({ clip: generated });
  }));

  app.post('/api/templates/compose-video', asyncHandler(async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const template =
      typeof body.templateId === 'string'
        ? getVideoTemplateById(body.templateId)
        : null;

    const introMediaUrl =
      typeof body.introMediaUrl === 'string'
        ? body.introMediaUrl.trim()
        : template?.introClip?.mediaUrl || '';
    const mainMediaUrl =
      typeof body.mainMediaUrl === 'string' ? body.mainMediaUrl.trim() : '';
    const outroMediaUrl =
      typeof body.outroMediaUrl === 'string'
        ? body.outroMediaUrl.trim()
        : template?.outroClip?.mediaUrl || '';
    const overlayImageUrl =
      typeof body.overlayImageUrl === 'string'
        ? body.overlayImageUrl.trim()
        : template?.overlayImage?.mediaUrl || '';
    const overlayPosition =
      typeof body.overlayPosition === 'string' &&
      isTemplateOverlayPosition(body.overlayPosition)
        ? body.overlayPosition
        : template?.overlayImage?.position || 'top-left';

    const aspectRatio =
      typeof body.aspectRatio === 'string' &&
      isVideoTemplateAspectRatio(body.aspectRatio)
        ? body.aspectRatio
        : template?.aspectRatio || '9:16';
    const watermarkHandle = normalizeTemplateHandle(
      typeof body.watermarkHandle === 'string'
        ? body.watermarkHandle
        : template?.brandHandle || DEFAULT_TEMPLATE_HANDLE
    );
    const watermarkPosition =
      typeof body.watermarkPosition === 'string' &&
      isVideoWatermarkPosition(body.watermarkPosition)
        ? body.watermarkPosition
        : template?.watermarkPosition || 'bottom-right';

    try {
      const rendered = await composeTemplateVideo({
        introMediaUrl,
        mainMediaUrl,
        outroMediaUrl,
        overlayImageUrl,
        overlayPosition,
        aspectRatio,
        watermarkHandle,
        watermarkPosition,
      });
      res.json(rendered);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menggabungkan video pembuka, utama, dan penutup.',
      });
    }
  }));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use(
    '/api',
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: NextFunction
    ): void => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const typedErr = err as {
        status?: number;
        statusCode?: number;
        type?: string;
        message?: string;
      };
      if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
        res.status(413).json({
          error:
            'Ukuran data permintaan melebihi batas. Gunakan fitur Unggah Foto / Video (maks 1 GB).',
        });
        return;
      }
      if (typedErr?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        res.status(400).json({
          error: 'Format data permintaan JSON tidak valid.',
        });
        return;
      }
      const status =
        typeof typedErr?.status === 'number' && typedErr.status >= 400
          ? typedErr.status
          : 500;
      const msg =
        status < 500 && typedErr?.message
          ? typedErr.message
          : 'Terjadi gangguan pada server saat memproses permintaan. Silakan coba lagi.';
      console.error('SatukanPost API error:', err);
      res.status(status).json({ error: msg });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SatukanPost server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SatukanPost server:', err);
  process.exit(1);
});
