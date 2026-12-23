export const defaultPolicy = {
  trigger: 'creation' as 'registration' | 'creation' | 'payment',
  retentionDays: 30,
  dailyLimit: 20,
  monthlyLimit: 0,
  requireVerified: true,
  firstPaymentPoints: 0,
  rebatePercent: 0,
  shareText: '',
};

export type InvitePolicy = typeof defaultPolicy;

export function invitePolicy(value: unknown, base = defaultPolicy): InvitePolicy {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return base; }
  }
  if (!value || typeof value !== 'object') return base;
  const v = value as Record<string, unknown>;
  function number(key: keyof InvitePolicy, max = 1000000, min = 0) {
    const n = v[key];
    return typeof n === 'number' && Number.isSafeInteger(n)
      ? Math.min(max, Math.max(min, n)) : Number(base[key]);
  }
  return {
    trigger: v.trigger === 'registration' || v.trigger === 'creation' || v.trigger === 'payment' ? v.trigger : base.trigger,
    retentionDays: number('retentionDays', 365, 1),
    dailyLimit: number('dailyLimit'),
    monthlyLimit: number('monthlyLimit'),
    requireVerified: typeof v.requireVerified === 'boolean' ? v.requireVerified : base.requireVerified,
    firstPaymentPoints: number('firstPaymentPoints'),
    rebatePercent: number('rebatePercent', 100),
    shareText: typeof v.shareText === 'string' ? v.shareText.trim().slice(0, 300) : base.shareText,
  };
}

export function inviteDay(now: number) {
  const local = new Date(now + 8 * 3600000);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 8 * 3600000;
}
