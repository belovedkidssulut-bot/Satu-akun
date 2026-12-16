import {
  formatHttpFailureMessage,
  parseJsonTextSafe,
  type DriveMediaLink,
} from '../shared/socialLogic';

export interface GoogleDriveProfile {
  displayName: string;
  emailAddress: string;
  photoLink?: string;
  quotaLimitBytes?: number;
  quotaUsedBytes?: number;
}

export interface GoogleDriveMediaItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailLink?: string;
  webViewLink: string;
  modifiedTime?: string;
}

export async function fetchGoogleDriveProfile(
  accessToken: string
): Promise<GoogleDriveProfile> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Sesi Google Drive berakhir. Silakan masuk ulang dengan Google.');
    }
    if (res.status === 403) {
      throw new Error(
        'Izin Google Drive belum diberikan. Silakan masuk ulang dan centang seluruh izin akses Google Drive.'
      );
    }
    throw new Error('Gagal membaca profil dan kapasitas Google Drive.');
  }
  const data = (await res.json()) as {
    user?: {
      displayName?: string;
      emailAddress?: string;
      photoLink?: string;
    };
    storageQuota?: {
      limit?: string;
      usage?: string;
    };
  };
  return {
    displayName: data.user?.displayName || 'Pengguna Google Drive',
    emailAddress: data.user?.emailAddress || '',
    photoLink: data.user?.photoLink,
    quotaLimitBytes: data.storageQuota?.limit ? Number(data.storageQuota.limit) : undefined,
    quotaUsedBytes: data.storageQuota?.usage ? Number(data.storageQuota.usage) : undefined,
  };
}

export async function listGoogleDriveMediaFiles(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDriveMediaItem[]> {
  const filters = [
    "(mimeType contains 'image/' or mimeType contains 'video/')",
    'trashed = false',
  ];
  const trimmedSearch = searchQuery.trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    filters.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: filters.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    fields: 'files(id,name,mimeType,size,thumbnailLink,webViewLink,modifiedTime)',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Sesi Google Drive berakhir. Silakan masuk ulang dengan Google.');
    }
    throw new Error('Gagal memuat daftar foto dan video dari Google Drive.');
  }

  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      thumbnailLink?: string;
      webViewLink?: string;
      modifiedTime?: string;
    }>;
  };

  return (data.files ?? [])
    .filter((f): f is Required<Pick<typeof f, 'id' | 'name' | 'mimeType'>> & typeof f =>
      Boolean(f.id && f.name && f.mimeType)
    )
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      sizeBytes: f.size ? Number(f.size) : 0,
      thumbnailLink: f.thumbnailLink,
      webViewLink:
        f.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`,
      modifiedTime: f.modifiedTime,
    }));
}

export async function importMediaFromGoogleDrive(
  accessToken: string,
  fileId: string
): Promise<{
  mediaUrl: string;
  mediaType: 'image' | 'video';
  byteSize: number;
  driveMedia: DriveMediaLink;
}> {
  const res = await fetch('/api/drive/import', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'SatukanPost',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ fileId }),
  });
  const text = await res.text();
  const data = parseJsonTextSafe(text) as {
    mediaUrl?: string;
    mediaType?: 'image' | 'video';
    byteSize?: number;
    driveMedia?: DriveMediaLink;
    error?: string;
  } | null;
  if (!res.ok || !data?.mediaUrl || !data?.mediaType || !data?.driveMedia) {
    throw new Error(
      formatHttpFailureMessage(
        res.status,
        data,
        'Gagal mengimpor media dari Google Drive.'
      )
    );
  }
  return {
    mediaUrl: data.mediaUrl,
    mediaType: data.mediaType,
    byteSize: data.byteSize ?? 0,
    driveMedia: data.driveMedia,
  };
}

export async function uploadLocalMediaToGoogleDrive(
  accessToken: string,
  mediaUrl: string,
  fileName: string
): Promise<DriveMediaLink> {
  const res = await fetch('/api/drive/upload-local', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'SatukanPost',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ mediaUrl, fileName }),
  });
  const text = await res.text();
  const data = parseJsonTextSafe(text) as {
    driveMedia?: DriveMediaLink;
    error?: string;
  } | null;
  if (!res.ok || !data?.driveMedia) {
    throw new Error(
      formatHttpFailureMessage(
        res.status,
        data,
        'Gagal menyimpan media ke Google Drive.'
      )
    );
  }
  return data.driveMedia;
}

export async function deleteGoogleDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok && res.status !== 404) {
    if (res.status === 401) {
      throw new Error('Sesi Google Drive berakhir. Silakan masuk ulang dengan Google.');
    }
    throw new Error('Gagal menghapus berkas dari Google Drive.');
  }
}
