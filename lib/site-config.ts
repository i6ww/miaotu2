import { cache } from 'react';
import { getSystemConfig } from '@/lib/db';
import { isChatPageEnabled } from './chat-page-setting';
import type { ExtendedSiteConfig } from '@/components/providers/site-config-provider';

export const getPublicSiteConfig = cache(async (): Promise<ExtendedSiteConfig> => {
  const config = await getSystemConfig();

  return {
    siteName: config.siteConfig?.siteName || '\u79d2\u56feAI',
    siteTagline: config.siteConfig?.siteTagline ?? 'Let Imagination Come Alive',
    siteDescription: config.siteConfig?.siteDescription || '「\u79d2\u56feAI」是专为 AI 创作打造的一站式平台',
    siteSubDescription:
      config.siteConfig?.siteSubDescription ??
      '我们融合了 Sora 视频生成、Gemini 图像创作与多模型 AI 对话。在这里，技术壁垒已然消融，你唯一的使命就是释放纯粹的想象。',
    contactEmail: config.siteConfig?.contactEmail || '',
    copyright: config.siteConfig?.copyright || 'Copyright © 2025 \u79d2\u56feAI',
    poweredBy: config.siteConfig?.poweredBy || 'Powered by OpenAI Sora & Google Gemini',
    pointsPurchaseUrl: config.siteConfig?.pointsPurchaseUrl || '',
    defaultBalance: config.defaultBalance ?? 100,
    registerEnabled: config.registerEnabled,
    squareEnabled: config.featureFlags?.squareEnabled ?? true,
    chatPageEnabled: await isChatPageEnabled(),
    gachaEnabled: config.featureFlags?.gachaEnabled ?? true,
    characterCardEnabled: config.featureFlags?.characterCardEnabled ?? true,
    inviteEnabled: config.inviteSettings?.enabled ?? true,
    inviteRewardEnabled: config.inviteSettings.rewardEnabled && (!config.inviteSettings.policy.requireVerified || config.emailVerification.enabled),
    inviteeBonusPoints: config.inviteSettings?.inviteeBonusPoints ?? 100,
    inviterBonusPoints: config.inviteSettings?.inviterBonusPoints ?? 50,
    emailVerificationEnabled: config.emailVerification?.enabled ?? false,
  };
});
