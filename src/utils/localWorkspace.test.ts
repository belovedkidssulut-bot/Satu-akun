import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeLocalApiFallback,
  readLocalWorkspace,
  shouldUseStaticHostFallback,
} from './localWorkspace';

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, val: string) => {
      memoryStorage.set(key, val);
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
    clear: () => {
      memoryStorage.clear();
    },
  },
  configurable: true,
});

test('shouldUseStaticHostFallback detects static 404/405 and HTML SPA responses', () => {
  assert.equal(shouldUseStaticHostFallback(404, null, '/api/workspace'), true);
  assert.equal(shouldUseStaticHostFallback(404, null, '/api/accounts/link-bundle', '<html>404</html>'), true);
  assert.equal(shouldUseStaticHostFallback(200, null, '/api/posts/publish', '<!doctype html>'), true);
  assert.equal(
    shouldUseStaticHostFallback(404, { error: 'Postingan tidak ditemukan.' }, '/api/posts/123'),
    false
  );
});

test('executeLocalApiFallback handles workspace, 6-address link bundle, and posting cleanly when backend is 404', () => {
  memoryStorage.clear();

  const ws = executeLocalApiFallback<{ accounts: unknown[]; unifiedHub: { slug: string } }>(
    '/api/workspace',
    'GET'
  );
  assert.ok(ws);
  assert.equal(ws.accounts.length, 6);
  assert.equal(ws.unifiedHub.slug, 'higayon');

  const linked = executeLocalApiFallback<{
    accounts: Array<{ platform: string; handle: string; profileUrl: string }>;
    unifiedHub: { masterName: string; slug: string };
  }>(
    '/api/accounts/link-bundle',
    'POST',
    JSON.stringify({
      masterName: 'Higayon Creator',
      addresses: {
        youtube: 'https://www.youtube.com/@higayonyt',
        instagram: 'https://www.instagram.com/higayonig/',
        tiktok: 'https://www.tiktok.com/@higayontt',
        threads: 'https://www.threads.net/@higayonth',
        x: 'https://x.com/higayonx',
        facebook: 'https://www.facebook.com/higayonfb',
      },
    })
  );

  assert.ok(linked);
  assert.equal(linked.accounts.length, 6);
  assert.equal(linked.unifiedHub.masterName, 'Higayon Creator');
  assert.equal(linked.unifiedHub.slug, 'higayonyt');
  assert.equal(linked.accounts[0].profileUrl, 'https://www.youtube.com/@higayonyt');
  assert.equal(linked.accounts[4].profileUrl, 'https://x.com/higayonx');

  const persisted = readLocalWorkspace();
  assert.equal(persisted.accounts.length, 6);
  assert.equal(persisted.accounts[1].handle, '@higayonig');

  const published = executeLocalApiFallback<{
    post: { id: string; platformLinks: Array<{ platform: string; publishedUrl: string }> };
  }>(
    '/api/posts/publish',
    'POST',
    JSON.stringify({
      title: 'Test Fallback',
      caption: 'Semua 6 tautan bekerja bahkan tanpa backend.',
      hashtags: '#higayon',
      linkUrl: 'https://satukanpost.id',
      mediaType: 'none',
      mediaUrl: '',
      format: 'feed',
      scheduledFor: null,
      selectedPlatforms: ['youtube', 'instagram', 'tiktok', 'threads', 'x', 'facebook'],
    })
  );

  assert.ok(published);
  assert.equal(published.post.platformLinks.length, 6);
  assert.match(published.post.platformLinks[4].publishedUrl, /x\.com\/higayonx\/status\//);
});
