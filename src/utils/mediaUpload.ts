import {
  formatHttpFailureMessage,
  parseJsonTextSafe,
  validateMediaUpload,
} from '../shared/socialLogic';

export interface UploadProgressState {
  loaded: number;
  total: number;
  percent: number;
}

export interface UploadedMediaResult {
  mediaUrl: string;
  mediaType: 'image' | 'video';
  byteSize: number;
  fileName: string;
}

export function inferMediaMimeType(file: File): string {
  if (file.type) return file.type;
  if (/\.mp4$/i.test(file.name)) return 'video/mp4';
  if (/\.webm$/i.test(file.name)) return 'video/webm';
  if (/\.mov$/i.test(file.name)) return 'video/quicktime';
  if (/\.png$/i.test(file.name)) return 'image/png';
  if (/\.jpe?g$/i.test(file.name)) return 'image/jpeg';
  if (/\.webp$/i.test(file.name)) return 'image/webp';
  if (/\.gif$/i.test(file.name)) return 'image/gif';
  return '';
}

export async function uploadMediaFileChunked(
  file: File,
  options: {
    onlyVideo?: boolean;
    onProgress?: (progress: UploadProgressState) => void;
    onSessionReady?: (abortHandle: { controller: AbortController; uploadId?: string }) => void;
  } = {}
): Promise<UploadedMediaResult> {
  const inferredMime = inferMediaMimeType(file);
  const check = validateMediaUpload(inferredMime, file.size);
  if (!check.valid) {
    throw new Error(check.error);
  }
  if (options.onlyVideo && check.mediaType !== 'video') {
    throw new Error('Slot ini khusus video (MP4, WEBM, atau MOV hingga 1 GB).');
  }

  const controller = new AbortController();
  const abortHandle: { controller: AbortController; uploadId?: string } = { controller };
  options.onSessionReady?.(abortHandle);
  options.onProgress?.({ loaded: 0, total: file.size, percent: 0 });

  const initRes = await fetch('/api/media/upload-init', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'SatukanPost',
    },
    body: JSON.stringify({
      mimeType: inferredMime,
      totalBytes: file.size,
    }),
    signal: controller.signal,
  });

  const initText = await initRes.text();
  const initData = parseJsonTextSafe(initText) as {
    uploadId?: string;
    chunkSize?: number;
    error?: string;
  } | null;

  if (
    ((initRes.status === 404 || initRes.status === 405) && initData === null) ||
    (initData === null && initText.trim().startsWith('<'))
  ) {
    const localMediaUrl = URL.createObjectURL(file);
    options.onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
    return {
      mediaUrl: localMediaUrl,
      mediaType: check.mediaType,
      byteSize: file.size,
      fileName: file.name,
    };
  }

  if (!initRes.ok || !initData?.uploadId) {
    throw new Error(
      formatHttpFailureMessage(initRes.status, initData, 'Gagal memulai unggahan media.')
    );
  }

  const uploadId = initData.uploadId;
  abortHandle.uploadId = uploadId;
  const chunkSize = Math.min(initData.chunkSize ?? 2 * 1024 * 1024, 2 * 1024 * 1024);
  let offset = 0;

  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const chunkBlob = file.slice(offset, end);

    let chunkOk = false;
    let lastChunkError: Error | null = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const chunkRes = await fetch(
          `/api/media/upload-chunk/${encodeURIComponent(uploadId)}`,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
              'X-Requested-With': 'SatukanPost',
              'X-Chunk-Offset': String(offset),
              'Content-Type': 'application/octet-stream',
            },
            body: chunkBlob,
            signal: controller.signal,
          }
        );
        const chunkData = parseJsonTextSafe(await chunkRes.text()) as {
          error?: string;
        } | null;
        if (!chunkRes.ok) {
          if (
            attempt < 3 &&
            (chunkRes.status === 502 || chunkRes.status === 503 || chunkRes.status === 504)
          ) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }
          throw new Error(
            formatHttpFailureMessage(
              chunkRes.status,
              chunkData,
              'Gagal mengunggah potongan media.'
            )
          );
        }
        chunkOk = true;
        break;
      } catch (chunkErr) {
        if (chunkErr instanceof DOMException && chunkErr.name === 'AbortError') {
          throw new Error('Unggahan media dibatalkan.');
        }
        const isNetErr =
          chunkErr instanceof TypeError ||
          (chunkErr instanceof Error &&
            /failed to fetch|networkerror|load failed/i.test(chunkErr.message));
        if (isNetErr && attempt < 3) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
          continue;
        }
        lastChunkError =
          chunkErr instanceof Error ? chunkErr : new Error('Gagal mengunggah potongan media.');
        break;
      }
    }

    if (!chunkOk) {
      throw lastChunkError ?? new Error('Gagal mengunggah potongan media.');
    }

    offset = end;
    options.onProgress?.({
      loaded: offset,
      total: file.size,
      percent: Math.min(99, Math.round((offset / file.size) * 100)),
    });
  }

  const completeRes = await fetch(
    `/api/media/upload-complete/${encodeURIComponent(uploadId)}`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Requested-With': 'SatukanPost',
      },
      body: JSON.stringify({}),
      signal: controller.signal,
    }
  );

  const payload = parseJsonTextSafe(await completeRes.text()) as {
    mediaUrl?: string;
    mediaType?: 'image' | 'video';
    byteSize?: number;
    error?: string;
  } | null;

  if (!completeRes.ok || !payload?.mediaUrl || !payload?.mediaType) {
    throw new Error(
      formatHttpFailureMessage(completeRes.status, payload, 'Unggah media gagal.')
    );
  }

  options.onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
  return {
    mediaUrl: payload.mediaUrl,
    mediaType: payload.mediaType,
    byteSize: payload.byteSize ?? file.size,
    fileName: file.name,
  };
}

export function abortChunkedUpload(abortHandle: {
  controller: AbortController;
  uploadId?: string;
} | null): void {
  if (!abortHandle) return;
  abortHandle.controller.abort();
  if (abortHandle.uploadId) {
    void fetch(`/api/media/upload-abort/${encodeURIComponent(abortHandle.uploadId)}`, {
      method: 'DELETE',
      headers: { 'X-Requested-With': 'SatukanPost' },
    }).catch(() => {});
  }
}
