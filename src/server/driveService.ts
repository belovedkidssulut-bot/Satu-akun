import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_MEDIA_BYTES,
  sanitizeExternalUrl,
  validateMediaUpload,
  type DriveMediaLink,
} from '../shared/socialLogic.ts';
import { getUploadsDir } from './store.ts';

const DRIVE_FILE_ID_RE = /^[a-zA-Z0-9_-]{5,128}$/;
const LOCAL_MEDIA_FILENAME_RE = /^[0-9a-f-]+\.(png|jpg|webp|gif|mp4|webm|mov)$/i;
const DRIVE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MB (multiple of 256 KB required by Drive resumable API)

export function isValidDriveFileId(value: string): boolean {
  return DRIVE_FILE_ID_RE.test(value.trim());
}

export class DriveServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getMimeTypeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
  };
  return map[ext] || 'application/octet-stream';
}

export async function importMediaFromDrive(
  accessToken: string,
  fileId: string
): Promise<{
  mediaUrl: string;
  mediaType: 'image' | 'video';
  byteSize: number;
  driveMedia: DriveMediaLink;
}> {
  const cleanId = fileId.trim();
  if (!isValidDriveFileId(cleanId)) {
    throw new DriveServiceError(400, 'ID berkas Google Drive tidak valid.');
  }

  const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?fields=id,name,mimeType,size,webViewLink&supportsAllDrives=true`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (metaRes.status === 401) {
    throw new DriveServiceError(
      401,
      'Sesi Google Drive berakhir. Silakan masuk kembali dengan Google.'
    );
  }
  if (!metaRes.ok) {
    throw new DriveServiceError(
      metaRes.status === 404 ? 404 : 400,
      'Berkas tidak ditemukan atau tidak dapat diakses di Google Drive.'
    );
  }

  const meta = (await metaRes.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    webViewLink?: string;
  };

  const declaredSize = meta.size ? Number(meta.size) : 1;
  const check = validateMediaUpload(meta.mimeType || '', declaredSize);
  if (!check.valid) {
    throw new DriveServiceError(400, check.error);
  }

  const downloadUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanId)}?alt=media&supportsAllDrives=true`;
  const downloadRes = await fetch(downloadUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (downloadRes.status === 401) {
    throw new DriveServiceError(
      401,
      'Sesi Google Drive berakhir. Silakan masuk kembali dengan Google.'
    );
  }
  if (!downloadRes.ok || !downloadRes.body) {
    throw new DriveServiceError(
      400,
      'Gagal mengunduh berkas media dari Google Drive.'
    );
  }

  const safeFilename = `${crypto.randomUUID()}${check.ext}`;
  const uploadsDir = getUploadsDir();
  const targetPath = path.resolve(uploadsDir, safeFilename);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    throw new DriveServiceError(400, 'Lokasi penyimpanan tidak valid.');
  }

  const writer = fs.createWriteStream(targetPath);
  let writtenBytes = 0;

  try {
    const reader = downloadRes.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      writtenBytes += value.byteLength;
      if (writtenBytes > MAX_MEDIA_BYTES) {
        await reader.cancel();
        throw new DriveServiceError(400, 'Ukuran berkas melebihi batas maksimal 1 GB.');
      }
      if (!writer.write(value)) {
        await new Promise<void>((resolve, reject) => {
          writer.once('drain', resolve);
          writer.once('error', reject);
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.end(() => resolve());
      writer.on('error', reject);
    });
  } catch (err) {
    writer.destroy();
    await fs.promises.unlink(targetPath).catch(() => {});
    if (err instanceof DriveServiceError) {
      throw err;
    }
    throw new DriveServiceError(
      500,
      'Terjadi gangguan saat menyalin berkas dari Google Drive.'
    );
  }

  if (writtenBytes <= 0) {
    await fs.promises.unlink(targetPath).catch(() => {});
    throw new DriveServiceError(400, 'Berkas media Google Drive kosong.');
  }

  const safeWebView =
    sanitizeExternalUrl(meta.webViewLink || '') ||
    `https://drive.google.com/file/d/${encodeURIComponent(cleanId)}/view`;

  return {
    mediaUrl: `/api/media/${safeFilename}`,
    mediaType: check.mediaType,
    byteSize: writtenBytes,
    driveMedia: {
      fileId: cleanId,
      fileName: meta.name || safeFilename,
      webViewLink: safeWebView,
      sizeBytes: writtenBytes,
    },
  };
}

async function ensureSatukanPostDriveFolder(accessToken: string): Promise<string | null> {
  const queryParams = new URLSearchParams({
    q: "name = 'SatukanPost Media' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    pageSize: '1',
    fields: 'files(id,name)',
  });
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?${queryParams.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (searchRes.status === 401) {
    throw new DriveServiceError(
      401,
      'Sesi Google Drive berakhir. Silakan masuk kembali dengan Google.'
    );
  }
  if (searchRes.ok) {
    const searchJson = (await searchRes.json()) as {
      files?: Array<{ id?: string }>;
    };
    if (searchJson.files?.[0]?.id) {
      return searchJson.files[0].id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: 'SatukanPost Media',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    return null;
  }
  const created = (await createRes.json()) as { id?: string };
  return created.id ?? null;
}

export async function uploadLocalMediaToDrive(
  accessToken: string,
  mediaUrl: string,
  desiredName?: string
): Promise<DriveMediaLink> {
  const cleanUrl = mediaUrl.trim();
  if (!cleanUrl.startsWith('/api/media/')) {
    throw new DriveServiceError(
      400,
      'Hanya media hasil unggahan lokal yang dapat diarsipkan ke Google Drive.'
    );
  }

  const filename = cleanUrl.slice('/api/media/'.length);
  if (!LOCAL_MEDIA_FILENAME_RE.test(filename)) {
    throw new DriveServiceError(400, 'Nama berkas media tidak valid.');
  }

  const uploadsDir = getUploadsDir();
  const resolved = path.resolve(uploadsDir, filename);
  if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
    throw new DriveServiceError(404, 'Berkas media lokal tidak ditemukan.');
  }

  const stat = await fs.promises.stat(resolved);
  const mimeType = getMimeTypeFromFilename(filename);
  const check = validateMediaUpload(mimeType, stat.size);
  if (!check.valid) {
    throw new DriveServiceError(400, check.error);
  }

  const folderId = await ensureSatukanPostDriveFolder(accessToken);
  const safeDisplayName =
    (desiredName || '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim()
      .slice(0, 120) || `satukanpost-${filename}`;

  const metadata: Record<string, unknown> = {
    name: safeDisplayName,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(stat.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (initRes.status === 401) {
    throw new DriveServiceError(
      401,
      'Sesi Google Drive berakhir. Silakan masuk kembali dengan Google.'
    );
  }
  const uploadLocation = initRes.headers.get('location');
  if (!initRes.ok || !uploadLocation) {
    throw new DriveServiceError(
      400,
      'Gagal memulai sesi unggahan Resumable Google Drive.'
    );
  }

  let parsedLoc: URL;
  try {
    parsedLoc = new URL(uploadLocation);
  } catch {
    throw new DriveServiceError(500, 'URL unggahan Google Drive tidak valid.');
  }
  if (
    parsedLoc.protocol !== 'https:' ||
    parsedLoc.hostname !== 'www.googleapis.com'
  ) {
    throw new DriveServiceError(500, 'Host unggahan Google Drive tidak diizinkan.');
  }

  const fileHandle = await fs.promises.open(resolved, 'r');
  try {
    let offset = 0;
    let finalData: {
      id?: string;
      name?: string;
      webViewLink?: string;
      size?: string;
    } | null = null;

    while (offset < stat.size) {
      const length = Math.min(DRIVE_UPLOAD_CHUNK_BYTES, stat.size - offset);
      const chunkBuf = Buffer.allocUnsafe(length);
      const { bytesRead } = await fileHandle.read(chunkBuf, 0, length, offset);
      if (bytesRead <= 0) break;

      const slice = bytesRead === length ? chunkBuf : chunkBuf.subarray(0, bytesRead);
      const end = offset + bytesRead - 1;
      const putRes = await fetch(uploadLocation, {
        method: 'PUT',
        headers: {
          'Content-Length': String(bytesRead),
          'Content-Range': `bytes ${offset}-${end}/${stat.size}`,
          'Content-Type': mimeType,
        },
        body: new Uint8Array(slice),
      });

      offset += bytesRead;

      if (putRes.status === 308) {
        continue;
      }
      if (!putRes.ok) {
        throw new DriveServiceError(
          putRes.status === 401 ? 401 : 500,
          'Gagal mengunggah potongan berkas ke Google Drive.'
        );
      }
      finalData = (await putRes.json()) as {
        id?: string;
        name?: string;
        webViewLink?: string;
        size?: string;
      };
    }

    if (!finalData?.id) {
      throw new DriveServiceError(
        500,
        'Google Drive tidak mengembalikan ID berkas setelah unggahan.'
      );
    }

    return {
      fileId: finalData.id,
      fileName: finalData.name || safeDisplayName,
      webViewLink:
        sanitizeExternalUrl(finalData.webViewLink || '') ||
        `https://drive.google.com/file/d/${encodeURIComponent(finalData.id)}/view`,
      sizeBytes: stat.size,
    };
  } finally {
    await fileHandle.close();
  }
}
