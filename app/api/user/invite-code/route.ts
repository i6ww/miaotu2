import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getSystemConfig } from '@/lib/db';
import { personalCode } from '@/lib/invitations';
import { inviteReport } from '@/lib/invite-report';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const user = session?.user?.id;
  if (!user) return NextResponse.json({}, { status: 401 });
  const { inviteSettings } = await getSystemConfig();
  if (!inviteSettings.enabled) return NextResponse.json({ enabled: false });
  const { code, enabled } = await personalCode(user);
  const report = await inviteReport(new URL(request.url).searchParams, user);
  return NextResponse.json({ enabled: !!enabled, code, report, policy: inviteSettings.policy });
}
