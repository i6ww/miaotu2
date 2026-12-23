import { NextResponse } from 'next/server';
import { getSystemConfig } from '@/lib/db';
import { resolveInvite } from '@/lib/invitations';
import { checkRateLimit, RateLimitConfig } from '@/lib/rate-limit';

export async function GET(request: Request) {
  const limit = checkRateLimit(request, RateLimitConfig.API, 'invite-check');
  if (!limit.allowed) return NextResponse.json({}, { status: 429 });
  const { inviteSettings } = await getSystemConfig();
  const params = new URL(request.url).searchParams;
  if (inviteSettings.enabled) {
    for (const name of ['stored', 'incoming']) {
      const code = params.get(name);
      if (code && await resolveInvite(code)) {
        return NextResponse.json({ code, days: inviteSettings.policy.retentionDays });
      }
    }
  }
  return NextResponse.json({ code: '' });
}
