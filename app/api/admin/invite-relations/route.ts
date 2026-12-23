import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { initializeDatabase } from '@/lib/db';
import { getDatabaseAdapter } from '@/lib/db-adapter';
import { personalCode, rows } from '@/lib/invitations';
import { inviteReport, overview } from '@/lib/invite-report';

async function isAdmin() {
  return (await getServerSession(authOptions))?.user?.role === 'admin';
}

export async function GET(request: Request) {
  if (!await isAdmin()) return NextResponse.json({}, { status: 403 });
  await initializeDatabase();
  const params = new URL(request.url).searchParams;
  const q = params.get('q')?.trim().slice(0, 100);
  const owners = q ? await rows<{ id: string; email: string; code: string; enabled: number }>(
    `SELECT u.id, u.email, c.code, c.enabled FROM users u LEFT JOIN user_invite_codes c ON c.user_id = u.id
      WHERE u.email = ? OR c.code = ? LIMIT 1`, [q, q.toUpperCase()]) : [];
  return NextResponse.json({ report: await inviteReport(params), overview: await overview(), owner: owners[0] });
}

export async function PATCH(request: Request) {
  if (!await isAdmin()) return NextResponse.json({}, { status: 403 });
  const { id, enabled } = await request.json();
  if (!id || typeof id !== 'string' || typeof enabled !== 'boolean') return NextResponse.json({}, { status: 400 });
  await initializeDatabase();
  await personalCode(id);
  await getDatabaseAdapter().execute('UPDATE user_invite_codes SET enabled = ? WHERE user_id = ?', [Number(enabled), id]);
  return NextResponse.json({ success: true });
}
