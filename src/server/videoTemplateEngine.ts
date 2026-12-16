import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_TEMPLATE_HANDLE,
  VIDEO_TEMPLATE_THEMES,
  getTemplateResolution,
  isTemplateOverlayPosition,
  normalizeTemplateHandle,
  type TemplateOverlayPosition,
  type VideoTemplateAspectRatio,
  type VideoTemplateTheme,
  type VideoWatermarkPosition,
} from '../shared/socialLogic.ts';
import { getUploadsDir } from './store.ts';

const execFileAsync = promisify(execFile);

const NOTO_BOLD_FONT = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';
const NOTO_REG_FONT = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf';
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov)$/i;

function resolveFontOption(): string {
  if (fs.existsSync(NOTO_BOLD_FONT)) {
    return `fontfile=${NOTO_BOLD_FONT}:`;
  }
  if (fs.existsSync(NOTO_REG_FONT)) {
    return `fontfile=${NOTO_REG_FONT}:`;
  }
  return '';
}

function escapeDrawtext(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .trim()
    .slice(0, 90);
}

export interface ProbedVideoMeta {
  durationSec: number;
  hasAudio: boolean;
  width: number;
  height: number;
}

export function resolveLocalAssetFilePath(
  mediaUrl: string,
  options?: { allowImages?: boolean }
): { filePath: string; mediaKind: 'image' | 'video' } | null {
  const trimmed = mediaUrl.trim();
  const allowImages = options?.allowImages ?? true;

  if (trimmed.startsWith('/api/media/')) {
    const filename = trimmed.slice('/api/media/'.length);
    const isVideo = /^[0-9a-f-]+\.(mp4|webm|mov)$/i.test(filename);
    const isImage = allowImages && /^[0-9a-f-]+\.(png|jpe?g|webp|gif)$/i.test(filename);
    if (!isVideo && !isImage) {
      return null;
    }
    const uploadsDir = getUploadsDir();
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    return { filePath: resolved, mediaKind: isImage ? 'image' : 'video' };
  }

  if (allowImages && trimmed.startsWith('/src/assets/images/')) {
    const filename = trimmed.slice('/src/assets/images/'.length);
    if (!/^[a-z0-9_.-]+\.(png|jpe?g|webp|gif)$/i.test(filename)) {
      return null;
    }
    const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const resolved = path.resolve(assetsDir, filename);
    if (!resolved.startsWith(assetsDir + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    return { filePath: resolved, mediaKind: 'image' };
  }

  return null;
}

export function resolveLocalMediaFilePath(mediaUrl: string): string | null {
  const resolved = resolveLocalAssetFilePath(mediaUrl, { allowImages: false });
  return resolved?.mediaKind === 'video' ? resolved.filePath : null;
}

export async function probeVideoInfo(filePath: string): Promise<ProbedVideoMeta> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=codec_type,width,height',
      '-of',
      'json',
      filePath,
    ],
    { timeout: 15000 }
  );

  const parsed = JSON.parse(stdout || '{}') as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
    }>;
  };

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  const durationRaw = Number(parsed.format?.duration ?? 0);

  return {
    durationSec: Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 3,
    hasAudio,
    width: videoStream?.width ?? 1280,
    height: videoStream?.height ?? 720,
  };
}

