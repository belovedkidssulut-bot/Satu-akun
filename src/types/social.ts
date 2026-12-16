import type {
  ConnectedAccount,
  CrossPostRecord,
  PlatformId,
  UnifiedSocialHub,
  VideoTemplateConfig,
} from '../shared/socialLogic';

export interface PlatformOAuthConfigStatus {
  platform: PlatformId;
  configured: boolean;
  requiredEnvVars: readonly [string, string];
  callbackUrl: string;
  developerPortalUrl: string;
}

export interface WorkspaceMetrics {
  connectedCount: number;
  totalPlatforms: number;
  totalPosts: number;
  totalLinkedDeliveries: number;
  successfulDeliveries: number;
  scheduledPosts: number;
}

export interface WorkspaceStateResponse {
  appUrl: string;
  platformsConfigStatus: Record<PlatformId, PlatformOAuthConfigStatus>;
  accounts: ConnectedAccount[];
  posts: CrossPostRecord[];
  templates: VideoTemplateConfig[];
  activeTemplateId: string;
  unifiedHub?: UnifiedSocialHub;
  metrics: WorkspaceMetrics;
}

