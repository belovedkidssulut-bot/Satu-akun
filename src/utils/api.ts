import { formatHttpFailureMessage, parseJsonTextSafe } from '../shared/socialLogic';
import {
  executeLocalApiFallback,
  shouldUseStaticHostFallback,
} from './localWorkspace';

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');

  let body = options.body;
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'SatukanPost');
    if (!(body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
      if (body === undefined) {
        body = '{}';
      }
    }
  }

  const isIdempotentRequest =
    method === 'GET' ||
    method === 'HEAD' ||
    method === 'PUT' ||
    method === 'DELETE' ||
    method === 'PATCH' ||
    url.startsWith('/api/accounts/connect') ||
    url.startsWith('/api/accounts/link-bundle');

  const maxAttempts = isIdempotentRequest ? 3 : 1;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        ...options,
        method,
        headers,
        body,
        cache: 'no-store',
        credentials: 'same-origin',
      });

      const text = await res.text();
      const data = parseJsonTextSafe(text);

      if (shouldUseStaticHostFallback(res.status, data, url, text)) {
        const localResult = executeLocalApiFallback<T>(url, method, body);
        if (localResult !== null) {
          return localResult;
        }
      }

      if (!res.ok) {
        if (attempt < maxAttempts && TRANSIENT_STATUSES.has(res.status)) {
          await delay(350 * attempt);
          continue;
        }
        throw new Error(formatHttpFailureMessage(res.status, data));
      }

      if (text.trim() && data === null) {
        throw new Error(
          'Respons server bukan format JSON yang valid. Silakan muat ulang halaman.'
        );
      }

      return data as T;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      const isNetworkError =
        err instanceof TypeError ||
        (err instanceof Error && /failed to fetch|networkerror|load failed/i.test(err.message));

      if (isNetworkError && attempt < maxAttempts) {
        await delay(350 * attempt);
        continue;
      }

      if (isNetworkError) {
        if (url === '/api/workspace') {
          const localResult = executeLocalApiFallback<T>(url, method, body);
          if (localResult !== null) {
            return localResult;
          }
        }
        lastError = new Error(
          'Koneksi ke server terputus sementara. Periksa internet Anda lalu coba kembali.'
        );
        break;
      }

      lastError =
        err instanceof Error
          ? err
          : new Error('Terjadi gangguan saat menghubungi server. Silakan coba lagi.');
      break;
    }
  }

  throw lastError ?? new Error('Terjadi gangguan saat menghubungi server.');
}