export async function renderBrandedBumperVideo(args: {
  kind: 'intro' | 'outro';
  handle: string;
  titleText: string;
  subtitleText: string;
  theme: VideoTemplateTheme;
  aspectRatio: VideoTemplateAspectRatio;
}): Promise<{
  mediaUrl: string;
  fileName: string;
  byteSize: number;
  durationSec: number;
  mediaType: 'video';
}> {
  const { kind, theme, aspectRatio } = args;
  const handle = normalizeTemplateHandle(args.handle || DEFAULT_TEMPLATE_HANDLE);
  const { width, height } = getTemplateResolution(aspectRatio);
  const themeSpec = VIDEO_TEMPLATE_THEMES[theme];
  const durationSec = kind === 'intro' ? 3 : 3.5;

  const mainTitle = escapeDrawtext(
    args.titleText.trim() ||
      (kind === 'intro' ? 'HIGAYON STUDIO' : 'Terima Kasih Telah Menonton')
  );
  const subTitle = escapeDrawtext(
    args.subtitleText.trim() ||
      (kind === 'intro'
        ? `Siaran Resmi ${handle}`
        : `Ikuti karya terbaru di ${handle}`)
  );
  const handleLabel = escapeDrawtext(handle);
  const fontOpt = resolveFontOption();

  const titleFontSize = aspectRatio === '9:16' ? 42 : 52;
  const subFontSize = aspectRatio === '9:16' ? 24 : 28;
  const handleFontSize = aspectRatio === '9:16' ? 28 : 30;
  const barWidth = Math.round(width * 0.28);
  const barX = Math.round((width - barWidth) / 2);
  const centerY = Math.round(height / 2);
  const fadeOutStart = (durationSec - 0.35).toFixed(2);

  const filterChain = [
    `drawbox=x=${barX}:y=${centerY - 78}:w=${barWidth}:h=6:color=${themeSpec.ffmpegAccentHex}:t=fill`,
    `drawtext=${fontOpt}text='${handleLabel}':fontcolor=${themeSpec.ffmpegAccentHex}:fontsize=${handleFontSize}:x=(w-text_w)/2:y=${centerY - 125}`,
    `drawtext=${fontOpt}text='${mainTitle}':fontcolor=${themeSpec.ffmpegTextHex}:fontsize=${titleFontSize}:x=(w-text_w)/2:y=${centerY - 38}`,
    `drawtext=${fontOpt}text='${subTitle}':fontcolor=${themeSpec.ffmpegTextHex}@0.82:fontsize=${subFontSize}:x=(w-text_w)/2:y=${centerY + 34}`,
    `fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.35`,
  ].join(',');

  const safeFilename = `${crypto.randomUUID()}.mp4`;
  const uploadsDir = getUploadsDir();
  const outputPath = path.resolve(uploadsDir, safeFilename);

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=${themeSpec.ffmpegBgHex}:s=${width}x${height}:r=30:d=${durationSec}`,
      '-f',
      'lavfi',
      '-i',
      `anullsrc=channel_layout=stereo:sample_rate=44100:d=${durationSec}`,
      '-vf',
      filterChain,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      '-movflags',
      '+faststart',
      '-nostats',
      '-loglevel',
      'error',
      outputPath,
    ],
    { timeout: 30000, maxBuffer: 10 * 1024 * 1024 }
  );

  const stat = await fs.promises.stat(outputPath);
  const cleanHandleSlug = handle.replace(/^@+/, '').replace(/[^a-zA-Z0-9_-]/g, '') || 'higayon';
  return {
    mediaUrl: `/api/media/${safeFilename}`,
    fileName: `${cleanHandleSlug}-${kind}-${aspectRatio.replace(':', 'x')}.mp4`,
    byteSize: stat.size,
    durationSec,
    mediaType: 'video',
  };
}

export async function composeTemplateVideo(args: {
  introMediaUrl?: string;
  mainMediaUrl?: string;
  outroMediaUrl?: string;
  overlayImageUrl?: string;
  overlayPosition?: TemplateOverlayPosition;
  aspectRatio: VideoTemplateAspectRatio;
  watermarkHandle: string;
  watermarkPosition: VideoWatermarkPosition;
}): Promise<{
  mediaUrl: string;
  mediaType: 'video';
  byteSize: number;
  durationSec: number;
  segmentsUsed: Array<'intro' | 'main' | 'outro'>;
  appliedOverlayImage: boolean;
}> {
  const orderedInputs: Array<{
    stage: 'intro' | 'main' | 'outro';
    filePath: string;
    mediaKind: 'image' | 'video';
  }> = [];

  const stageCandidates: Array<{
    stage: 'intro' | 'main' | 'outro';
    url?: string;
    allowImages: boolean;
  }> = [
    { stage: 'intro', url: args.introMediaUrl, allowImages: true },
    { stage: 'main', url: args.mainMediaUrl, allowImages: true },
    { stage: 'outro', url: args.outroMediaUrl, allowImages: true },
  ];

  for (const item of stageCandidates) {
    const cleanUrl = (item.url ?? '').trim();
    if (!cleanUrl) continue;
    const resolved = resolveLocalAssetFilePath(cleanUrl, {
      allowImages: item.allowImages,
    });
    if (!resolved) {
      throw new Error(
        `Media ${item.stage === 'intro' ? 'pembuka' : item.stage === 'outro' ? 'penutup' : 'utama'} harus berasal dari berkas gambar (PNG/JPG/WEBP/GIF) atau video (MP4/WEBM/MOV) yang diunggah ke SatukanPost.`
      );
    }
    orderedInputs.push({
      stage: item.stage,
      filePath: resolved.filePath,
      mediaKind: resolved.mediaKind,
    });
  }

  if (orderedInputs.length === 0) {
    throw new Error('Unggah minimal video utama, gambar/video pembuka, atau penutup sebelum menggabungkan.');
  }

  let resolvedOverlay: { filePath: string; mediaKind: 'image' | 'video' } | null = null;
  const cleanOverlayUrl = (args.overlayImageUrl ?? '').trim();
  if (cleanOverlayUrl) {
    const candidate = resolveLocalAssetFilePath(cleanOverlayUrl, { allowImages: true });
    if (!candidate || candidate.mediaKind !== 'image' || !IMAGE_EXT_RE.test(candidate.filePath)) {
      throw new Error(
        'Gambar tempel/logo template harus berupa berkas foto (PNG, JPG, WEBP, GIF) yang diunggah atau berasal dari studio.'
      );
    }
    resolvedOverlay = candidate;
  }

  const probedList = await Promise.all(
    orderedInputs.map(async (item) => {
      if (item.mediaKind === 'image' && !VIDEO_EXT_RE.test(item.filePath)) {
        return { durationSec: 3, hasAudio: false, width: 720, height: 720 };
      }
      return probeVideoInfo(item.filePath);
    })
  );

  const { width, height } = getTemplateResolution(args.aspectRatio);
  const ffmpegArgs: string[] = ['-y'];
  const filterParts: string[] = [];
  const concatPairs: string[] = [];

  let nextInputIdx = 0;
  for (let i = 0; i < orderedInputs.length; i += 1) {
    const item = orderedInputs[i];
    const meta = probedList[i];
    const videoInputIdx = nextInputIdx;

    if (item.mediaKind === 'image') {
      const imageDur = Math.max(2, Math.min(8, Number(meta.durationSec.toFixed(2)) || 3));
      const fadeOutStart = Math.max(0.4, imageDur - 0.35).toFixed(2);
      ffmpegArgs.push('-loop', '1', '-t', String(imageDur), '-i', item.filePath);
      nextInputIdx += 1;

      filterParts.push(
        `[${videoInputIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p,setsar=1,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOutStart}:d=0.35[v${i}]`
      );
    } else {
      ffmpegArgs.push('-i', item.filePath);
      nextInputIdx += 1;

      filterParts.push(
        `[${videoInputIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p,setsar=1[v${i}]`
      );
    }

    if (meta.hasAudio && item.mediaKind === 'video') {
      filterParts.push(
        `[${videoInputIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
      );
    } else {
      const silentIdx = nextInputIdx;
      const dur = Math.max(0.5, Number(meta.durationSec.toFixed(2)));
      ffmpegArgs.push(
        '-f',
        'lavfi',
        '-t',
        String(dur),
        '-i',
        'anullsrc=channel_layout=stereo:sample_rate=44100'
      );
      nextInputIdx += 1;
      filterParts.push(
        `[${silentIdx}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`
      );
    }

    concatPairs.push(`[v${i}][a${i}]`);
  }

  filterParts.push(
    `${concatPairs.join('')}concat=n=${orderedInputs.length}:v=1:a=1[vcat][acat]`
  );

  let currentVideoLabel = '[vcat]';

  if (resolvedOverlay) {
    const overlayInputIdx = nextInputIdx;
    ffmpegArgs.push('-i', resolvedOverlay.filePath);
    nextInputIdx += 1;

    const pos: TemplateOverlayPosition =
      args.overlayPosition && isTemplateOverlayPosition(args.overlayPosition)
        ? args.overlayPosition
        : 'top-left';
    const overlayW =
      pos === 'center' ? Math.round(width * 0.34) : Math.round(width * 0.22);
    const overlayCoords =
      pos === 'top-right'
        ? 'W-w-28:28'
        : pos === 'bottom-left'
          ? '28:H-h-28'
          : pos === 'bottom-right'
            ? 'W-w-28:H-h-28'
            : pos === 'center'
              ? '(W-w)/2:(H-h)/2'
              : '28:28';

    filterParts.push(
      `[${overlayInputIdx}:v]scale=${overlayW}:-1,format=rgba[ovimg]`,
      `${currentVideoLabel}[ovimg]overlay=${overlayCoords}:eof_action=repeat[vimg]`
    );
    currentVideoLabel = '[vimg]';
  }

  const handle = normalizeTemplateHandle(args.watermarkHandle || DEFAULT_TEMPLATE_HANDLE);

  if (args.watermarkPosition !== 'none' && handle) {
    const fontOpt = resolveFontOption();
    const safeHandle = escapeDrawtext(handle);
    const coords =
      args.watermarkPosition === 'top-right'
        ? 'x=w-tw-28:y=28'
        : args.watermarkPosition === 'bottom-left'
          ? 'x=28:y=h-th-28'
          : 'x=w-tw-28:y=h-th-28';
    filterParts.push(
      `${currentVideoLabel}drawtext=${fontOpt}text='${safeHandle}':fontcolor=white@0.95:fontsize=26:box=1:boxcolor=black@0.55:boxborderw=10:${coords}[vfinal]`
    );
    currentVideoLabel = '[vfinal]';
  }

  const safeFilename = `${crypto.randomUUID()}.mp4`;
  const uploadsDir = getUploadsDir();
  const outputPath = path.resolve(uploadsDir, safeFilename);

  ffmpegArgs.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    currentVideoLabel,
    '-map',
    '[acat]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-nostats',
    '-loglevel',
    'error',
    outputPath
  );

  await execFileAsync('ffmpeg', ffmpegArgs, {
    timeout: 180000,
    maxBuffer: 10 * 1024 * 1024,
  });

  const [stat, outMeta] = await Promise.all([
    fs.promises.stat(outputPath),
    probeVideoInfo(outputPath),
  ]);

  return {
    mediaUrl: `/api/media/${safeFilename}`,
    mediaType: 'video',
    byteSize: stat.size,
    durationSec: outMeta.durationSec,
    segmentsUsed: orderedInputs.map((o) => o.stage),
    appliedOverlayImage: Boolean(resolvedOverlay),
  };
}
