import {
  Bookmark,
  Globe,
  Heart,
  MessageCircle,
  Play,
  Repeat2,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import {
  PLATFORM_SPECS,
  type ConnectedAccount,
  type PlatformId,
} from '../shared/socialLogic';
import { PlatformIcon } from './PlatformIcon';

interface PlatformPreviewFrameProps {
  platform: PlatformId;
  account: ConnectedAccount | null;
  title: string;
  formattedText: string;
  mediaUrl: string;
  mediaType: 'none' | 'image' | 'video';
}

export function PlatformPreviewFrame({
  platform,
  account,
  title,
  formattedText,
  mediaUrl,
  mediaType,
}: PlatformPreviewFrameProps) {
  const spec = PLATFORM_SPECS[platform];
  const displayName = account?.displayName ?? spec.defaultSandboxName;
  const handle = account?.handle ?? spec.defaultSandboxHandle;
  const emptyPrompt = `Isi judul, teks, atau unggah foto/video di editor untuk melihat tampilan langsung di ${spec.name}.`;
  const previewBody = formattedText || emptyPrompt;

  const renderMedia = (aspectClass: string, darkBg = false) => {
    if (!mediaUrl) return null;
    return (
      <div
        className={`overflow-hidden border ${
          darkBg ? 'border-slate-800 bg-black' : 'border-slate-200 bg-slate-100'
        } ${aspectClass}`}
      >
        {mediaType === 'video' ? (
          <video
            src={mediaUrl}
            muted
            controls
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <img
            src={mediaUrl}
            alt={`Pratinjau ${spec.name}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        )}
      </div>
    );
  };

  if (platform === 'youtube') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="aspect-video bg-slate-950 relative flex items-center justify-center">
          {mediaUrl ? (
            renderMedia('w-full h-full border-0', true)
          ) : (
            <div className="text-center px-6 space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#DC2626] text-white flex items-center justify-center mx-auto">
                <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-400">
                Pratinjau pemutar YouTube (16:9 / Shorts)
              </p>
            </div>
          )}
          <div className="absolute bottom-0 inset-x-0 h-1 bg-slate-800">
            <div className="w-1/3 h-full bg-[#DC2626]" />
          </div>
        </div>
        <div className="p-4 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-slate-900 line-clamp-2">
            {title.trim() || 'Judul Video / Postingan YouTube'}
          </h3>
          <div className="flex items-center gap-2.5">
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: spec.brandColor }}
            >
              <PlatformIcon platform="youtube" className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {displayName}
              </p>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                {handle} · {account ? 'Terhubung' : 'Belum terhubung'}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-600 whitespace-pre-wrap break-words leading-relaxed line-clamp-4 pt-1 border-t border-slate-100">
            {previewBody}
          </p>
        </div>
      </div>
    );
  }

  if (platform === 'instagram') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2.5">
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: spec.brandColor }}
          >
            <PlatformIcon platform="instagram" className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {handle.replace(/^@/, '')}
            </p>
            <p className="text-[10px] text-slate-500 truncate">
              {displayName}
            </p>
          </div>
        </div>
        {mediaUrl ? (
          renderMedia('aspect-[4/3] border-x-0 border-t-0')
        ) : (
          <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center px-6 text-center">
            <p className="text-xs text-slate-500">
              Unggah foto atau video untuk pratinjau Feed / Reels Instagram
            </p>
          </div>
        )}
        <div className="p-3.5 space-y-2">
          <div className="flex items-center justify-between text-slate-700" aria-hidden="true">
            <div className="flex items-center gap-3.5">
              <Heart className="w-4 h-4" />
              <MessageCircle className="w-4 h-4" />
              <Share2 className="w-4 h-4" />
            </div>
            <Bookmark className="w-4 h-4" />
          </div>
          <p className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
            <span className="font-semibold mr-1.5">{handle.replace(/^@/, '')}</span>
            {previewBody}
          </p>
        </div>
      </div>
    );
  }

  if (platform === 'tiktok') {
    return (
      <div className="rounded-lg border border-slate-800 bg-[#0B0F17] text-white overflow-hidden relative min-h-[270px] flex flex-col justify-between">
        {mediaUrl ? (
          <div className="relative h-56 bg-black">
            {renderMedia('w-full h-full border-0', true)}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />
          </div>
        ) : (
          <div className="h-44 flex items-center justify-center px-6 text-center bg-slate-950">
            <p className="text-xs text-slate-400">
              Pratinjau panggung vertikal TikTok (9:16)
            </p>
          </div>
        )}
        <div className="p-4 flex items-end justify-between gap-3 bg-[#0B0F17]">
          <div className="space-y-1 min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">
              {handle} · {displayName}
            </p>
            <p className="text-xs text-slate-300 whitespace-pre-wrap break-words line-clamp-3 leading-relaxed">
              {previewBody}
            </p>
          </div>
          <div className="flex flex-col items-center gap-2.5 text-slate-300 shrink-0" aria-hidden="true">
            <Heart className="w-4 h-4" />
            <MessageCircle className="w-4 h-4" />
            <Share2 className="w-4 h-4" />
          </div>
        </div>
      </div>
    );
  }

  if (platform === 'threads') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex gap-3">
          <div className="flex flex-col items-center shrink-0">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center text-white"
              style={{ backgroundColor: spec.brandColor }}
            >
              <PlatformIcon platform="threads" className="w-4 h-4" />
            </span>
            <div className="w-px flex-1 bg-slate-200 mt-2" />
          </div>
          <div className="flex-1 min-w-0 space-y-2.5 pb-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {handle.replace(/^@/, '')}
              </p>
              <span className="text-[11px] font-mono text-slate-400">baru saja</span>
            </div>
            <p className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
              {previewBody}
            </p>
            {renderMedia('rounded-md max-h-44')}
            <div className="flex items-center gap-4 pt-1 text-slate-500" aria-hidden="true">
              <Heart className="w-3.5 h-3.5" />
              <MessageCircle className="w-3.5 h-3.5" />
              <Repeat2 className="w-3.5 h-3.5" />
              <Share2 className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (platform === 'x') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: spec.brandColor }}
          >
            <PlatformIcon platform="x" className="w-4 h-4" />
          </span>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {displayName}
              </p>
              <p className="text-xs font-mono text-slate-500 truncate">
                {handle}
              </p>
            </div>
            <p className="text-xs text-slate-900 whitespace-pre-wrap break-words leading-relaxed">
              {previewBody}
            </p>
            {renderMedia('rounded-lg max-h-44')}
            <div className="flex items-center gap-5 pt-1 text-slate-500" aria-hidden="true">
              <MessageCircle className="w-3.5 h-3.5" />
              <Repeat2 className="w-3.5 h-3.5" />
              <Heart className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Facebook
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: spec.brandColor }}
          >
            <PlatformIcon platform="facebook" className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {displayName}
            </p>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <span>{handle}</span>
              <span aria-hidden="true">·</span>
              <Globe className="w-3 h-3" aria-hidden="true" />
              <span>Publik</span>
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
          {previewBody}
        </p>
      </div>
      {renderMedia('max-h-48 border-x-0')}
      <div className="px-3.5 py-2 border-t border-slate-100 flex items-center justify-around text-xs text-slate-600" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <ThumbsUp className="w-3.5 h-3.5" /> Suka
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MessageCircle className="w-3.5 h-3.5" /> Komentar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Share2 className="w-3.5 h-3.5" /> Bagikan
        </span>
      </div>
    </div>
  );
}
