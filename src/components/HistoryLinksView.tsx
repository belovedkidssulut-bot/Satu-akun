import {
  Check,
  ExternalLink,
  HardDrive,
  Link2,
  RefreshCw,
  Search,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PLATFORM_ORDER,
  PLATFORM_SPECS,
  filterLinkedPosts,
  formatByteSize,
  getMediaDeliveryLabel,
  type ConnectedAccount,
  type CrossPostRecord,
  type PlatformId,
  type PostStatus,
} from '../shared/socialLogic';
import { PlatformIcon } from './PlatformIcon';

interface HistoryLinksViewProps {
  posts: CrossPostRecord[];
  accounts: ConnectedAccount[];
  onGoToStudio: () => void;
  onSyncMissing: (postId: string) => Promise<void>;
  onPublishNow: (postId: string) => Promise<void>;
  onRetryPlatform: (postId: string, platform: PlatformId) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryLinksView({
  posts,
  accounts,
  onGoToStudio,
  onSyncMissing,
  onPublishNow,
  onRetryPlatform,
  onDeletePost,
}: HistoryLinksViewProps) {
  const [platformFilter, setPlatformFilter] = useState<PlatformId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<PostStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [sharedPostId, setSharedPostId] = useState<string | null>(null);

  const filteredPosts = useMemo(
    () =>
      filterLinkedPosts(posts, {
        platform: platformFilter,
        status: statusFilter,
        query: searchQuery,
      }),
    [posts, platformFilter, statusFilter, searchQuery]
  );

  const connectedPlatformsSet = useMemo(
    () => new Set(accounts.map((a) => a.platform)),
    [accounts]
  );

  const totalLinksCount = useMemo(
    () => posts.reduce((sum, p) => sum + p.platformLinks.length, 0),
    [posts]
  );

  const mediaPostsCount = useMemo(
    () => posts.filter((p) => p.mediaType !== 'none' && Boolean(p.mediaUrl)).length,
    [posts]
  );

  const handleSync = async (postId: string) => {
    setBusyPostId(postId);
    try {
      await onSyncMissing(postId);
    } finally {
      setBusyPostId(null);
    }
  };

  const handleRetry = async (postId: string, platform: PlatformId) => {
    setBusyPostId(`${postId}:${platform}`);
    try {
      await onRetryPlatform(postId, platform);
    } finally {
      setBusyPostId(null);
    }
  };

  const handlePublishNowClick = async (postId: string) => {
    setBusyPostId(postId);
    try {
      await onPublishNow(postId);
    } finally {
      setBusyPostId(null);
    }
  };

  const handleSharePost = async (post: CrossPostRecord) => {
    const summaryLinks = post.platformLinks
      .map((l) => `${PLATFORM_SPECS[l.platform].name}: ${l.publishedUrl}`)
      .join('\n');
    const shareText = [post.title, post.caption, summaryLinks].filter(Boolean).join('\n\n');
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: post.title || 'Postingan SatukanPost',
          text: shareText,
          url: post.platformLinks[0]?.publishedUrl,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setSharedPostId(post.id);
        setTimeout(() => setSharedPostId(null), 2000);
      }
    } catch {
      // ignore user-cancelled share dialog
    }
  };

  const handleDelete = async (postId: string) => {
    setBusyPostId(postId);
    try {
      await onDeletePost(postId);
    } finally {
      setBusyPostId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Total Postingan Lintas Kanal</p>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {posts.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Tautan Konten ke Akun</p>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {totalLinksCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Postingan dengan Foto / Video</p>
          <p className="font-display text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {mediaPostsCount}
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Cari riwayat postingan atau handle akun"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul, caption, tagar, atau @handle..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C83E1B]"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="status-filter" className="text-xs text-slate-600">
              Status:
            </label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PostStatus | 'all')}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:border-[#C83E1B]"
            >
              <option value="all">Semua Status</option>
              <option value="published">Terbit</option>
              <option value="scheduled">Terjadwal</option>
              <option value="partial">Sebagian</option>
              <option value="failed">Gagal</option>
            </select>
          </div>
        </div>

        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
          role="tablist"
          aria-label="Filter platform"
        >
          <button
            type="button"
            role="tab"
            aria-selected={platformFilter === 'all'}
            onClick={() => setPlatformFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              platformFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua Platform
          </button>
          {PLATFORM_ORDER.map((platform) => {
            const spec = PLATFORM_SPECS[platform];
            const active = platformFilter === platform;
            return (
              <button
                key={platform}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPlatformFilter(platform)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                <span>{spec.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {posts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Belum ada riwayat publikasi lintas platform
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Setiap postingan yang Anda terbitkan dari Studio Posting akan tampil di sini lengkap dengan tautan langsung ke masing-masing akun YouTube, Instagram, TikTok, Threads, X, dan Facebook.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToStudio}
              className="px-4 py-2 rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] transition-colors"
            >
              Buat Postingan Pertama
            </button>
          </div>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">
            Tidak ada postingan yang cocok dengan filter saat ini
          </p>
          <button
            type="button"
            onClick={() => {
              setPlatformFilter('all');
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="text-xs font-medium text-[#C83E1B] hover:underline"
          >
            Reset semua filter
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const linkedSet = new Set(post.platformLinks.map((l) => l.platform));
            const hasMissingConnected = Array.from(connectedPlatformsSet).some(
              (p) => !linkedSet.has(p)
            );
            const statusText =
              post.status === 'published'
                ? 'Terbit Lengkap'
                : post.status === 'scheduled'
                  ? 'Terjadwal'
                  : post.status === 'partial'
                    ? 'Terbit Sebagian'
                    : 'Gagal';
            const statusColor =
              post.status === 'published'
                ? 'text-emerald-700'
                : post.status === 'scheduled'
                  ? 'text-amber-700'
                  : post.status === 'partial'
                    ? 'text-amber-700'
                    : 'text-red-600';

            return (
              <article
                key={post.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`font-semibold ${statusColor}`}>
                        {statusText}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {post.scheduledFor
                          ? `Jadwal ${formatDateTime(post.scheduledFor)}`
                          : formatDateTime(post.createdAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {post.platformLinks.length} akun tertaut
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {post.title || 'Postingan Multi-Platform'}
                    </h3>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">
                      {post.caption}
                    </p>
                    {post.hashtags && (
                      <p className="text-xs font-mono text-[#C83E1B]">
                        {post.hashtags}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {post.status === 'scheduled' && (
                      <button
                        type="button"
                        disabled={busyPostId === post.id}
                        onClick={() => handlePublishNowClick(post.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#C83E1B] text-white text-xs font-semibold hover:bg-[#B03516] flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Terbitkan Sekarang</span>
                      </button>
                    )}
                    {hasMissingConnected && (
                      <button
                        type="button"
                        disabled={busyPostId === post.id}
                        onClick={() => handleSync(post.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tautkan Akun Tersisa</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSharePost(post)}
                      aria-label={`Bagikan tautan ${post.title || post.id}`}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {sharedPostId === post.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Bagikan</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyPostId === post.id}
                      onClick={() => handleDelete(post.id)}
                      aria-label={`Hapus riwayat ${post.title || post.id}`}
                      className="min-w-[40px] min-h-[40px] p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {post.mediaUrl && (
                  <div className="space-y-2 max-w-md">
                    <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-100">
                      {post.mediaType === 'video' ? (
                        <video
                          src={post.mediaUrl}
                          controls
                          className="w-full max-h-48 object-contain bg-slate-950"
                        />
                      ) : (
                        <img
                          src={post.mediaUrl}
                          alt={post.title || 'Media postingan'}
                          referrerPolicy="no-referrer"
                          className="w-full max-h-48 object-cover"
                        />
                      )}
                    </div>
                    {post.driveMedia && (
                      <a
                        href={post.driveMedia.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 hover:border-slate-300 transition-colors"
                      >
                        <HardDrive className="w-3.5 h-3.5 text-[#C83E1B] shrink-0" aria-hidden="true" />
                        <span className="truncate max-w-[220px] font-medium">
                          Google Drive: {post.driveMedia.fileName}
                        </span>
                        {post.driveMedia.sizeBytes ? (
                          <span className="font-mono text-slate-500">
                            ({formatByteSize(post.driveMedia.sizeBytes)})
                          </span>
                        ) : null}
                        <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                      </a>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-500 mb-2.5">
                    Konten Terhubung ke Akun Media Sosial:
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {post.platformLinks.map((link) => {
                      const spec = PLATFORM_SPECS[link.platform];
                      const isRetrying =
                        busyPostId === `${post.id}:${link.platform}`;
                      const deliveryLabel = getMediaDeliveryLabel(
                        link.mediaType ?? post.mediaType,
                        link.status,
                        link.mediaDelivered
                      );

                      return (
                        <div
                          key={link.platform}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-7 h-7 rounded-md flex items-center justify-center text-white shrink-0"
                              style={{ backgroundColor: spec.brandColor }}
                            >
                              <PlatformIcon
                                platform={link.platform}
                                className="w-3.5 h-3.5"
                              />
                            </span>
                            <div className="min-w-0">
                              <a
                                href={link.accountProfileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs font-semibold text-slate-900 hover:underline block truncate"
                              >
                                {spec.name} · {link.accountHandle}
                              </a>
                              {link.status === 'failed' ? (
                                <p className="text-[11px] text-red-600 truncate">
                                  {link.errorMessage || 'Gagal diterbitkan'}
                                </p>
                              ) : (
                                <a
                                  href={link.publishedUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#C83E1B] hover:underline truncate max-w-full"
                                >
                                  <span>
                                    {deliveryLabel} · {link.externalPostId}
                                  </span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              )}
                            </div>
                          </div>

                          {link.status === 'failed' ? (
                            <button
                              type="button"
                              disabled={isRetrying}
                              onClick={() => handleRetry(post.id, link.platform)}
                              className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Ulangi</span>
                            </button>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap shrink-0">
                              {link.status === 'scheduled' ? 'Terjadwal' : 'Tertaut'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
