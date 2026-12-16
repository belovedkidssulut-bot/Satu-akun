import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  PLATFORM_SPECS,
  computeWorkspaceMetrics,
  isAccountLoggedIn,
  isPlatformId,
  type ConnectedAccount,
  type CrossPostRecord,
  type PlatformId,
  type UnifiedSocialHub,
  type VideoTemplateConfig,
} from './shared/socialLogic';
import type { WorkspaceStateResponse } from './types/social';
import { apiRequest } from './utils/api';
import {
  normalizeWorkspaceState,
  readLocalWorkspace,
  writeLocalWorkspace,
} from './utils/localWorkspace';
import { AccountConnectModal } from './components/AccountConnectModal';
import { AccountsHub } from './components/AccountsHub';
import { BatchLoginModal } from './components/BatchLoginModal';
import { HistoryLinksView } from './components/HistoryLinksView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OAuthGuideView } from './components/OAuthGuideView';
import { OfflineBanner } from './components/OfflineBanner';
import { Sidebar, type NavSection } from './components/Sidebar';
import {
  StudioComposer,
  type PreloadedTemplateVideo,
} from './components/StudioComposer';
import { UnifiedHubModal } from './components/UnifiedHubModal';
import { VideoTemplateStudio } from './components/VideoTemplateStudio';
import { useGoogleDrive } from './hooks/useGoogleDrive';
import { useOnlineStatus } from './hooks/useOnlineStatus';

const SECTION_META: Record<
  NavSection,
  {
    title: string;
    mobileTitle: string;
    primaryActionLabel: string;
    targetSection: NavSection;
  }
