import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  buildProfileUrl,
  type ConnectedAccount,
  type CrossPostRecord,
  type PlatformId,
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
  return { accounts, posts: [] };
}

function readDatabase(): PersistedDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialWorkspaceDatabase();
    writeDatabase(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
    return {
      accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
    };
  } catch {
    return { accounts: {}, posts: [] };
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
