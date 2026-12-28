import { rows } from './invitations';
import { inviteDay } from './invite-policy';

type Entry = {
  friend: string; owner: string; inviter_id: string; code: string; enabled: number;
  created_at: number; qualified_at: number | null; source: string; trigger_name: string;
  points: number; signup: number; rebate: number; first_payment: number;
};

function mask(email: string) {
  const [name, domain] = (email || '').split('@');
  return domain ? name.slice(0, 2) + '***@' + domain : '***';
}

export async function inviteReport(params: URLSearchParams, user?: string) {
  const admin = user === undefined;
  const page = Math.max(1, Math.min(1000000, Math.floor(Number(params.get('page')) || 1)));
  const filters: string[] = [];
  const args: (string | number)[] = [];
  if (!admin) {
    if (!user) throw new Error('User required');
    filters.push('r.inviter_id = ?');
    args.push(user);
  } else {
    const q = params.get('q')?.trim().slice(0, 100);
    if (q) {
      filters.push('(a.email LIKE ? OR b.email LIKE ? OR r.code LIKE ? OR a.name LIKE ? OR b.name LIKE ?)');
      args.push(...Array(5).fill('%' + q + '%'));
    }
    const status = params.get('status');
    if (status === 'pending') filters.push("r.qualified_at IS NULL AND r.source <> 'legacy'");
    if (status === 'qualified') filters.push('r.qualified_at IS NOT NULL');
    if (status === 'legacy') filters.push("r.source = 'legacy'");
    if (status === 'paid') filters.push("EXISTS (SELECT 1 FROM invite_rewards w WHERE w.invitee_id = r.invitee_id AND w.event_type <> 'signup')");
    for (const key of ['start', 'end']) {
      const date = Date.parse(params.get(key) + 'T00:00:00+08:00');
      if (Number.isFinite(date)) {
        filters.push('r.created_at ' + (key === 'start' ? '>= ?' : '< ?'));
        args.push(date + (key === 'end' ? 86400000 : 0));
      }
    }
  }
  const from = `FROM invite_relations r LEFT JOIN users a ON a.id = r.inviter_id
    LEFT JOIN users b ON b.id = r.invitee_id ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''}`;
  const [stats] = await rows<{ total: number; today: number; valid: number; earned: number }>(`
    SELECT COUNT(*) AS total, COUNT(r.qualified_at) AS valid,
      COUNT(CASE WHEN r.created_at >= ? THEN 1 END) AS today,
      SUM((SELECT SUM(w.points) FROM invite_rewards w WHERE w.invitee_id = r.invitee_id
        ${admin ? '' : 'AND w.recipient_id = r.inviter_id'})) AS earned ${from}`, [inviteDay(Date.now()), ...args]);
  const entries = await rows<Entry>(`SELECT r.inviter_id, r.code, r.source, r.created_at, r.qualified_at, r.trigger_name,
    a.email AS owner, b.email AS friend,
    (SELECT enabled FROM user_invite_codes WHERE user_id = r.inviter_id) AS enabled,
    (SELECT SUM(points) FROM invite_rewards WHERE invitee_id = r.invitee_id AND event_type = 'invite') AS points,
    (SELECT SUM(points) FROM invite_rewards WHERE invitee_id = r.invitee_id AND event_type = 'rebate') AS rebate,
    (SELECT SUM(points) FROM invite_rewards WHERE invitee_id = r.invitee_id AND event_type = 'first_payment') AS first_payment,
    (SELECT SUM(points) FROM invite_rewards WHERE invitee_id = r.invitee_id AND event_type = 'signup') AS signup
    ${from} ORDER BY r.created_at DESC, r.invitee_id DESC LIMIT 20 OFFSET ${(page - 1) * 20}`, args);
  return {
    total: Number(stats.total), today: Number(stats.today), valid: Number(stats.valid), earned: Number(stats.earned || 0),
    entries: entries.map(row => ({
      friend: admin ? row.friend : mask(row.friend), date: Number(row.created_at), qualified: !!row.qualified_at,
      source: row.source, trigger: row.trigger_name, points: Number(row.points || 0),
      firstPayment: Number(row.first_payment || 0), rebate: Number(row.rebate || 0),
      ...(admin ? { owner: row.owner, ownerId: row.inviter_id, enabled: row.enabled !== 0,
        signup: Number(row.signup || 0), code: row.code } : {}),
    })),
  };
}

export async function overview() {
  const top = await rows<{ email: string; total: number }>(`SELECT a.email, COUNT(*) AS total
    FROM invite_relations r JOIN users a ON a.id = r.inviter_id
    GROUP BY a.id, a.email ORDER BY total DESC, a.email LIMIT 10`);
  const [amount] = await rows<{ cents: number }>(`SELECT SUM(p.paid_amount_cents) AS cents
    FROM payment_orders p JOIN invite_relations r ON r.invitee_id = p.user_id
    WHERE p.status = 'succeeded' AND p.provider IN ('easypay','zpay','alipay') AND p.paid_at >= r.created_at`);
  const conflicts = await rows<{ email: string; owners: number }>(`SELECT u.email, COUNT(DISTINCT c.creator_id) AS owners
    FROM invite_codes c JOIN users u ON u.id = c.used_by LEFT JOIN invite_relations r ON r.invitee_id = c.used_by
    WHERE r.invitee_id IS NULL GROUP BY u.id, u.email HAVING COUNT(DISTINCT c.creator_id) > 1 ORDER BY u.email LIMIT 50`);
  return { top, conflicts, cents: Number(amount.cents || 0) };
}

export type InviteReport = Awaited<ReturnType<typeof inviteReport>>;
export type InviteOverview = Awaited<ReturnType<typeof overview>>;
