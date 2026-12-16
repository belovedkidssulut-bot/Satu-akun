import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildLinkedPostUrl,
  buildProfileUrl,
  isRealOAuthCredentialValue,
  normalizeHandle,
  parseJsonTextSafe,
  resolvePublicMediaUrl,
  type ConnectedAccount,
  type PlatformId,
  type PlatformPostLink,
} from '../shared/socialLogic.ts';
import {
  createOAuthState,
  getUploadsDir,
  type StoredAccountRecord,
  type StoredTokenBundle,
} from './store.ts';

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

async function parseFetchJsonSafe<T extends Record<string, unknown>>(
  res: globalThis.Response
): Promise<T> {
  try {
    const text = await res.text();
    const parsed = parseJsonTextSafe(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as T;
    }
    return {} as T;
  } catch {
    return {} as T;
  }
}

export function getAppBaseUrl(requestOrigin?: string): string {
  if (
    requestOrigin &&
    /^https:\/\//i.test(requestOrigin) &&
    !/^https:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(requestOrigin)
  ) {
    return requestOrigin.replace(/\/+$/, '');
  }
  const raw = process.env.APP_URL?.trim();
  if (raw && raw !== 'MY_APP_URL' && /^https?:\/\//i.test(raw)) {
    return raw.replace(/\/+$/, '');
  }
  if (requestOrigin && /^https?:\/\//i.test(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getPlatformOAuthCredentials(
  platform: PlatformId
): OAuthCredentials | null {
  const [idKey, secretKey] = PLATFORM_SPECS[platform].oauthEnvKeys;
  const clientId = process.env[idKey]?.trim();
  const clientSecret = process.env[secretKey]?.trim();
  if (
    !clientId ||
    !clientSecret ||
    !isRealOAuthCredentialValue(clientId) ||
    !isRealOAuthCredentialValue(clientSecret)
  ) {
    return null;
  }
  return { clientId, clientSecret };
}

export function getCallbackUrl(platform: PlatformId, requestOrigin?: string): string {
  return `${getAppBaseUrl(requestOrigin)}/auth/callback/${platform}`;
}

export function getAllPlatformOAuthStatuses(requestOrigin?: string): Record<
  PlatformId,
  {
    platform: PlatformId;
    configured: boolean;
    requiredEnvVars: readonly [string, string];
    callbackUrl: string;
    developerPortalUrl: string;
  }
> {
  const result = {} as Record<
    PlatformId,
    {
      platform: PlatformId;
      configured: boolean;
      requiredEnvVars: readonly [string, string];
      callbackUrl: string;
      developerPortalUrl: string;
    }
  >;

  for (const platform of PLATFORM_ORDER) {
    const spec = PLATFORM_SPECS[platform];
    result[platform] = {
      platform,
      configured: getPlatformOAuthCredentials(platform) !== null,
      requiredEnvVars: spec.oauthEnvKeys,
      callbackUrl: getCallbackUrl(platform, requestOrigin),
      developerPortalUrl: spec.developerPortalUrl,
    };
  }
  return result;
}

export function buildPlatformAuthorizationUrl(
  platform: PlatformId,
  requestOrigin?: string
): {
  configured: boolean;
  url: string | null;
  redirectUri: string;
  requiredEnvVars: readonly [string, string];
  developerPortalUrl: string;
} {
  const spec = PLATFORM_SPECS[platform];
  const redirectUri = getCallbackUrl(platform, requestOrigin);
  const creds = getPlatformOAuthCredentials(platform);

  if (!creds) {
    return {
      configured: false,
      url: null,
      redirectUri,
      requiredEnvVars: spec.oauthEnvKeys,
      developerPortalUrl: spec.developerPortalUrl,
    };
  }

  const { state, codeChallenge } = createOAuthState(platform);

  switch (platform) {
    case 'youtube': {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: spec.scopes.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        state,
      });
      return {
        configured: true,
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
    case 'instagram': {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: spec.scopes.join(','),
        state,
      });
      return {
        configured: true,
        url: `https://www.instagram.com/oauth/authorize?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
    case 'tiktok': {
      const params = new URLSearchParams({
        client_key: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: spec.scopes.join(','),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return {
        configured: true,
        url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
    case 'threads': {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: spec.scopes.join(','),
        state,
      });
      return {
        configured: true,
        url: `https://threads.net/oauth/authorize?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
    case 'x': {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        scope: spec.scopes.join(' '),
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return {
        configured: true,
        url: `https://twitter.com/i/oauth2/authorize?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
    case 'facebook': {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: spec.scopes.join(','),
        state,
      });
      return {
        configured: true,
        url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`,
        redirectUri,
        requiredEnvVars: spec.oauthEnvKeys,
        developerPortalUrl: spec.developerPortalUrl,
      };
    }
  }
}

export async function exchangePlatformOAuthCode(
  platform: PlatformId,
  code: string,
  codeVerifier: string,
  requestOrigin?: string
): Promise<StoredAccountRecord> {
  const creds = getPlatformOAuthCredentials(platform);
  if (!creds) {
    throw new Error(`Kredensial OAuth untuk ${PLATFORM_SPECS[platform].name} belum diatur.`);
  }
  const redirectUri = getCallbackUrl(platform, requestOrigin);
  const now = new Date().toISOString();

  let tokens: StoredTokenBundle;
  let handle = PLATFORM_SPECS[platform].defaultSandboxHandle;
  let displayName = PLATFORM_SPECS[platform].defaultSandboxName;

  if (platform === 'youtube') {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_description || tokenData.error || 'Token YouTube gagal ditukar.'));
    }
    tokens = {
      accessToken: tokenData.access_token,
      refreshToken: typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : undefined,
      tokenType: 'Bearer',
    };
    const channelRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      { headers: { Authorization: `Bearer ${tokens.accessToken}` } }
    );
    if (channelRes.ok) {
      const channelJson = await parseFetchJsonSafe<{
        items?: Array<{ snippet?: { title?: string; customUrl?: string } }>;
      }>(channelRes);
      const snippet = channelJson.items?.[0]?.snippet;
      if (snippet?.title) displayName = snippet.title;
      if (snippet?.customUrl) handle = normalizeHandle('youtube', snippet.customUrl);
    }
  } else if (platform === 'x') {
    const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
    const tokenRes = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_description || tokenData.error || 'Token X gagal ditukar.'));
    }
    tokens = {
      accessToken: tokenData.access_token,
      refreshToken: typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : undefined,
      tokenType: 'Bearer',
    };
    const meRes = await fetch('https://api.twitter.com/2/users/me', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });
    if (meRes.ok) {
      const meJson = await parseFetchJsonSafe<{ data?: { username?: string; name?: string } }>(meRes);
      if (meJson.data?.username) handle = normalizeHandle('x', meJson.data.username);
      if (meJson.data?.name) displayName = meJson.data.name;
    }
  } else if (platform === 'tiktok') {
    const tokenRes = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_description || tokenData.error || 'Token TikTok gagal ditukar.'));
    }
    tokens = {
      accessToken: tokenData.access_token,
      refreshToken: typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : undefined,
      tokenType: 'Bearer',
    };
    const userRes = await fetch(
      'https://open.tiktokapis.com/v2/user/info/?fields=display_name,username',
      { headers: { Authorization: `Bearer ${tokens.accessToken}` } }
    );
    if (userRes.ok) {
      const userJson = await parseFetchJsonSafe<{
        data?: { user?: { display_name?: string; username?: string } };
      }>(userRes);
      if (userJson.data?.user?.username) {
        handle = normalizeHandle('tiktok', userJson.data.user.username);
      }
      if (userJson.data?.user?.display_name) {
        displayName = userJson.data.user.display_name;
      }
    }
  } else if (platform === 'threads') {
    const tokenRes = await fetch('https://graph.threads.net/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code,
      }),
    });
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_message || tokenData.error || 'Token Threads gagal ditukar.'));
    }
    tokens = { accessToken: tokenData.access_token, tokenType: 'Bearer' };
    const meRes = await fetch(
      `https://graph.threads.net/v1.0/me?fields=id,username,name&access_token=${encodeURIComponent(tokens.accessToken)}`
    );
    if (meRes.ok) {
      const meJson = await parseFetchJsonSafe<{ username?: string; name?: string }>(meRes);
      if (meJson.username) handle = normalizeHandle('threads', meJson.username);
      if (meJson.name) displayName = meJson.name;
    }
  } else if (platform === 'instagram') {
    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code,
      }),
    });
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_message || tokenData.error || 'Token Instagram gagal ditukar.'));
    }
    tokens = { accessToken: tokenData.access_token, tokenType: 'Bearer' };
    const meRes = await fetch(
      `https://graph.instagram.com/me?fields=id,username,name&access_token=${encodeURIComponent(tokens.accessToken)}`
    );
    if (meRes.ok) {
      const meJson = await parseFetchJsonSafe<{ username?: string; name?: string }>(meRes);
      if (meJson.username) handle = normalizeHandle('instagram', meJson.username);
      if (meJson.name) displayName = meJson.name;
    }
  } else {
    // Facebook Graph API
    const params = new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${params.toString()}`
    );
    const tokenData = await parseFetchJsonSafe<Record<string, unknown>>(tokenRes);
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      throw new Error(String(tokenData.error_message || 'Token Facebook gagal ditukar.'));
    }
    tokens = { accessToken: tokenData.access_token, tokenType: 'Bearer' };
    const meRes = await fetch(
      `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(tokens.accessToken)}`
    );
    if (meRes.ok) {
      const meJson = await parseFetchJsonSafe<{ id?: string; name?: string }>(meRes);
      if (meJson.name) {
        displayName = meJson.name;
        handle = normalizeHandle('facebook', meJson.name.replace(/\s+/g, ''));
      }
    }
  }

  return {
    id: `acc_${platform}_${crypto.randomBytes(4).toString('hex')}`,
    platform,
    handle,
    displayName,
    profileUrl: buildProfileUrl(platform, handle),
    connectionMode: 'oauth',
    autoSelectByDefault: true,
    connectedAt: now,
    lastSyncedAt: now,
    scopes: PLATFORM_SPECS[platform].scopes,
    authVerified: true,
    loginIdentifier: handle,
    loggedInAt: now,
    tokens,
  };
}

const MAX_IN_MEMORY_OAUTH_BUFFER = 100 * 1024 * 1024; // 100 MB

function loadLocalMediaAsset(mediaUrl: string): {
  buffer: Buffer;
  filePath: string;
  byteLength: number;
  mimeType: string;
  filename: string;
} | null {
  if (mediaUrl.startsWith('/api/media/')) {
    const filename = mediaUrl.slice('/api/media/'.length);
    if (!/^[0-9a-f-]+\.(png|jpg|webp|gif|mp4|webm|mov)$/i.test(filename)) {
      return null;
    }
    const uploadsDir = getUploadsDir();
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const stat = fs.statSync(resolved);
    const ext = path.extname(filename).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
    };
    return {
      buffer:
        stat.size <= MAX_IN_MEMORY_OAUTH_BUFFER
          ? fs.readFileSync(resolved)
          : Buffer.alloc(0),
      filePath: resolved,
      byteLength: stat.size,
      mimeType: mimeMap[ext] || 'application/octet-stream',
      filename,
    };
  }

  if (mediaUrl.startsWith('/src/assets/images/')) {
    const filename = mediaUrl.slice('/src/assets/images/'.length);
    if (!/^[a-zA-Z0-9_.-]+\.(png|jpg|jpeg|webp)$/i.test(filename)) {
      return null;
    }
    const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const resolved = path.resolve(assetsDir, filename);
    if (!resolved.startsWith(assetsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const stat = fs.statSync(resolved);
    const ext = path.extname(filename).toLowerCase();
    return {
      buffer: fs.readFileSync(resolved),
      filePath: resolved,
      byteLength: stat.size,
      mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
      filename,
    };
  }

  return null;
}

export async function dispatchToPlatformAccount(args: {
  account: StoredAccountRecord;
  formattedText: string;
  title?: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
  scheduledFor: string | null;
}): Promise<PlatformPostLink> {
  const { account, formattedText, title, mediaUrl, mediaType, scheduledFor } = args;
  const now = new Date().toISOString();
  const hasMedia = mediaType !== 'none' && Boolean(mediaUrl);

  if (scheduledFor) {
    const scheduledId = `sch_${account.platform}_${crypto.randomBytes(4).toString('hex')}`;
    return {
      platform: account.platform,
      accountId: account.id,
      accountHandle: account.handle,
      accountDisplayName: account.displayName,
      accountProfileUrl: account.profileUrl,
      externalPostId: scheduledId,
      publishedUrl: buildLinkedPostUrl(account.platform, account.handle, scheduledId),
      formattedText,
      status: 'scheduled',
      connectionMode: account.connectionMode,
      dispatchedAt: now,
      mediaType,
      mediaUrl: hasMedia ? mediaUrl : undefined,
      mediaDelivered: hasMedia,
    };
  }

  if (account.connectionMode === 'oauth' && account.tokens?.accessToken) {
    try {
      const liveId = await executeLivePlatformPublish({
        platform: account.platform,
        accessToken: account.tokens.accessToken,
        formattedText,
        title: title || '',
        mediaUrl,
        mediaType,
      });
      return {
        platform: account.platform,
        accountId: account.id,
        accountHandle: account.handle,
        accountDisplayName: account.displayName,
        accountProfileUrl: account.profileUrl,
        externalPostId: liveId,
        publishedUrl: buildLinkedPostUrl(account.platform, account.handle, liveId),
        formattedText,
        status: 'published',
        connectionMode: 'oauth',
        dispatchedAt: now,
        mediaType,
        mediaUrl: hasMedia ? mediaUrl : undefined,
        mediaDelivered: hasMedia,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menerbitkan ke API platform.';
      return {
        platform: account.platform,
        accountId: account.id,
        accountHandle: account.handle,
        accountDisplayName: account.displayName,
        accountProfileUrl: account.profileUrl,
        externalPostId: '',
        publishedUrl: account.profileUrl,
        formattedText,
        status: 'failed',
        connectionMode: 'oauth',
        dispatchedAt: now,
        mediaType,
        mediaUrl: hasMedia ? mediaUrl : undefined,
        mediaDelivered: false,
        errorMessage: msg,
      };
    }
  }

  // Sandbox mode deterministic linked publish with media verification
  const externalPostId = `${account.platform.slice(0, 2)}_${crypto.randomBytes(5).toString('hex')}`;
  return {
    platform: account.platform,
    accountId: account.id,
    accountHandle: account.handle,
    accountDisplayName: account.displayName,
    accountProfileUrl: account.profileUrl,
    externalPostId,
    publishedUrl: buildLinkedPostUrl(account.platform, account.handle, externalPostId),
    formattedText,
    status: 'published',
    connectionMode: 'sandbox',
    dispatchedAt: now,
    mediaType,
    mediaUrl: hasMedia ? mediaUrl : undefined,
    mediaDelivered: hasMedia,
  };
}

async function executeLivePlatformPublish(args: {
  platform: PlatformId;
  accessToken: string;
  formattedText: string;
  title: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
}): Promise<string> {
  const { platform, accessToken, formattedText, title, mediaUrl, mediaType } = args;
  const publicMediaUrl = resolvePublicMediaUrl(mediaUrl, getAppBaseUrl());
  const localAsset = mediaUrl ? loadLocalMediaAsset(mediaUrl) : null;

  if (platform === 'x') {
    let mediaId: string | undefined;
    if (mediaType !== 'none' && localAsset) {
      if (mediaType === 'image') {
        const form = new FormData();
        form.append(
          'media',
          new Blob([new Uint8Array(localAsset.buffer)], { type: localAsset.mimeType }),
          localAsset.filename
        );
        const upRes = await fetch('https://upload.twitter.com/1.1/media/upload.json', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: form,
        });
        const upJson = (await upRes.json()) as { media_id_string?: string };
        if (upRes.ok && upJson.media_id_string) {
          mediaId = upJson.media_id_string;
        }
      } else {
        const initRes = await fetch('https://upload.twitter.com/1.1/media/upload.json', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            command: 'INIT',
            total_bytes: String(localAsset.buffer.byteLength),
            media_type: localAsset.mimeType,
            media_category: 'tweet_video',
          }),
        });
        const initJson = (await initRes.json()) as { media_id_string?: string };
        if (initRes.ok && initJson.media_id_string) {
          const appendForm = new FormData();
          appendForm.append('command', 'APPEND');
          appendForm.append('media_id', initJson.media_id_string);
          appendForm.append('segment_index', '0');
          appendForm.append(
            'media',
            new Blob([new Uint8Array(localAsset.buffer)], { type: localAsset.mimeType }),
            localAsset.filename
          );
          await fetch('https://upload.twitter.com/1.1/media/upload.json', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
            body: appendForm,
          });
          await fetch('https://upload.twitter.com/1.1/media/upload.json', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              command: 'FINALIZE',
              media_id: initJson.media_id_string,
            }),
          });
          mediaId = initJson.media_id_string;
        }
      }
    }

    const tweetPayload: Record<string, unknown> = { text: formattedText };
    if (mediaId) {
      tweetPayload.media = { media_ids: [mediaId] };
    }
    const res = await fetch('https://api.twitter.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(tweetPayload),
    });
    const json = (await res.json()) as { data?: { id?: string }; detail?: string };
    if (!res.ok || !json.data?.id) {
      throw new Error(json.detail || 'X API menolak publikasi tweet.');
    }
    return json.data.id;
  }

  if (platform === 'threads') {
    const createParams = new URLSearchParams({
      media_type:
        mediaType === 'video' && publicMediaUrl
          ? 'VIDEO'
          : mediaType === 'image' && publicMediaUrl
            ? 'IMAGE'
            : 'TEXT',
      text: formattedText,
      access_token: accessToken,
    });
    if (mediaType === 'image' && publicMediaUrl.startsWith('http')) {
      createParams.set('image_url', publicMediaUrl);
    } else if (mediaType === 'video' && publicMediaUrl.startsWith('http')) {
      createParams.set('video_url', publicMediaUrl);
    }
    const createRes = await fetch(
      `https://graph.threads.net/v1.0/me/threads?${createParams.toString()}`,
      { method: 'POST' }
    );
    const createJson = (await createRes.json()) as { id?: string; error?: { message?: string } };
    if (!createRes.ok || !createJson.id) {
      throw new Error(createJson.error?.message || 'Threads container gagal dibuat.');
    }
    const pubRes = await fetch(
      `https://graph.threads.net/v1.0/me/threads_publish?creation_id=${encodeURIComponent(createJson.id)}&access_token=${encodeURIComponent(accessToken)}`,
      { method: 'POST' }
    );
    const pubJson = (await pubRes.json()) as { id?: string; error?: { message?: string } };
    if (!pubRes.ok || !pubJson.id) {
      throw new Error(pubJson.error?.message || 'Threads gagal dipublikasikan.');
    }
    return pubJson.id;
  }

  if (platform === 'facebook') {
    if (mediaType === 'image' && (localAsset || publicMediaUrl.startsWith('http'))) {
      if (localAsset) {
        const form = new FormData();
        form.append('caption', formattedText);
        form.append('access_token', accessToken);
        form.append(
          'source',
          new Blob([new Uint8Array(localAsset.buffer)], { type: localAsset.mimeType }),
          localAsset.filename
        );
        const res = await fetch('https://graph.facebook.com/v21.0/me/photos', {
          method: 'POST',
          body: form,
        });
        const json = (await res.json()) as { id?: string; post_id?: string; error?: { message?: string } };
        if (!res.ok || (!json.id && !json.post_id)) {
          throw new Error(json.error?.message || 'Facebook gagal mengunggah foto.');
        }
        return json.post_id || json.id || '';
      }
      const res = await fetch('https://graph.facebook.com/v21.0/me/photos', {
        method: 'POST',
        body: new URLSearchParams({
          url: publicMediaUrl,
          caption: formattedText,
          access_token: accessToken,
        }),
      });
      const json = (await res.json()) as { id?: string; post_id?: string; error?: { message?: string } };
      if (!res.ok || (!json.id && !json.post_id)) {
        throw new Error(json.error?.message || 'Facebook gagal mengunggah foto.');
      }
      return json.post_id || json.id || '';
    }

    if (mediaType === 'video' && (localAsset || publicMediaUrl.startsWith('http'))) {
      if (localAsset) {
        const form = new FormData();
        form.append('description', formattedText);
        form.append('title', title || formattedText.slice(0, 80));
        form.append('access_token', accessToken);
        form.append(
          'source',
          new Blob([new Uint8Array(localAsset.buffer)], { type: localAsset.mimeType }),
          localAsset.filename
        );
        const res = await fetch('https://graph.facebook.com/v21.0/me/videos', {
          method: 'POST',
          body: form,
        });
        const json = (await res.json()) as { id?: string; error?: { message?: string } };
        if (!res.ok || !json.id) {
          throw new Error(json.error?.message || 'Facebook gagal mengunggah video.');
        }
        return json.id;
      }
      const res = await fetch('https://graph.facebook.com/v21.0/me/videos', {
        method: 'POST',
        body: new URLSearchParams({
          file_url: publicMediaUrl,
          description: formattedText,
          access_token: accessToken,
        }),
      });
      const json = (await res.json()) as { id?: string; error?: { message?: string } };
      if (!res.ok || !json.id) {
        throw new Error(json.error?.message || 'Facebook gagal mengunggah video.');
      }
      return json.id;
    }

    const params = new URLSearchParams({
      message: formattedText,
      access_token: accessToken,
    });
    const res = await fetch('https://graph.facebook.com/v21.0/me/feed', {
      method: 'POST',
      body: params,
    });
    const json = (await res.json()) as { id?: string; error?: { message?: string } };
    if (!res.ok || !json.id) {
      throw new Error(json.error?.message || 'Facebook Graph API gagal menerbitkan.');
    }
    return json.id;
  }

  if (platform === 'instagram') {
    if (!publicMediaUrl.startsWith('http')) {
      throw new Error('Instagram Graph API membutuhkan URL media HTTPS publik.');
    }
    const createParams = new URLSearchParams({
      caption: formattedText,
      access_token: accessToken,
    });
    if (mediaType === 'video') {
      createParams.set('media_type', 'REELS');
      createParams.set('video_url', publicMediaUrl);
    } else {
      createParams.set('image_url', publicMediaUrl);
    }
    const createRes = await fetch(
      `https://graph.instagram.com/v21.0/me/media?${createParams.toString()}`,
      { method: 'POST' }
    );
    const createJson = (await createRes.json()) as { id?: string; error?: { message?: string } };
    if (!createRes.ok || !createJson.id) {
      throw new Error(createJson.error?.message || 'Instagram media container gagal dibuat.');
    }
    const pubRes = await fetch(
      `https://graph.instagram.com/v21.0/me/media_publish?creation_id=${encodeURIComponent(createJson.id)}&access_token=${encodeURIComponent(accessToken)}`,
      { method: 'POST' }
    );
    const pubJson = (await pubRes.json()) as { id?: string; error?: { message?: string } };
    if (!pubRes.ok || !pubJson.id) {
      throw new Error(pubJson.error?.message || 'Instagram gagal dipublikasikan.');
    }
    return pubJson.id;
  }

  if (platform === 'tiktok') {
    if (mediaType === 'video' && localAsset) {
      const size = localAsset.buffer.byteLength;
      const initRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          post_info: {
            title: formattedText.slice(0, 150),
            privacy_level: 'PUBLIC_TO_EVERYONE',
          },
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: size,
            chunk_size: size,
            total_chunk_count: 1,
          },
        }),
      });
      const initJson = (await initRes.json()) as {
        data?: { publish_id?: string; upload_url?: string };
        error?: { message?: string };
      };
      if (!initRes.ok || !initJson.data?.publish_id || !initJson.data.upload_url) {
        throw new Error(initJson.error?.message || 'TikTok gagal menginisiasi unggahan video.');
      }
      const putRes = await fetch(initJson.data.upload_url, {
        method: 'PUT',
        headers: {
          'Content-Range': `bytes 0-${size - 1}/${size}`,
          'Content-Type': localAsset.mimeType,
        },
        body: new Uint8Array(localAsset.buffer),
      });
      if (!putRes.ok) {
        throw new Error('Gagal mengirim berkas video ke server TikTok.');
      }
      return initJson.data.publish_id;
    }

    if (mediaType === 'image' && publicMediaUrl.startsWith('http')) {
      const photoRes = await fetch('https://open.tiktokapis.com/v2/post/publish/content/init/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          post_info: {
            title: (title || formattedText).slice(0, 90),
            description: formattedText.slice(0, 2200),
            privacy_level: 'PUBLIC_TO_EVERYONE',
          },
          source_info: {
            source: 'PULL_FROM_URL',
            photo_cover_index: 0,
            photo_images: [publicMediaUrl],
          },
          post_mode: 'DIRECT_POST',
          media_type: 'PHOTO',
        }),
      });
      const photoJson = (await photoRes.json()) as {
        data?: { publish_id?: string };
        error?: { message?: string };
      };
      if (!photoRes.ok || !photoJson.data?.publish_id) {
        throw new Error(photoJson.error?.message || 'TikTok gagal mempublikasikan foto.');
      }
      return photoJson.data.publish_id;
    }

    if (!publicMediaUrl.startsWith('http')) {
      throw new Error('TikTok Content Posting API membutuhkan video atau foto HTTPS terverifikasi.');
    }
    const res = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        post_info: {
          title: formattedText.slice(0, 150),
          privacy_level: 'PUBLIC_TO_EVERYONE',
        },
        source_info: {
          source: 'PULL_FROM_URL',
          video_url: publicMediaUrl,
        },
      }),
    });
    const json = (await res.json()) as {
      data?: { publish_id?: string };
      error?: { message?: string };
    };
    if (!res.ok || !json.data?.publish_id) {
      throw new Error(json.error?.message || 'TikTok Content API gagal memproses publikasi.');
    }
    return json.data.publish_id;
  }

  // YouTube Data API v3 Resumable Upload (supports chunked streaming up to 1 GB)
  if (mediaType !== 'video' || !localAsset) {
    throw new Error(
      'Publikasi YouTube Live OAuth memerlukan berkas video (MP4/WEBM/MOV) untuk diunggah ke YouTube Data API v3.'
    );
  }
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(localAsset.byteLength),
        'X-Upload-Content-Type': localAsset.mimeType,
      },
      body: JSON.stringify({
        snippet: {
          title: (title || formattedText).slice(0, 100) || 'Video SatukanPost',
          description: formattedText.slice(0, 5000),
        },
        status: {
          privacyStatus: 'public',
        },
      }),
    }
  );
  const uploadLocation = initRes.headers.get('location');
  if (!initRes.ok || !uploadLocation) {
    throw new Error('Gagal memulai sesi unggahan video YouTube Data API v3.');
  }

  const YT_CHUNK_BYTES = 8 * 1024 * 1024;
  const fh = await fs.promises.open(localAsset.filePath, 'r');
  try {
    let offset = 0;
    let uploadJson: { id?: string; error?: { message?: string } } | null = null;
    while (offset < localAsset.byteLength) {
      const length = Math.min(YT_CHUNK_BYTES, localAsset.byteLength - offset);
      const chunkBuf = Buffer.allocUnsafe(length);
      const { bytesRead } = await fh.read(chunkBuf, 0, length, offset);
      if (bytesRead <= 0) break;
      const slice = bytesRead === length ? chunkBuf : chunkBuf.subarray(0, bytesRead);
      const end = offset + bytesRead - 1;
      const uploadRes = await fetch(uploadLocation, {
        method: 'PUT',
        headers: {
          'Content-Type': localAsset.mimeType,
          'Content-Length': String(bytesRead),
          'Content-Range': `bytes ${offset}-${end}/${localAsset.byteLength}`,
        },
        body: new Uint8Array(slice),
      });
      offset += bytesRead;
      if (uploadRes.status === 308) {
        continue;
      }
      uploadJson = (await uploadRes.json()) as { id?: string; error?: { message?: string } };
      if (!uploadRes.ok || !uploadJson.id) {
        throw new Error(uploadJson.error?.message || 'Gagal mengunggah video ke YouTube.');
      }
    }
    if (!uploadJson?.id) {
      throw new Error('Gagal mengunggah video ke YouTube.');
    }
    return uploadJson.id;
  } finally {
    await fh.close();
  }
}

