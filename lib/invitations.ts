import { randomBytes } from 'node:crypto';
import type { InviteSettingsConfig, User } from '@/types';
import { getDatabaseAdapter, type GuardedUpdate } from './db-adapter';
import { inviteDay } from './invite-policy';

export class InviteError extends Error {}
const invalid = () => new InviteError('\u9080\u8bf7\u7801\u65e0\u6548\u6216\u5df2\u8fc7\u671f\uff0c\u8bf7\u4fee\u6539\u6216\u6e05\u7a7a\u540e\u7ee7\u7eed\u6ce8\u518c');
const capped = new Error('Invitation limit reached');
const settled = new Error('Already settled');

export async function rows<T>(sql: string, params: unknown[] = []) {
  const [result] = await getDatabaseAdapter().execute(sql, params);
  return result as T[];
}

type Owner = { user_id: string; enabled: number; code: string };
type Target = { inviter: string; source: 'personal' | 'campaign' };

// The old alphabet excluded zero, so the two namespaces cannot overlap.
function generateCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return '0' + Array.from(randomBytes(7), b => alphabet[b & 31]).join('');
}

function duplicate(error: unknown) {
  return ['ER_DUP_ENTRY', 'SQLITE_CONSTRAINT_UNIQUE', 'SQLITE_CONSTRAINT_PRIMARYKEY'].includes(
    (error as { code?: string }).code || ''
  );
}

export async function personalCode(userId: string): Promise<Owner> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const [current] = await rows<Owner>('SELECT user_id, code, enabled FROM user_invite_codes WHERE user_id = ?', [userId]);
    if (current) return current;
    const code = generateCode();
    try {
      await getDatabaseAdapter().executeGuardedUpdates([{
        sql: 'INSERT INTO user_invite_codes (user_id, code) SELECT id, ? FROM users WHERE id = ?',
        params: [code, userId], onMissing: invalid(),
      }]);
      return { user_id: userId, code, enabled: 1 };
    } catch (error) {
      if (!duplicate(error)) throw error;
    }
  }
  throw new Error('Cannot allocate invitation code');
}

export async function resolveInvite(code: string): Promise<Target | undefined> {
  if (!/^[A-Z0-9]{8}$/.test(code)) return;
  const personal = code.startsWith('0');
  const [result] = await rows<{ inviter: string }>(personal
    ? `SELECT c.user_id AS inviter FROM user_invite_codes c JOIN users u ON u.id = c.user_id
       WHERE c.code = ? AND c.enabled = 1 AND u.disabled = 0`
    : `SELECT c.creator_id AS inviter FROM invite_codes c JOIN users u ON u.id = c.creator_id
       LEFT JOIN user_invite_codes p ON p.user_id = u.id
       WHERE c.code = ? AND c.used_by IS NULL AND (c.expires_at IS NULL OR c.expires_at > ?)
         AND u.disabled = 0 AND COALESCE(p.enabled, 1) = 1`,
    personal ? [code] : [code, Date.now()]);
  if (result) return { ...result, source: personal ? 'personal' : 'campaign' };
}

