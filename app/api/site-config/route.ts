import { NextResponse } from 'next/server';
import { getSystemConfig } from '@/lib/db';
import { isChatPageEnabled } from '@/lib/chat-page-setting';

// 禁用 Next.js 路由缓存，确保每次请求都获取最新数据
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/site-config - 获取网站配置（公开接口）
export async function GET() {
  try {
    const config = await getSystemConfig();
    return NextResponse.json({
      success: true,
      data: {
        ...config.siteConfig,
        registerEnabled: config.registerEnabled,
        defaultBalance: config.defaultBalance,
        squareEnabled: config.featureFlags.squareEnabled,
        chatPageEnabled: await isChatPageEnabled(),
        gachaEnabled: config.featureFlags.gachaEnabled,
        characterCardEnabled: config.featureFlags.characterCardEnabled,
        inviteEnabled: config.inviteSettings.enabled,
        inviteRewardEnabled: config.inviteSettings.rewardEnabled && (!config.inviteSettings.policy.requireVerified || config.emailVerification.enabled),
        inviteeBonusPoints: config.inviteSettings.inviteeBonusPoints,
        inviterBonusPoints: config.inviteSettings.inviterBonusPoints,
        emailVerificationEnabled: config.emailVerification.enabled,
      },
    });
  } catch (error) {
    console.error('Failed to get site config:', error);
    return NextResponse.json(
      { success: false, error: '获取配置失败' },
      { status: 500 }
    );
  }
}
