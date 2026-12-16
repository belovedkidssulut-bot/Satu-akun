import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildProfileUrl,
  buildUnifiedHubSlug,
  createDefaultVideoTemplates,
  type ConnectedAccount,
  type CrossPostRecord,
  type PlatformId,
  type UnifiedSocialHub,
  type VideoTemplateConfig,
} from '../shared/socialLogic.ts';

export interface StoredTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  tokenType?: string;
}

export interface StoredAccountRecord extends ConnectedAccount {
  tokens?: StoredTokenBundle;
}

export interface OAuthPendingState {
  platform: PlatformId;
  codeVerifier: string;
  createdAt: number;
}

interface PersistedDatabase {
  accounts: Partial<Record<PlatformId, StoredAccountRecord>>;
  posts: CrossPostRecord[];
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
  unifiedHub?: UnifiedSocialHub;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const CHUNKS_DIR = path.resolve(UPLOADS_DIR, 'chunks');
const DB_FILE = path.resolve(DATA_DIR, 'satukanpost-db.json');

function ensureStorageDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(CHUNKS_DIR)) {
    fs.mkdirSync(CHUNKS_DIR, { recursive: true });
  }
}

export function getUploadsDir(): string {
  ensureStorageDirs();
  return UPLOADS_DIR;
}

export function getChunksDir(): string {
  ensureStorageDirs();
  return CHUNKS_DIR;
}

function createInitialWorkspaceDatabase(): PersistedDatabase {
  const now = new Date().toISOString();
  const accounts: Partial<Record<PlatformId, StoredAccountRecord>> = {};
  for (const platform of PLATFORM_ORDER) {
    const spec = PLATFORM_SPECS[platform];
    accounts[platform] = {
      id: `acc_${platform}_${crypto.randomBytes(4).toString('hex')}`,
      platform,
      handle: spec.defaultSandboxHandle,
      displayName: spec.defaultSandboxName,
      profileUrl: buildProfileUrl(platform, spec.defaultSandboxHandle),
      connectionMode: 'sandbox',
      autoSelectByDefault: true,
      connectedAt: now,
      lastSyncedAt: now,
      scopes: spec.scopes,
    };
  }
  const templates = createDefaultVideoTemplates();
  return {
    accounts,
    posts: [],
    templates,
    activeTemplateId: templates[0].id,
    unifiedHub: {
      masterName: 'Higayon Studio',
      slug: 'higayon',
      updatedAt: now,
    },
  };
}