function credit(invitee: string, recipient: string, event: string, points: number, now: number, id = 'once'): GuardedUpdate[] {
  if (!points) return [];
  return [
    {
      sql: `INSERT INTO invite_rewards (invitee_id, recipient_id, event_type, event_id, points, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      params: [invitee, recipient, event, id, points, now], onMissing: settled,
    },
    {
      sql: 'UPDATE users SET balance = balance + ?, updated_at = ? WHERE id = ?',
      params: [points, now, recipient], onMissing: new Error('Reward recipient missing'),
    },
  ];
}

function quota(owner: string, settings: InviteSettingsConfig, now: number): GuardedUpdate {
  const day = Math.floor(inviteDay(now) / 86400000) + 1;
  const month = Number(new Date(now + 28800000).toISOString().slice(0, 7).replace('-', ''));
  const { dailyLimit, monthlyLimit } = settings.policy;
  return {
    sql: `UPDATE user_invite_codes SET
      day_count = CASE WHEN day_key = ? THEN day_count + 1 ELSE 1 END, day_key = ?,
      month_count = CASE WHEN month_key = ? THEN month_count + 1 ELSE 1 END, month_key = ?
      WHERE user_id = ? AND enabled = 1 AND (day_key < ? OR day_count < ?)
        AND (month_key < ? OR month_count < ?)`,
    params: [day, day, month, month, owner, day, dailyLimit || 2147483647, month, monthlyLimit || 2147483647],
    onMissing: capped,
  };
}

async function commit(base: GuardedUpdate[], optional: GuardedUpdate[]) {
  const db = getDatabaseAdapter();
  // Reserve quota before INSERT ... SELECT takes shared locks on the owner.
  // A rejected quota rolls back the reservation and leaves the base work eligible.
  const [reservation, ...credits] = optional;
  const steps = reservation ? [reservation, ...base, ...credits] : base;
  try {
    await db.executeGuardedUpdates(steps);
  } catch (error) {
    if (error !== capped) throw error;
    await db.executeGuardedUpdates(base);
  }
}

export async function registerAccount(user: User, code: string, verified: boolean, settings: InviteSettingsConfig) {
  const target = code && settings.enabled ? await resolveInvite(code) : undefined;
  if (code && (!target || target.inviter === user.id)) throw invalid();
  const now = user.createdAt;
  const base: GuardedUpdate[] = [{
    sql: `INSERT INTO users (id, email, password, name, role, balance, disabled, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [user.id, user.email, user.password, user.name, user.role, user.balance, 0, now, now],
    onMissing: new Error('Registration failed'),
  }];
  const extra: GuardedUpdate[] = [];
  let bonus = 0;
  if (target) {
    const { inviter, source } = target;
    if (source === 'campaign') {
      await personalCode(inviter);
      base.push({
        sql: `UPDATE invite_codes SET used_by = ?, used_at = ?
              WHERE code = ? AND creator_id = ? AND used_by IS NULL AND (expires_at IS NULL OR expires_at > ?)`,
        params: [user.id, now, code, inviter, now], onMissing: invalid(),
      });
    }
    const eligible = settings.rewardEnabled && (verified || !settings.policy.requireVerified);
    const trigger = settings.policy.trigger;
    const points = eligible ? settings.inviterBonusPoints : 0;
    bonus = eligible ? settings.inviteeBonusPoints : 0;
    base.push({
      sql: `INSERT INTO invite_relations
        (invitee_id, inviter_id, code, source, created_at, verified, reward_eligible, trigger_name, inviter_points, qualified_at)
        SELECT ?, c.user_id, ?, ?, ?, ?, ?, ?, ?, ? FROM user_invite_codes c JOIN users u ON u.id = c.user_id
        WHERE c.user_id = ? AND c.enabled = 1 AND u.disabled = 0 AND (? = 'campaign' OR c.code = ?)`,
      params: [user.id, code, source, now, Number(verified), Number(eligible), trigger, points,
        trigger === 'registration' ? now : null, inviter, source, code], onMissing: invalid(),
    }, ...credit(user.id, user.id, 'signup', bonus, now));
    if (trigger === 'registration' && points) {
      extra.push(quota(inviter, settings, now), ...credit(user.id, inviter, 'invite', points, now));
    }
  }
  for (let attempt = 0; ; attempt++) {
    const own = generateCode();
    try {
      await commit([...base, {
        sql: 'INSERT INTO user_invite_codes (user_id, code) VALUES (?, ?)',
        params: [user.id, own], onMissing: invalid(),
      }], extra);
      user.balance += bonus;
      return;
    } catch (error) {
      if (attempt >= 4 || !duplicate(error) || !String(error).includes('user_invite_codes')) throw error;
    }
  }
}

type Relation = {
  invitee_id: string; inviter_id: string; verified: number; trigger_name: string; inviter_points: number;
  qualified_at: number | null; first_paid_at: number | null; active: number; reward_eligible: number;
};
type Event = { kind: 'creation' | 'payment'; id: string };
type Rules = () => Promise<{ inviteSettings: InviteSettingsConfig }>;

export async function settleInvite(event: Event, rules: Rules) {
  const payment = event.kind === 'payment';
  const [link] = await rows<Relation & { points: number }>(`
    SELECT r.*, c.enabled AS active, ${payment ? 'e.points' : '0'} AS points FROM invite_relations r
    JOIN user_invite_codes c ON c.user_id = r.inviter_id
    JOIN users u ON u.id = r.inviter_id AND u.disabled = 0
    JOIN ${payment ? 'payment_orders' : 'generations'} e ON e.user_id = r.invitee_id
    WHERE e.id = ? AND r.source <> 'legacy' AND ${payment
      ? "e.provider IN ('easypay','zpay','alipay') AND e.status = 'succeeded' AND e.paid_amount_cents > 0"
      : "e.status = 'completed' AND e.result_url <> '' AND (e.type LIKE '%-image' OR e.type = 'sora-video') AND r.trigger_name = 'creation' AND r.qualified_at IS NULL"}`, [event.id]);
  if (!link) return;
  const { inviteSettings: settings } = await rules();
  const { policy } = settings;
  const now = Date.now();
  const owner = link.inviter_id;
  const id = link.invitee_id;
  const eligible = link.reward_eligible && settings.enabled && settings.rewardEnabled &&
    link.active && (link.verified || !policy.requireVerified);
  const qualify = link.trigger_name === event.kind && !link.qualified_at;
  const first = payment && !link.first_paid_at;
  const base: GuardedUpdate[] = [];
  const rewards: GuardedUpdate[] = [];
  if (qualify) {
    base.push({
      sql: 'UPDATE invite_relations SET qualified_at = ? WHERE invitee_id = ? AND qualified_at IS NULL',
      params: [now, id], onMissing: settled,
    });
    if (eligible && link.inviter_points) {
      rewards.push(quota(owner, settings, now), ...credit(id, owner, 'invite', link.inviter_points, now));
    }
  }
  if (first) {
    base.push({
      sql: 'UPDATE invite_relations SET first_paid_at = ? WHERE invitee_id = ? AND first_paid_at IS NULL',
      params: [now, id], onMissing: settled,
    });
    if (eligible) base.push(...credit(id, owner, 'first_payment', policy.firstPaymentPoints, now));
  }
  if (payment && eligible && policy.rebatePercent) {
    base.push(...credit(id, owner, 'rebate', Math.floor(link.points * policy.rebatePercent / 100), now, event.id));
  }
  if (!base.length) return;
  try {
    await commit(base, rewards);
  } catch (error) {
    if (error === settled) {
      if (payment) await settleInvite(event, rules);
      return;
    }
    if (!duplicate(error)) throw error;
  }
}