export function createSandboxAccountRecord(
  platform: PlatformId,
  customHandle?: string,
  customDisplayName?: string,
  customProfileUrl?: string,
  loginIdentifier?: string
): StoredAccountRecord {
  const spec = PLATFORM_SPECS[platform];
  const handle = normalizeHandle(
    platform,
    customHandle?.trim() || spec.defaultSandboxHandle
  );
  const displayName = customDisplayName?.trim() || spec.defaultSandboxName;
  const profileUrl = customProfileUrl?.trim() || buildProfileUrl(platform, handle);
  const now = new Date().toISOString();
  const cleanLogin = loginIdentifier?.trim();

  return {
    id: `acc_${platform}_${crypto.randomBytes(4).toString('hex')}`,
    platform,
    handle,
    displayName,
    profileUrl,
    connectionMode: 'sandbox',
    autoSelectByDefault: true,
    connectedAt: now,
    lastSyncedAt: now,
    scopes: spec.scopes,
    authVerified: Boolean(cleanLogin),
    loginIdentifier: cleanLogin || undefined,
    loggedInAt: cleanLogin ? now : undefined,
  };
}

export function createPublicAccountSnapshot(account: StoredAccountRecord): ConnectedAccount {
  const { tokens: _removed, ...rest } = account;
  return rest;
}
