import {
  DEFAULT_TEMPLATE_HANDLE,
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildLinkedPostUrl,
  buildProfileUrl,
  buildUnifiedHubSlug,
  composePlatformPayload,
  computeWorkspaceMetrics,
  createDefaultVideoTemplates,
  findMissingLoginPlatforms,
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
  sanitizePlatformOverrides,
  validateAccountLoginInput,
  validatePostForPlatforms,
  validateVideoTemplate,
  type ConnectedAccount,
  type ContentFormat,
  type CrossPostRecord,
  type MasterPostInput,
  type PlatformId,
  type PlatformPostLink,
  type PostStatus,
  type UnifiedSocialHub,
  type VideoTemplateConfig,
} from '../shared/socialLogic';
import type { PlatformOAuthConfigStatus, WorkspaceStateResponse } from '../types/social';

export const WORKSPACE_STORAGE_KEY = 'satukanpost_public_workspace_v1';

function buildClientOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://satukanpost.app';
}

function buildDefaultOAuthStatuses(
  appUrl: string
): Record<PlatformId, PlatformOAuthConfigStatus> {
  const cleanBase = appUrl.replace(/\/+$/, '');
  const result = {} as Record<PlatformId, PlatformOAuthConfigStatus>;
  for (const platform of PLATFORM_ORDER) {
    const spec = PLATFORM_SPECS[platform];
    result[platform] = {
      platform,
      configured: false,
      requiredEnvVars: spec.oauthEnvKeys,
      callbackUrl: `${cleanBase}/auth/callback/${platform}`,
      developerPortalUrl: spec.developerPortalUrl,
    };
  }
  return result;
}

export function createSeedWorkspaceState(
  appUrl = buildClientOrigin()
): WorkspaceStateResponse {
  const now = new Date().toISOString();
  const accounts: ConnectedAccount[] = [];
  const templates = createDefaultVideoTemplates();
  const posts: CrossPostRecord[] = [];

  return {
    appUrl,
    platformsConfigStatus: buildDefaultOAuthStatuses(appUrl),
    accounts,
    posts,
    templates,
    activeTemplateId: templates[0].id,
    unifiedHub: {
      masterName: 'Higayon Studio',
      slug: 'higayon',
      updatedAt: now,
    },
    metrics: computeWorkspaceMetrics(accounts, posts),
  };
}

export function normalizeWorkspaceState(
  raw: Partial<WorkspaceStateResponse> | null | undefined
): WorkspaceStateResponse {
  const fallback = createSeedWorkspaceState();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const accounts = Array.isArray(raw.accounts)
    ? raw.accounts.filter((a) => isAccountLoggedIn(a))
    : [];
  const posts = Array.isArray(raw.posts) ? raw.posts : [];
  const templates =
    Array.isArray(raw.templates) && raw.templates.length > 0
      ? raw.templates
      : fallback.templates;
  const activeTemplateId =
    typeof raw.activeTemplateId === 'string' &&
    templates.some((t) => t.id === raw.activeTemplateId)
      ? raw.activeTemplateId
      : templates[0].id;

  const unifiedHub: UnifiedSocialHub =
    raw.unifiedHub &&
    typeof raw.unifiedHub === 'object' &&
    typeof raw.unifiedHub.slug === 'string'
      ? raw.unifiedHub
      : {
          masterName: 'Higayon Studio',
          slug: buildUnifiedHubSlug(
            'Higayon Studio',
            accounts.find((a) => a.platform === 'youtube')?.handle || accounts[0]?.handle
          ),
          updatedAt: new Date().toISOString(),
        };

  return {
    appUrl: typeof raw.appUrl === 'string' && raw.appUrl ? raw.appUrl : fallback.appUrl,
    platformsConfigStatus:
      raw.platformsConfigStatus && typeof raw.platformsConfigStatus === 'object'
        ? raw.platformsConfigStatus
        : fallback.platformsConfigStatus,
    accounts,
    posts,
    templates,
    activeTemplateId,
    unifiedHub,
    metrics: computeWorkspaceMetrics(accounts, posts),
  };
}