function readDatabase(): PersistedDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialWorkspaceDatabase();
    writeDatabase(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8').trim();
    if (!raw) {
      const initial = createInitialWorkspaceDatabase();
      writeDatabase(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
    const defaultTemplates = createDefaultVideoTemplates();
    const templates =
      Array.isArray(parsed.templates) && parsed.templates.length > 0
        ? parsed.templates
        : defaultTemplates;
    const activeTemplateId =
      typeof parsed.activeTemplateId === 'string' &&
      templates.some((t) => t.id === parsed.activeTemplateId)
        ? parsed.activeTemplateId
        : templates[0].id;
    const unifiedHub: UnifiedSocialHub =
      parsed.unifiedHub &&
      typeof parsed.unifiedHub === 'object' &&
      typeof parsed.unifiedHub.slug === 'string'
        ? parsed.unifiedHub
        : {
            masterName: 'Higayon Studio',
            slug: buildUnifiedHubSlug(
              'Higayon Studio',
              parsed.accounts?.youtube?.handle || '@higayon'
            ),
            updatedAt: new Date().toISOString(),
          };
    return {
      accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      templates,
      activeTemplateId,
      unifiedHub,
    };
  } catch {
    const defaultTemplates = createDefaultVideoTemplates();
    return {
      accounts: {},
      posts: [],
      templates: defaultTemplates,
      activeTemplateId: defaultTemplates[0].id,
      unifiedHub: {
        masterName: 'Higayon Studio',
        slug: 'higayon',
        updatedAt: new Date().toISOString(),
      },
    };
  }
}

function writeDatabase(db: PersistedDatabase): void {
  ensureStorageDirs();
  const tmpFile = `${DB_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function toPublicAccount(record: StoredAccountRecord): ConnectedAccount {
  const { tokens: _omitted, ...publicAccount } = record;
  return publicAccount;
}

export function listPublicAccounts(): ConnectedAccount[] {
  const db = readDatabase();
  return Object.values(db.accounts)
    .filter((acc): acc is StoredAccountRecord => Boolean(acc))
    .map(toPublicAccount);
}

export function getStoredAccount(platform: PlatformId): StoredAccountRecord | null {
  const db = readDatabase();
  return db.accounts[platform] ?? null;
}

export function upsertStoredAccount(record: StoredAccountRecord): ConnectedAccount {
  const db = readDatabase();
  db.accounts[record.platform] = record;
  writeDatabase(db);
  return toPublicAccount(record);
}

export function upsertManyStoredAccounts(records: StoredAccountRecord[]): ConnectedAccount[] {
  const db = readDatabase();
  for (const record of records) {
    db.accounts[record.platform] = record;
  }
  writeDatabase(db);
  return records.map(toPublicAccount);
}

export function getUnifiedHub(): UnifiedSocialHub {
  const db = readDatabase();
  return (
    db.unifiedHub ?? {
      masterName: 'Higayon Studio',
      slug: buildUnifiedHubSlug('Higayon Studio', db.accounts.youtube?.handle || '@higayon'),
      updatedAt: new Date().toISOString(),
    }
  );
}

export function setUnifiedHub(hub: UnifiedSocialHub): UnifiedSocialHub {
  const db = readDatabase();
  db.unifiedHub = hub;
  writeDatabase(db);
  return hub;
}

export function updatePublicAccountSettings(
  platform: PlatformId,
  updates: {
    handle?: string;
    displayName?: string;
    profileUrl?: string;
    autoSelectByDefault?: boolean;
  }
): ConnectedAccount | null {
  const db = readDatabase();
  const existing = db.accounts[platform];
  if (!existing) return null;

  const updated: StoredAccountRecord = {
    ...existing,
    handle: updates.handle ?? existing.handle,
    displayName: updates.displayName ?? existing.displayName,
    profileUrl: updates.profileUrl ?? existing.profileUrl,
    autoSelectByDefault:
      typeof updates.autoSelectByDefault === 'boolean'
        ? updates.autoSelectByDefault
        : existing.autoSelectByDefault,
    lastSyncedAt: new Date().toISOString(),
  };
  db.accounts[platform] = updated;
  writeDatabase(db);
  return toPublicAccount(updated);
}

export function removeStoredAccount(platform: PlatformId): boolean {
  const db = readDatabase();
  if (!db.accounts[platform]) return false;
  delete db.accounts[platform];
  writeDatabase(db);
  return true;
}

export function listPosts(): CrossPostRecord[] {
  const db = readDatabase();
  return [...db.posts].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function getPostById(id: string): CrossPostRecord | null {
  const db = readDatabase();
  return db.posts.find((p) => p.id === id) ?? null;
}

export function savePost(record: CrossPostRecord): CrossPostRecord {
  const db = readDatabase();
  const idx = db.posts.findIndex((p) => p.id === record.id);
  if (idx >= 0) {
    db.posts[idx] = record;
  } else {
    db.posts.unshift(record);
  }
  writeDatabase(db);
  return record;
}

export function deletePostById(id: string): boolean {
  const db = readDatabase();
  const next = db.posts.filter((p) => p.id !== id);
  if (next.length === db.posts.length) return false;
  db.posts = next;
  writeDatabase(db);
  return true;
}

const oauthStateMap = new Map<string, OAuthPendingState>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function createOAuthState(platform: PlatformId): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, value] of oauthStateMap.entries()) {
    if (now - value.createdAt > STATE_TTL_MS) {
      oauthStateMap.delete(key);
    }
  }
  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  oauthStateMap.set(state, {
    platform,
    codeVerifier,
    createdAt: now,
  });

  return { state, codeVerifier, codeChallenge };
}

export function consumeOAuthState(
  state: string,
  expectedPlatform: PlatformId
): OAuthPendingState | null {
  const entry = oauthStateMap.get(state);
  if (!entry) return null;
  oauthStateMap.delete(state);
  if (entry.platform !== expectedPlatform) return null;
  if (Date.now() - entry.createdAt > STATE_TTL_MS) return null;
  return entry;
}

export function listVideoTemplates(): {
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
} {
  const db = readDatabase();
  return {
    templates: db.templates,
    activeTemplateId: db.activeTemplateId,
  };
}

export function getVideoTemplateById(id: string): VideoTemplateConfig | null {
  const db = readDatabase();
  return db.templates.find((t) => t.id === id) ?? null;
}

export function saveVideoTemplate(
  template: VideoTemplateConfig,
  activate = true
): { templates: VideoTemplateConfig[]; activeTemplateId: string; template: VideoTemplateConfig } {
  const db = readDatabase();
  const idx = db.templates.findIndex((t) => t.id === template.id);
  if (idx >= 0) {
    db.templates[idx] = template;
  } else {
    db.templates.unshift(template);
  }
  if (activate) {
    db.activeTemplateId = template.id;
  }
  writeDatabase(db);
  return {
    templates: db.templates,
    activeTemplateId: db.activeTemplateId,
    template,
  };
}

export function setActiveVideoTemplate(id: string): {
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
} | null {
  const db = readDatabase();
  if (!db.templates.some((t) => t.id === id)) {
    return null;
  }
  db.activeTemplateId = id;
  writeDatabase(db);
  return {
    templates: db.templates,
    activeTemplateId: db.activeTemplateId,
  };
}

export function deleteVideoTemplateById(id: string): {
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
} | null {
  const db = readDatabase();
  if (db.templates.length <= 1) {
    return null;
  }
  const next = db.templates.filter((t) => t.id !== id);
  if (next.length === db.templates.length) {
    return null;
  }
  db.templates = next;
  if (db.activeTemplateId === id) {
    db.activeTemplateId = next[0].id;
  }
  writeDatabase(db);
  return {
    templates: db.templates,
    activeTemplateId: db.activeTemplateId,
  };
}