> = {
  studio: {
    title: 'Studio Posting Multi-Platform',
    mobileTitle: 'SatukanPost',
    primaryActionLabel: 'Kelola 6 Akun',
    targetSection: 'accounts',
  },
  templates: {
    title: 'Template Video Pembuka & Penutup @higayon',
    mobileTitle: 'Template Video',
    primaryActionLabel: 'Buat Postingan',
    targetSection: 'studio',
  },
  accounts: {
    title: 'Akun Media Sosial Terhubung',
    mobileTitle: 'Akun Terhubung',
    primaryActionLabel: 'Buat Postingan',
    targetSection: 'studio',
  },
  history: {
    title: 'Riwayat & Tautan Konten',
    mobileTitle: 'Riwayat & Tautan',
    primaryActionLabel: 'Buat Postingan',
    targetSection: 'studio',
  },
  oauth: {
    title: 'Sistem, Keamanan & OAuth',
    mobileTitle: 'Sistem & OAuth',
    primaryActionLabel: 'Kembali ke Studio',
    targetSection: 'studio',
  },
};

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalPlatform, setModalPlatform] = useState<PlatformId | null>(null);
  const [batchLoginOpen, setBatchLoginOpen] = useState(false);
  const [pendingBundleForLogin, setPendingBundleForLogin] = useState<{
    masterName: string;
    addresses: Record<PlatformId, string>;
  } | null>(null);
  const [preloadedStudioVideo, setPreloadedStudioVideo] =
    useState<PreloadedTemplateVideo | null>(null);
  const [hubModalOpen, setHubModalOpen] = useState(false);
  const [connectingAll, setConnectingAll] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const isOnline = useOnlineStatus();
  const drive = useGoogleDrive();

  const fetchWorkspace = useCallback(async () => {
    try {
      const raw = await apiRequest<WorkspaceStateResponse>('/api/workspace');
      const data = normalizeWorkspaceState(raw);
      setWorkspace(data);
      setLoadError(null);
      writeLocalWorkspace(data);
    } catch {
      const localData = readLocalWorkspace();
      setWorkspace(localData);
      setLoadError(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchWorkspace();
  }, [fetchWorkspace]);

  // Handle OAuth same-tab redirect return & ?hub= unified link view
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connectedPlat = params.get('oauth_connected');
    if (connectedPlat) {
      const name = isPlatformId(connectedPlat)
        ? PLATFORM_SPECS[connectedPlat].name
        : 'Platform';
      setBanner({
        type: 'success',
        message: `Akun ${name} berhasil terhubung melalui OAuth resmi.`,
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (params.get('hub')) {
      setHubModalOpen(true);
    }
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeSection]);

  // Listen for cross-origin OAuth popup completion messages + BroadcastChannel fallback
  useEffect(() => {
    const handleOAuthSuccessPayload = (rawPlat: unknown) => {
      const plat =
        typeof rawPlat === 'string' && isPlatformId(rawPlat)
          ? PLATFORM_SPECS[rawPlat].name
          : 'Platform';
      setBanner({
        type: 'success',
        message: `Akun ${plat} berhasil terhubung melalui OAuth resmi.`,
      });
      setModalPlatform(null);
      void fetchWorkspace();
    };

    const handleOAuthErrorPayload = (rawMessage: unknown) => {
      setBanner({
        type: 'error',
        message: String(rawMessage || 'Otorisasi OAuth dibatalkan atau gagal.'),
      });
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        handleOAuthSuccessPayload(event.data.platform);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        handleOAuthErrorPayload(event.data.message);
      }
    };

    window.addEventListener('message', handleMessage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('satukanpost_oauth');
      channel.onmessage = (event) => {
        if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
          handleOAuthSuccessPayload(event.data.platform);
        } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
          handleOAuthErrorPayload(event.data.message);
        }
      };
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      channel?.close();
    };
  }, [fetchWorkspace]);

  const applyAccountsUpdate = useCallback(
    (
      updater: (prevAccounts: ConnectedAccount[]) => ConnectedAccount[],
      nextHub?: UnifiedSocialHub
    ) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const nextAccounts = updater(prev.accounts);
        const nextWorkspace: WorkspaceStateResponse = {
          ...prev,
          accounts: nextAccounts,
          unifiedHub: nextHub ?? prev.unifiedHub,
          metrics: computeWorkspaceMetrics(nextAccounts, prev.posts),
        };
        writeLocalWorkspace(nextWorkspace);
        return nextWorkspace;
      });
    },
    []
  );

  const handleStartOAuth = async (
    platform: PlatformId
  ): Promise<{ opened: boolean; url: string }> => {
    const res = await apiRequest<{ configured: boolean; url: string | null }>(
      `/api/oauth/${platform}/url`
    );
    if (!res.configured || !res.url) {
      throw new Error(
        `Kredensial OAuth untuk ${PLATFORM_SPECS[platform].name} belum diatur di server.`
      );
    }
    let popup: Window | null = null;
    try {
      popup = window.open(res.url, `oauth_${platform}`, 'width=620,height=720');
    } catch {
      popup = null;
    }
    if (!popup) {
      const isTopLevel = typeof window !== 'undefined' && window.self === window.top;
      if (isTopLevel) {
        window.location.assign(res.url);
        return { opened: true, url: res.url };
      }
      return { opened: false, url: res.url };
    }
    return { opened: true, url: res.url };
  };

  const handleSaveSandboxAccount = async (payload: {
    platform: PlatformId;
    handle: string;
    displayName: string;
    profileUrl: string;
    loginIdentifier?: string;
    password?: string;
    isEdit: boolean;
    forceSandboxMode?: boolean;
  }) => {
    let savedAccount: ConnectedAccount;
    const existing = workspace?.accounts.find((a) => a.platform === payload.platform);
    const shouldCallLogin =
      !existing || !isAccountLoggedIn(existing) || Boolean(payload.password);

    if (shouldCallLogin) {
      const res = await apiRequest<{ account: ConnectedAccount }>(
        '/api/accounts/login',
        {
          method: 'POST',
          body: JSON.stringify({
            platform: payload.platform,
            loginIdentifier: payload.loginIdentifier,
            password: payload.password,
            handle: payload.handle,
            displayName: payload.displayName,
            profileUrl: payload.profileUrl,
          }),
        }
      );
      savedAccount = res.account;
    } else if (payload.isEdit && !payload.forceSandboxMode) {
      const res = await apiRequest<{ account: ConnectedAccount }>(
        `/api/accounts/${payload.platform}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            handle: payload.handle,
            displayName: payload.displayName,
            profileUrl: payload.profileUrl,
          }),
        }
      );
      savedAccount = res.account;
    } else {
      const res = await apiRequest<{ account: ConnectedAccount }>(
        '/api/accounts/connect-sandbox',
        {
          method: 'POST',
          body: JSON.stringify({
            platform: payload.platform,
            handle: payload.handle,
            displayName: payload.displayName,
            profileUrl: payload.profileUrl,
            loginIdentifier: payload.loginIdentifier,
            password: payload.password,
          }),
        }
      );
      savedAccount = res.account;
    }

    applyAccountsUpdate((prev) => {
      const exists = prev.some((a) => a.platform === savedAccount.platform);
      return exists
        ? prev.map((a) => (a.platform === savedAccount.platform ? savedAccount : a))
        : [...prev, savedAccount];
    });
    setBanner({
      type: 'success',
      message: `Login ${PLATFORM_SPECS[payload.platform].name} (${savedAccount.handle}) berhasil & tersambung ke tautannya.`,
    });
    void fetchWorkspace();
  };

  const handleLoginAllAccounts = async (payload: {
    loginIdentifier: string;
    password: string;
    masterName: string;
    brandHandle: string;
    addresses?: Partial<Record<PlatformId, string>>;
  }) => {
    setConnectingAll(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        accounts: ConnectedAccount[];
        unifiedHub?: UnifiedSocialHub;
      }>('/api/accounts/login-all', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (Array.isArray(res.accounts)) {
        applyAccountsUpdate(() => res.accounts, res.unifiedHub);
      }
      setPendingBundleForLogin(null);
      setBanner({
        type: 'success',
        message:
          'Keenam akun media sosial berhasil login dan tersambung dengan tautannya.',
      });
      void fetchWorkspace();
    } finally {
      setConnectingAll(false);
    }
  };

  const handleLinkSocialBundle = async (payload: {
    masterName: string;
    addresses: Record<PlatformId, string>;
  }) => {
    setConnectingAll(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        accounts: ConnectedAccount[];
        unifiedHub?: UnifiedSocialHub;
      }>('/api/accounts/link-bundle', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (Array.isArray(res.accounts)) {
        applyAccountsUpdate(() => res.accounts, res.unifiedHub);
      }
      setBanner({
        type: 'success',
        message:
          'Keenam alamat (YouTube, Instagram, TikTok, Threads, X, dan Facebook) berhasil ditautkan menjadi 1.',
      });
      void fetchWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/login terlebih dahulu/i.test(msg)) {
        setPendingBundleForLogin(payload);
        setBatchLoginOpen(true);
      }
      throw err;
    } finally {
      setConnectingAll(false);
    }
  };

  const handleConnectAllSandbox = async (opts?: {
    brandName?: string;
    brandHandle?: string;
    overwrite?: boolean;
  }) => {
    setConnectingAll(true);
    setBanner(null);
    try {
      const res = await apiRequest<{
        accounts: ConnectedAccount[];
        unifiedHub?: UnifiedSocialHub;
      }>('/api/accounts/connect-all-sandbox', {
        method: 'POST',
        body: JSON.stringify({
          brandName: opts?.brandName,
          brandHandle: opts?.brandHandle,
          overwrite: opts?.overwrite,
        }),
      });
      if (Array.isArray(res.accounts)) {
        applyAccountsUpdate(() => res.accounts, res.unifiedHub);
      }
      setBanner({
        type: 'success',
        message:
          'Keenam akun (YouTube, Instagram, TikTok, Threads, X, dan Facebook) terhubung dan siap untuk sekali posting.',
      });
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungkan seluruh akun.',
      });
    } finally {
      setConnectingAll(false);
    }
  };

  const handleToggleAutoSelect = async (
    platform: PlatformId,
    nextValue: boolean
  ) => {
    try {
      const res = await apiRequest<{ account: ConnectedAccount }>(
        `/api/accounts/${platform}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ autoSelectByDefault: nextValue }),
        }
      );
      if (res.account) {
        applyAccountsUpdate((prev) =>
          prev.map((a) => (a.platform === platform ? res.account : a))
        );
      }
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal memperbarui pengaturan akun.',
      });
    }
  };

  const handleDisconnect = async (platform: PlatformId) => {
    try {
      await apiRequest(`/api/accounts/${platform}`, { method: 'DELETE' });
      applyAccountsUpdate((prev) => prev.filter((a) => a.platform !== platform));
      setBanner({
        type: 'success',
        message: `Koneksi ${PLATFORM_SPECS[platform].name} diputuskan.`,
      });
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal memutuskan akun platform.',
      });
    }
  };

  const applyPostRecordUpdate = useCallback((nextPost: CrossPostRecord) => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const exists = prev.posts.some((p) => p.id === nextPost.id);
      const nextPosts = exists
        ? prev.posts.map((p) => (p.id === nextPost.id ? nextPost : p))
        : [nextPost, ...prev.posts];
      const nextWorkspace = {
        ...prev,
        posts: nextPosts,
        metrics: computeWorkspaceMetrics(prev.accounts, nextPosts),
      };
      writeLocalWorkspace(nextWorkspace);
      return nextWorkspace;
    });
  }, []);

  const handlePostPublished = (post: CrossPostRecord) => {
    applyPostRecordUpdate(post);
    void fetchWorkspace();
  };

  const handleSyncMissing = async (postId: string) => {
    try {
      const res = await apiRequest<{ post: CrossPostRecord }>(
        `/api/posts/${postId}/sync-missing`,
        { method: 'POST' }
      );
      applyPostRecordUpdate(res.post);
      setBanner({
        type: 'success',
        message: 'Postingan berhasil ditautkan ke akun platform tersisa.',
      });
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal menautkan postingan ke akun tersisa.',
      });
    }
  };

  const handlePublishNow = async (postId: string) => {
    try {
      const res = await apiRequest<{ post: CrossPostRecord }>(
        `/api/posts/${postId}/publish-now`,
        { method: 'POST' }
      );
      applyPostRecordUpdate(res.post);
      setBanner({
        type: 'success',
        message: 'Postingan terjadwal berhasil diterbitkan sekarang ke seluruh akun target.',
      });
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal menerbitkan postingan terjadwal.',
      });
    }
  };

  const handleRetryPlatform = async (postId: string, platform: PlatformId) => {
    try {
      const res = await apiRequest<{ post: CrossPostRecord }>(
        `/api/posts/${postId}/retry/${platform}`,
        { method: 'POST' }
      );
      applyPostRecordUpdate(res.post);
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : `Gagal mengulang publikasi ${PLATFORM_SPECS[platform].name}.`,
      });
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await apiRequest(`/api/posts/${postId}`, { method: 'DELETE' });
      setWorkspace((prev) => {
        if (!prev) return prev;
        const nextPosts = prev.posts.filter((p) => p.id !== postId);
        return {
          ...prev,
          posts: nextPosts,
          metrics: computeWorkspaceMetrics(prev.accounts, nextPosts),
        };
      });
      void fetchWorkspace();
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal menghapus riwayat postingan.',
      });
    }
  };

  const handleTemplatesUpdated = useCallback(
    (payload: { templates: VideoTemplateConfig[]; activeTemplateId: string }) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const nextWorkspace: WorkspaceStateResponse = {
          ...prev,
          templates: payload.templates,
          activeTemplateId: payload.activeTemplateId,
        };
        writeLocalWorkspace(nextWorkspace);
        return nextWorkspace;
      });
    },
    []
  );

  const handleSelectActiveTemplate = useCallback(
    async (templateId: string) => {
      try {
        const res = await apiRequest<{
          templates: VideoTemplateConfig[];
          activeTemplateId: string;
        }>(`/api/templates/${encodeURIComponent(templateId)}/activate`, {
          method: 'POST',
        });
        handleTemplatesUpdated(res);
      } catch (err) {
        setBanner({
          type: 'error',
          message:
            err instanceof Error ? err.message : 'Gagal memilih template video.',
        });
      }
    },
    [handleTemplatesUpdated]
  );

  const accounts = workspace?.accounts ?? [];
  const posts = workspace?.posts ?? [];
  const templates = workspace?.templates ?? [];
  const activeTemplateId = workspace?.activeTemplateId ?? '';
  const metrics = workspace?.metrics ?? {
    connectedCount: 0,
    totalPlatforms: 6,
    totalPosts: 0,
    totalLinkedDeliveries: 0,
    successfulDeliveries: 0,
    scheduledPosts: 0,
  };

  const modalExistingAccount =
    modalPlatform
      ? accounts.find((a) => a.platform === modalPlatform) ?? null
      : null;
  const modalOAuthStatus =
    modalPlatform && workspace
      ? workspace.platformsConfigStatus[modalPlatform]
      : null;

  const currentMeta = SECTION_META[activeSection];

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        metrics={metrics}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineBanner />

        <header className="h-12 lg:h-16 pt-safe bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt=""
              className="w-7 h-7 rounded-md shrink-0 lg:hidden"
            />
            <h1 className="font-display text-base lg:text-lg font-bold text-slate-900 truncate lg:hidden">
              {currentMeta.mobileTitle}
            </h1>
            <h1 className="hidden lg:block font-display text-lg font-bold text-slate-900 truncate">
              {currentMeta.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection(currentMeta.targetSection)}
              className="min-h-[38px] px-3 lg:px-4 py-1.5 lg:py-2 rounded-lg bg-[#0B0F17] text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {currentMeta.primaryActionLabel}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 pb-20 lg:pb-8 max-w-[1200px] w-full mx-auto space-y-5 sm:space-y-6">
          {banner && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs font-medium ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {banner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span className="break-words">{banner.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="underline whitespace-nowrap shrink-0 min-h-[32px] px-1"
              >
                Tutup
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              <div className="h-64 sm:h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
              <div className="h-64 sm:h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="p-6 rounded-xl bg-white border border-red-200 text-center space-y-3"
            >
              <p className="text-sm font-semibold text-red-700">{loadError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void fetchWorkspace();
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Muat Ulang
              </button>
            </div>
          ) : (
            <>
              {activeSection === 'studio' && (
                <StudioComposer
                  accounts={accounts}
                  templates={templates}
                  activeTemplateId={activeTemplateId}
                  isOnline={isOnline}
                  drive={drive}
                  preloadedVideo={preloadedStudioVideo}
                  onConsumePreloadedVideo={() => setPreloadedStudioVideo(null)}
                  onOpenConnectModal={(plat) => setModalPlatform(plat)}
                  onOpenBatchLogin={() => {
                    setPendingBundleForLogin(null);
                    setBatchLoginOpen(true);
                  }}
                  onConnectAllSandbox={handleConnectAllSandbox}
                  onPostPublished={handlePostPublished}
                  onSelectActiveTemplate={handleSelectActiveTemplate}
                  onTemplatesUpdated={handleTemplatesUpdated}
                  onOpenTemplateStudio={() => setActiveSection('templates')}
                  onOpenAccountsHub={() => setActiveSection('accounts')}
                  onViewHistory={() => setActiveSection('history')}
                  connectingAll={connectingAll}
                />
              )}

              {activeSection === 'templates' && (
                <VideoTemplateStudio
                  templates={templates}
                  activeTemplateId={activeTemplateId}
                  drive={drive}
                  onTemplatesUpdated={handleTemplatesUpdated}
                  onUseTemplateInStudio={(tplId) => {
                    void handleSelectActiveTemplate(tplId);
                    setActiveSection('studio');
                  }}
                  onSendComposedVideoToStudio={(composed) => {
                    void handleSelectActiveTemplate(composed.templateId);
                    setPreloadedStudioVideo(composed);
                    setActiveSection('studio');
                  }}
                />
              )}

              {activeSection === 'accounts' && workspace && (
                <AccountsHub
                  appUrl={workspace.appUrl}
                  accounts={accounts}
                  unifiedHub={workspace.unifiedHub}
                  oauthStatuses={workspace.platformsConfigStatus}
                  drive={drive}
                  onOpenConnectModal={(plat) => setModalPlatform(plat)}
                  onOpenBatchLogin={(pending) => {
                    setPendingBundleForLogin(pending ?? null);
                    setBatchLoginOpen(true);
                  }}
                  onLinkSocialBundle={handleLinkSocialBundle}
                  onConnectAllSandbox={handleConnectAllSandbox}
                  onToggleAutoSelect={handleToggleAutoSelect}
                  onDisconnect={handleDisconnect}
                  onOpenHubPreview={() => setHubModalOpen(true)}
                  connectingAll={connectingAll}
                />
              )}

              {activeSection === 'history' && (
                <HistoryLinksView
                  posts={posts}
                  accounts={accounts}
                  onGoToStudio={() => setActiveSection('studio')}
                  onSyncMissing={handleSyncMissing}
                  onPublishNow={handlePublishNow}
                  onRetryPlatform={handleRetryPlatform}
                  onDeletePost={handleDeletePost}
                />
              )}

              {activeSection === 'oauth' && workspace && (
                <OAuthGuideView
                  appUrl={workspace.appUrl}
                  accounts={accounts}
                  oauthStatuses={workspace.platformsConfigStatus}
                  isOnline={isOnline}
                  drive={drive}
                />
              )}
            </>
          )}
        </main>
      </div>

      <MobileBottomNav
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        metrics={metrics}
      />

      <AccountConnectModal
        platform={modalPlatform}
        existingAccount={modalExistingAccount}
        oauthStatus={modalOAuthStatus}
        onClose={() => setModalPlatform(null)}
        onStartOAuth={handleStartOAuth}
        onSaveSandbox={handleSaveSandboxAccount}
      />

      <BatchLoginModal
        open={batchLoginOpen}
        accounts={accounts}
        oauthStatuses={workspace?.platformsConfigStatus}
        initialMasterName={
          pendingBundleForLogin?.masterName || workspace?.unifiedHub?.masterName
        }
        initialAddresses={pendingBundleForLogin?.addresses}
        onClose={() => {
          setBatchLoginOpen(false);
          setPendingBundleForLogin(null);
        }}
        onStartOAuth={handleStartOAuth}
        onSubmitLoginAll={handleLoginAllAccounts}
      />

      <UnifiedHubModal
        open={hubModalOpen}
        appUrl={workspace?.appUrl || ''}
        accounts={accounts}
        unifiedHub={workspace?.unifiedHub}
        onClose={() => setHubModalOpen(false)}
        onEditLinks={() => setActiveSection('accounts')}
      />
    </div>
  );
}