export function readLocalWorkspace(): WorkspaceStateResponse {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WorkspaceStateResponse>;
      const normalized = normalizeWorkspaceState(parsed);
      return normalized;
    }
  } catch {
    // ignore corrupted local storage
  }
  const seeded = createSeedWorkspaceState();
  writeLocalWorkspace(seeded);
  return seeded;
}

export function writeLocalWorkspace(workspace: WorkspaceStateResponse): void {
  try {
    const next: WorkspaceStateResponse = {
      ...workspace,
      metrics: computeWorkspaceMetrics(workspace.accounts, workspace.posts),
    };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function shouldUseStaticHostFallback(
  status: number,
  parsedBody: unknown,
  url: string,
  rawText = ''
): boolean {
  if (url === '/api/workspace' && (status === 404 || status === 405)) {
    return true;
  }
  if ((status === 404 || status === 405) && parsedBody === null) {
    return true;
  }
  if (parsedBody === null && rawText.trim().startsWith('<')) {
    return true;
  }
  return false;
}

function makeLocalId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

function deriveLocalPostStatus(
  links: PlatformPostLink[],
  scheduledFor: string | null
): PostStatus {
  if (scheduledFor && links.every((l) => l.status === 'scheduled')) {
    return 'scheduled';
  }
  const okCount = links.filter(
    (l) => l.status === 'published' || l.status === 'scheduled'
  ).length;
  if (okCount === 0) return 'failed';
  if (okCount < links.length) return 'partial';
  return 'published';
}

function buildLocalPlatformLink(
  account: ConnectedAccount,
  formattedText: string,
  mediaUrl: string,
  mediaType: 'none' | 'image' | 'video',
  scheduledFor: string | null
): PlatformPostLink {
  const externalPostId = makeLocalId(account.platform);
  const now = new Date().toISOString();
  const isScheduled = Boolean(scheduledFor);
  return {
    platform: account.platform,
    accountId: account.id,
    accountHandle: account.handle,
    accountDisplayName: account.displayName,
    accountProfileUrl: account.profileUrl,
    externalPostId,
    publishedUrl: buildLinkedPostUrl(account.platform, account.handle, externalPostId),
    formattedText,
    status: isScheduled ? 'scheduled' : 'published',
    connectionMode: account.connectionMode,
    dispatchedAt: scheduledFor || now,
    mediaType,
    mediaUrl,
    mediaDelivered: mediaType !== 'none' && Boolean(mediaUrl),
    mediaNote:
      mediaType !== 'none' && mediaUrl
        ? `${mediaType === 'video' ? 'Video' : 'Foto'} ditautkan ke ${account.handle}`
        : undefined,
  };
}

function parseJsonBody(rawBody: BodyInit | null | undefined): Record<string, unknown> {
  if (typeof rawBody !== 'string' || !rawBody.trim()) return {};
  try {
    const parsed = JSON.parse(rawBody) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function executeLocalApiFallback<T>(
  url: string,
  method: string,
  rawBody?: BodyInit | null
): T | null {
  const cleanUrl = url.split('?')[0];
  const upperMethod = method.toUpperCase();
  const body = parseJsonBody(rawBody);
  const ws = readLocalWorkspace();
  const now = new Date().toISOString();

  if (cleanUrl === '/api/workspace' && upperMethod === 'GET') {
    return ws as unknown as T;
  }

  if (cleanUrl === '/api/accounts/login' && upperMethod === 'POST') {
    const platform = typeof body.platform === 'string' ? body.platform : '';
    if (!isPlatformId(platform)) {
      throw new Error('Platform tidak valid.');
    }
    const loginCheck = validateAccountLoginInput({
      loginIdentifier: typeof body.loginIdentifier === 'string' ? body.loginIdentifier : '',
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!loginCheck.valid) {
      throw new Error(loginCheck.error);
    }

    const rawHandle = typeof body.handle === 'string' ? body.handle.trim() : '';
    const rawName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const handle = normalizeHandle(
      platform,
      rawHandle || loginCheck.loginIdentifier.split('@')[0] || PLATFORM_SPECS[platform].defaultSandboxHandle
    );
    const resolved = resolveAccountProfileUrl(
      platform,
      handle,
      typeof body.profileUrl === 'string' ? body.profileUrl : ''
    );
    if (!resolved.valid) {
      throw new Error(resolved.error);
    }
    const existing = ws.accounts.find((a) => a.platform === platform);
    const spec = PLATFORM_SPECS[platform];
    const saved: ConnectedAccount = {
      id: existing?.id ?? makeLocalId(`acc_${platform}`),
      platform,
      handle,
      displayName: rawName || handle.replace(/^@+/, ''),
      profileUrl: resolved.url,
      connectionMode: 'sandbox',
      autoSelectByDefault: existing?.autoSelectByDefault ?? true,
      connectedAt: existing?.connectedAt ?? now,
      lastSyncedAt: now,
      scopes: [...spec.scopes],
      authVerified: true,
      loginIdentifier: loginCheck.loginIdentifier,
      loggedInAt: now,
    };
    const nextAccounts = existing
      ? ws.accounts.map((a) => (a.platform === platform ? saved : a))
      : [...ws.accounts, saved];
    writeLocalWorkspace({ ...ws, accounts: nextAccounts });
    return { account: saved } as unknown as T;
  }

  if (cleanUrl === '/api/accounts/login-all' && upperMethod === 'POST') {
    const loginCheck = validateAccountLoginInput({
      loginIdentifier: typeof body.loginIdentifier === 'string' ? body.loginIdentifier : '',
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!loginCheck.valid) {
      throw new Error(loginCheck.error);
    }

    const brandHandle = typeof body.brandHandle === 'string' ? body.brandHandle.trim() : '';
    const masterName = typeof body.masterName === 'string' ? body.masterName.trim() : '';
    const customAddresses =
      body.addresses && typeof body.addresses === 'object'
        ? (body.addresses as Partial<Record<PlatformId, string>>)
        : null;

    let bundleMap: Map<PlatformId, { handle: string; displayName: string; profileUrl: string }> | null =
      null;
    let bundleMeta: { masterName: string; slug: string } | null = null;
    if (customAddresses && PLATFORM_ORDER.every((p) => Boolean(customAddresses[p]?.trim()))) {
      const parsed = parseAndLinkSocialAddresses(customAddresses, { masterName });
      if (!parsed.valid) throw new Error(parsed.firstError);
      bundleMap = new Map(parsed.items.map((item) => [item.platform, item]));
      bundleMeta = { masterName: parsed.masterName, slug: parsed.slug };
    }

    const existingMap = new Map(ws.accounts.map((a) => [a.platform, a]));
    const nextAccounts: ConnectedAccount[] = PLATFORM_ORDER.map((platform) => {
      const existing = existingMap.get(platform);
      if (existing && existing.connectionMode === 'oauth' && isAccountLoggedIn(existing)) {
        return existing;
      }
      const spec = PLATFORM_SPECS[platform];
      const item = bundleMap?.get(platform);
      const nextHandle =
        item?.handle ||
        (brandHandle
          ? normalizeHandle(platform, brandHandle)
          : existing?.handle || spec.defaultSandboxHandle);
      const nextName = item?.displayName || masterName || existing?.displayName || spec.defaultSandboxName;
      return {
        id: existing?.id ?? makeLocalId(`acc_${platform}`),
        platform,
        handle: nextHandle,
        displayName: nextName,
        profileUrl: item?.profileUrl || buildProfileUrl(platform, nextHandle),
        connectionMode: 'sandbox',
        autoSelectByDefault: true,
        connectedAt: existing?.connectedAt ?? now,
        lastSyncedAt: now,
        scopes: [...spec.scopes],
        authVerified: true,
        loginIdentifier: loginCheck.loginIdentifier,
        loggedInAt: now,
      };
    });

    const unifiedHub: UnifiedSocialHub = {
      masterName: bundleMeta?.masterName || masterName || ws.unifiedHub?.masterName || 'Higayon Studio',
      slug:
        bundleMeta?.slug ||
        buildUnifiedHubSlug(masterName || 'Higayon Studio', brandHandle || nextAccounts[0]?.handle),
      updatedAt: now,
    };

    writeLocalWorkspace({ ...ws, accounts: nextAccounts, unifiedHub });
    return { accounts: nextAccounts, unifiedHub } as unknown as T;
  }

  if (cleanUrl === '/api/accounts/link-bundle' && upperMethod === 'POST') {
    const addresses = (
      body.addresses && typeof body.addresses === 'object' ? body.addresses : {}
    ) as Partial<Record<PlatformId, string>>;
    const masterName =
      typeof body.masterName === 'string' ? body.masterName.trim() : '';

    const parsed = parseAndLinkSocialAddresses(addresses, { masterName });
    if (!parsed.valid) {
      throw new Error(parsed.firstError);
    }

    const missingLogin = findMissingLoginPlatforms(ws.accounts);
    let fallbackLoginId: string | undefined;
    if (missingLogin.length > 0) {
      const hasCreds = typeof body.loginIdentifier === 'string' && body.loginIdentifier.trim().length > 0;
      if (!hasCreds) {
        const names = missingLogin.map((p) => PLATFORM_SPECS[p].name).join(', ');
        throw new Error(`Semua media sosial harus login terlebih dahulu sebelum ditautkan (${names}).`);
      }
      const check = validateAccountLoginInput({
        loginIdentifier: body.loginIdentifier as string,
        password: typeof body.password === 'string' ? body.password : '',
      });
      if (!check.valid) throw new Error(check.error);
      fallbackLoginId = check.loginIdentifier;
    }

    const existingMap = new Map(ws.accounts.map((a) => [a.platform, a]));
    const nextAccounts: ConnectedAccount[] = parsed.items.map((item) => {
      const prev = existingMap.get(item.platform);
      const spec = PLATFORM_SPECS[item.platform];
      return {
        id: prev?.id ?? makeLocalId(`acc_${item.platform}`),
        platform: item.platform,
        handle: item.handle,
        displayName: item.displayName,
        profileUrl: item.profileUrl,
        connectionMode: prev?.connectionMode === 'oauth' ? 'oauth' : 'sandbox',
        autoSelectByDefault: true,
        connectedAt: prev?.connectedAt ?? now,
        lastSyncedAt: now,
        scopes: prev?.scopes ?? [...spec.scopes],
        authVerified: true,
        loginIdentifier: prev?.loginIdentifier || fallbackLoginId,
        loggedInAt: prev?.loggedInAt || now,
      };
    });

    const unifiedHub: UnifiedSocialHub = {
      masterName: parsed.masterName,
      slug: parsed.slug,
      updatedAt: now,
    };

    writeLocalWorkspace({
      ...ws,
      accounts: nextAccounts,
      unifiedHub,
    });

    return { accounts: nextAccounts, unifiedHub } as unknown as T;
  }

  if (cleanUrl === '/api/accounts/connect-all-sandbox' && upperMethod === 'POST') {
    const missingLogin = findMissingLoginPlatforms(ws.accounts);
    let verifiedLoginId: string | undefined;
    if (missingLogin.length > 0) {
      const check = validateAccountLoginInput({
        loginIdentifier: typeof body.loginIdentifier === 'string' ? body.loginIdentifier : '',
        password: typeof body.password === 'string' ? body.password : '',
      });
      if (!check.valid) {
        const missingNames = missingLogin.map((p) => PLATFORM_SPECS[p].name).join(', ');
        throw new Error(`Silakan login media sosial terlebih dahulu untuk: ${missingNames}.`);
      }
      verifiedLoginId = check.loginIdentifier;
    }

    const brandHandle =
      typeof body.brandHandle === 'string' ? body.brandHandle.trim() : '';
    const brandName =
      typeof body.brandName === 'string' ? body.brandName.trim() : '';
    const overwrite = Boolean(body.overwrite);
    const existingMap = new Map(ws.accounts.map((a) => [a.platform, a]));

    const nextAccounts: ConnectedAccount[] = PLATFORM_ORDER.map((platform) => {
      const existing = existingMap.get(platform);
      if (existing && isAccountLoggedIn(existing) && (!overwrite || existing.connectionMode === 'oauth')) {
        return existing;
      }
      const spec = PLATFORM_SPECS[platform];
      const nextHandle = brandHandle
        ? normalizeHandle(platform, brandHandle)
        : existing?.handle || spec.defaultSandboxHandle;
      const nextName = brandName || existing?.displayName || spec.defaultSandboxName;
      return {
        id: existing?.id ?? makeLocalId(`acc_${platform}`),
        platform,
        handle: nextHandle,
        displayName: nextName,
        profileUrl: buildProfileUrl(platform, nextHandle),
        connectionMode: 'sandbox',
        autoSelectByDefault: existing && !overwrite ? existing.autoSelectByDefault : true,
        connectedAt: existing?.connectedAt ?? now,
        lastSyncedAt: now,
        scopes: [...spec.scopes],
        authVerified: true,
        loginIdentifier: verifiedLoginId || existing?.loginIdentifier,
        loggedInAt: existing?.loggedInAt || now,
      };
    });

    const unifiedHub: UnifiedSocialHub = {
      masterName: brandName || ws.unifiedHub?.masterName || 'Higayon Studio',
      slug: buildUnifiedHubSlug(
        brandName || 'Higayon Studio',
        brandHandle || nextAccounts[0]?.handle
      ),
      updatedAt: now,
    };

    writeLocalWorkspace({ ...ws, accounts: nextAccounts, unifiedHub });
    return { accounts: nextAccounts, unifiedHub } as unknown as T;
  }

  if (cleanUrl === '/api/accounts/connect-sandbox' && upperMethod === 'POST') {
    const platform = typeof body.platform === 'string' ? body.platform : '';
    if (!isPlatformId(platform)) {
      throw new Error('Platform tidak valid.');
    }
    const existing = ws.accounts.find((a) => a.platform === platform);
    const hasCreds = typeof body.loginIdentifier === 'string' && body.loginIdentifier.trim().length > 0;
    let verifiedLoginId = existing?.loginIdentifier;
    if (hasCreds || !existing || !isAccountLoggedIn(existing)) {
      const check = validateAccountLoginInput({
        loginIdentifier: typeof body.loginIdentifier === 'string' ? body.loginIdentifier : '',
        password: typeof body.password === 'string' ? body.password : '',
      });
      if (!check.valid) throw new Error(check.error);
      verifiedLoginId = check.loginIdentifier;
    }

    const rawHandle = typeof body.handle === 'string' ? body.handle.trim() : '';
    const rawName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const handle = normalizeHandle(platform, rawHandle || rawName);
    const resolved = resolveAccountProfileUrl(
      platform,
      handle,
      typeof body.profileUrl === 'string' ? body.profileUrl : ''
    );
    if (!resolved.valid) {
      throw new Error(resolved.error);
    }
    const spec = PLATFORM_SPECS[platform];
    const saved: ConnectedAccount = {
      id: existing?.id ?? makeLocalId(`acc_${platform}`),
      platform,
      handle,
      displayName: rawName || handle.replace(/^@+/, ''),
      profileUrl: resolved.url,
      connectionMode: 'sandbox',
      autoSelectByDefault: existing?.autoSelectByDefault ?? true,
      connectedAt: existing?.connectedAt ?? now,
      lastSyncedAt: now,
      scopes: [...spec.scopes],
      authVerified: true,
      loginIdentifier: verifiedLoginId,
      loggedInAt: existing?.loggedInAt || now,
    };
    const nextAccounts = existing
      ? ws.accounts.map((a) => (a.platform === platform ? saved : a))
      : [...ws.accounts, saved];
    writeLocalWorkspace({ ...ws, accounts: nextAccounts });
    return { account: saved } as unknown as T;
  }

  const accountMatch = cleanUrl.match(/^\/api\/accounts\/([a-z]+)$/);
  if (accountMatch && isPlatformId(accountMatch[1])) {
    const platform = accountMatch[1];
    if (upperMethod === 'PATCH') {
      const existing = ws.accounts.find((a) => a.platform === platform);
      if (!existing || !isAccountLoggedIn(existing)) {
        throw new Error(`Akun ${PLATFORM_SPECS[platform].name} wajib login terlebih dahulu.`);
      }
      const spec = PLATFORM_SPECS[platform];
      const nextHandle =
        typeof body.handle === 'string' && body.handle.trim()
          ? normalizeHandle(platform, body.handle)
          : existing.handle;
      let nextProfileUrl = existing.profileUrl;
      if (typeof body.profileUrl === 'string' && body.profileUrl.trim()) {
        const resolved = resolveAccountProfileUrl(platform, nextHandle, body.profileUrl);
        if (!resolved.valid) {
          throw new Error(resolved.error);
        }
        nextProfileUrl = resolved.url;
      }
      const updated: ConnectedAccount = {
        ...existing,
        handle: nextHandle,
        displayName:
          typeof body.displayName === 'string' && body.displayName.trim()
            ? body.displayName.trim()
            : existing.displayName,
        profileUrl: nextProfileUrl,
        autoSelectByDefault:
          typeof body.autoSelectByDefault === 'boolean'
            ? body.autoSelectByDefault
            : existing.autoSelectByDefault,
        lastSyncedAt: now,
      };
      const nextAccounts = ws.accounts.map((a) => (a.platform === platform ? updated : a));
      writeLocalWorkspace({ ...ws, accounts: nextAccounts });
      return { account: updated } as unknown as T;
    }

    if (upperMethod === 'DELETE') {
      const nextAccounts = ws.accounts.filter((a) => a.platform !== platform);
      writeLocalWorkspace({ ...ws, accounts: nextAccounts });
      return { ok: true, platform } as unknown as T;
    }
  }

  if (cleanUrl === '/api/posts/publish' && upperMethod === 'POST') {
    const selectedPlatforms = Array.isArray(body.selectedPlatforms)
      ? body.selectedPlatforms.filter(
          (p): p is PlatformId => typeof p === 'string' && isPlatformId(p)
        )
      : [];

    const rawLink =
      typeof body.linkUrl === 'string' && body.linkUrl.trim()
        ? normalizeExternalUrlInput(body.linkUrl)
        : '';
    const safeLink = rawLink ? sanitizeExternalUrl(rawLink) ?? '' : '';
    const rawMedia =
      typeof body.mediaUrl === 'string' && body.mediaUrl.trim() ? body.mediaUrl.trim() : '';

    const input: MasterPostInput = {
      title: typeof body.title === 'string' ? body.title.trim() : '',
      caption: typeof body.caption === 'string' ? body.caption.trim() : '',
      hashtags: typeof body.hashtags === 'string' ? normalizeHashtags(body.hashtags) : '',
      linkUrl: safeLink,
      mediaUrl: rawMedia,
      mediaType:
        body.mediaType === 'image' || body.mediaType === 'video' ? body.mediaType : 'none',
      format:
        body.format === 'short_video' || body.format === 'carousel'
          ? (body.format as ContentFormat)
          : 'feed',
      scheduledFor:
        typeof body.scheduledFor === 'string' && body.scheduledFor.trim()
          ? body.scheduledFor.trim()
          : null,
      platformOverrides: sanitizePlatformOverrides(body.platformOverrides),
    };

    const validation = validatePostForPlatforms(input, selectedPlatforms, ws.accounts);
    if (!validation.valid) {
      const errMsg =
        validation.globalErrors[0] ||
        selectedPlatforms
          .flatMap((p) => validation.perPlatform[p].errors)
          .find(Boolean) ||
        'Validasi postingan gagal.';
      throw new Error(errMsg);
    }

    const accountMap = new Map(ws.accounts.map((a) => [a.platform, a]));
    const links: PlatformPostLink[] = selectedPlatforms.map((platform) => {
      const acc = accountMap.get(platform)!;
      return buildLocalPlatformLink(
        acc,
        composePlatformPayload(input, platform),
        input.mediaUrl,
        input.mediaType,
        input.scheduledFor
      );
    });

    const post: CrossPostRecord = {
      id: makeLocalId('post'),
      title: input.title,
      caption: input.caption,
      hashtags: input.hashtags,
      linkUrl: input.linkUrl,
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      driveMedia: null,
      format: input.format,
      status: deriveLocalPostStatus(links, input.scheduledFor),
      scheduledFor: input.scheduledFor,
      createdAt: now,
      updatedAt: now,
      platformOverrides: input.platformOverrides ?? {},
      platformLinks: links,
    };

    writeLocalWorkspace({ ...ws, posts: [post, ...ws.posts] });
    return { post } as unknown as T;
  }

  const postSyncMatch = cleanUrl.match(/^\/api\/posts\/([^/]+)\/sync-missing$/);
  if (postSyncMatch && upperMethod === 'POST') {
    const existing = ws.posts.find((p) => p.id === postSyncMatch[1]);
    if (!existing) throw new Error('Postingan tidak ditemukan.');
    const linked = new Set(existing.platformLinks.map((l) => l.platform));
    const missing = ws.accounts.filter((a) => !linked.has(a.platform));
    const newLinks = missing.map((acc) =>
      buildLocalPlatformLink(
        acc,
        composePlatformPayload(existing, acc.platform),
        existing.mediaUrl,
        existing.mediaType,
        existing.scheduledFor
      )
    );
    const mergedLinks = [...existing.platformLinks, ...newLinks];
    const updated: CrossPostRecord = {
      ...existing,
      platformLinks: mergedLinks,
      status: deriveLocalPostStatus(mergedLinks, existing.scheduledFor),
      updatedAt: now,
    };
    writeLocalWorkspace({
      ...ws,
      posts: ws.posts.map((p) => (p.id === updated.id ? updated : p)),
    });
    return { post: updated } as unknown as T;
  }

  const postPublishNowMatch = cleanUrl.match(/^\/api\/posts\/([^/]+)\/publish-now$/);
  if (postPublishNowMatch && upperMethod === 'POST') {
    const existing = ws.posts.find((p) => p.id === postPublishNowMatch[1]);
    if (!existing) throw new Error('Postingan tidak ditemukan.');
    const accMap = new Map(ws.accounts.map((a) => [a.platform, a]));
    const updatedLinks = existing.platformLinks.map((link) => {
      const acc = accMap.get(link.platform);
      if (!acc) {
        return { ...link, status: 'failed' as const };
      }
      return buildLocalPlatformLink(
        acc,
        composePlatformPayload(existing, link.platform),
        existing.mediaUrl,
        existing.mediaType,
        null
      );
    });
    const updated: CrossPostRecord = {
      ...existing,
      scheduledFor: null,
      platformLinks: updatedLinks,
      status: deriveLocalPostStatus(updatedLinks, null),
      updatedAt: now,
    };
    writeLocalWorkspace({
      ...ws,
      posts: ws.posts.map((p) => (p.id === updated.id ? updated : p)),
    });
    return { post: updated } as unknown as T;
  }

  const postRetryMatch = cleanUrl.match(/^\/api\/posts\/([^/]+)\/retry\/([a-z]+)$/);
  if (postRetryMatch && upperMethod === 'POST' && isPlatformId(postRetryMatch[2])) {
    const existing = ws.posts.find((p) => p.id === postRetryMatch[1]);
    const platform = postRetryMatch[2];
    const acc = ws.accounts.find((a) => a.platform === platform);
    if (!existing || !acc) throw new Error('Postingan atau akun tidak ditemukan.');
    const retried = buildLocalPlatformLink(
      acc,
      composePlatformPayload(existing, platform),
      existing.mediaUrl,
      existing.mediaType,
      existing.scheduledFor
    );
    const nextLinks = existing.platformLinks.some((l) => l.platform === platform)
      ? existing.platformLinks.map((l) => (l.platform === platform ? retried : l))
      : [...existing.platformLinks, retried];
    const updated: CrossPostRecord = {
      ...existing,
      platformLinks: nextLinks,
      status: deriveLocalPostStatus(nextLinks, existing.scheduledFor),
      updatedAt: now,
    };
    writeLocalWorkspace({
      ...ws,
      posts: ws.posts.map((p) => (p.id === updated.id ? updated : p)),
    });
    return { post: updated } as unknown as T;
  }

  const postDeleteMatch = cleanUrl.match(/^\/api\/posts\/([^/]+)$/);
  if (postDeleteMatch && upperMethod === 'DELETE') {
    writeLocalWorkspace({
      ...ws,
      posts: ws.posts.filter((p) => p.id !== postDeleteMatch[1]),
    });
    return { ok: true } as unknown as T;
  }

  if (cleanUrl === '/api/templates' && upperMethod === 'POST') {
    const rawId = typeof body.id === 'string' ? body.id.trim() : '';
    const existing = rawId ? ws.templates.find((t) => t.id === rawId) : undefined;
    const candidate: VideoTemplateConfig = {
      id: existing?.id || rawId || makeLocalId('tpl'),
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
        typeof body.aspectRatio === 'string' && isVideoTemplateAspectRatio(body.aspectRatio)
          ? body.aspectRatio
          : existing?.aspectRatio || '9:16',
      watermarkPosition:
        typeof body.watermarkPosition === 'string' &&
        isVideoWatermarkPosition(body.watermarkPosition)
          ? body.watermarkPosition
          : existing?.watermarkPosition || 'bottom-right',
      introTitle:
        typeof body.introTitle === 'string'
          ? body.introTitle.trim()
          : existing?.introTitle || 'HIGAYON STUDIO',
      introSubtitle:
        typeof body.introSubtitle === 'string'
          ? body.introSubtitle.trim()
          : existing?.introSubtitle || 'Karya Visual & Cerita Harian · @higayon',
      outroTitle:
        typeof body.outroTitle === 'string'
          ? body.outroTitle.trim()
          : existing?.outroTitle || 'Terima Kasih Telah Menonton',
      outroSubtitle:
        typeof body.outroSubtitle === 'string'
          ? body.outroSubtitle.trim()
          : existing?.outroSubtitle || 'Ikuti terus pembaruan kami di @higayon',
      introClip:
        body.introClip === null
          ? null
          : body.introClip !== undefined
            ? (body.introClip as VideoTemplateConfig['introClip'])
            : existing?.introClip ?? null,
      outroClip:
        body.outroClip === null
          ? null
          : body.outroClip !== undefined
            ? (body.outroClip as VideoTemplateConfig['outroClip'])
            : existing?.outroClip ?? null,
      overlayImage:
        body.overlayImage === null
          ? null
          : body.overlayImage &&
              typeof body.overlayImage === 'object' &&
              typeof (body.overlayImage as Record<string, unknown>).mediaUrl === 'string'
            ? {
                mediaUrl: (body.overlayImage as { mediaUrl: string }).mediaUrl,
                fileName:
                  typeof (body.overlayImage as { fileName?: unknown }).fileName === 'string'
                    ? (body.overlayImage as { fileName: string }).fileName
                    : 'gambar-tempel.png',
                byteSize:
                  typeof (body.overlayImage as { byteSize?: unknown }).byteSize === 'number'
                    ? (body.overlayImage as { byteSize: number }).byteSize
                    : 0,
                position:
                  typeof (body.overlayImage as { position?: unknown }).position === 'string' &&
                  isTemplateOverlayPosition(
                    (body.overlayImage as { position: string }).position
                  )
                    ? ((body.overlayImage as { position: VideoTemplateConfig['overlayImage'] extends infer O
                        ? O extends { position: infer P }
                          ? P
                          : never
                        : never }).position)
                    : 'top-left',
              }
            : existing?.overlayImage ?? null,
      isDefault: existing?.isDefault,
      updatedAt: now,
    };

    const check = validateVideoTemplate(candidate);
    if (!check.valid) throw new Error(check.error);

    const templates = existing
      ? ws.templates.map((t) => (t.id === candidate.id ? candidate : t))
      : [candidate, ...ws.templates];
    const activeTemplateId = body.activate !== false ? candidate.id : ws.activeTemplateId;
    writeLocalWorkspace({ ...ws, templates, activeTemplateId });
    return { templates, activeTemplateId, template: candidate } as unknown as T;
  }

  const tplActivateMatch = cleanUrl.match(/^\/api\/templates\/([^/]+)\/activate$/);
  if (tplActivateMatch && upperMethod === 'POST') {
    const id = decodeURIComponent(tplActivateMatch[1]);
    if (!ws.templates.some((t) => t.id === id)) {
      throw new Error('Template video tidak ditemukan.');
    }
    writeLocalWorkspace({ ...ws, activeTemplateId: id });
    return { templates: ws.templates, activeTemplateId: id } as unknown as T;
  }

  const tplDeleteMatch = cleanUrl.match(/^\/api\/templates\/([^/]+)$/);
  if (tplDeleteMatch && upperMethod === 'DELETE') {
    if (ws.templates.length <= 1) {
      throw new Error('Minimal harus tersisa 1 template aktif.');
    }
    const id = decodeURIComponent(tplDeleteMatch[1]);
    const templates = ws.templates.filter((t) => t.id !== id);
    const activeTemplateId =
      ws.activeTemplateId === id ? templates[0].id : ws.activeTemplateId;
    writeLocalWorkspace({ ...ws, templates, activeTemplateId });
    return { templates, activeTemplateId } as unknown as T;
  }

  return null;
}
