import { getDatabaseAdapter } from './db-adapter';
import { initializeDatabase, getPendingGenerationCounts } from './db';
import type { PaymentOrderStatus } from '@/types';

const day = 86_400_000;
const offset = 8 * 3_600_000;
const media = "(type LIKE '%-image' OR type LIKE '%-video')";
const paidChannels = "provider IN ('easypay','alipay')";

async function rows<T>(sql: string, args: number[] = []) {
  const [data] = await getDatabaseAdapter().execute(sql, args);
  return data as T[];
}

export function overviewRange(date: string | null, days: number, now = Date.now()) {
  if (![1, 7, 30].includes(days)) return null;
  const today = new Date(now + offset).toISOString().slice(0, 10);
  const last = date ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last) || last > today || last < '1970-01-01') return null;
  const midnight = Date.parse(last + 'T00:00:00Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== last) return null;
  const end = midnight + day - offset;
  return { days, end, start: end - days * day, last };
}

type Range = NonNullable<ReturnType<typeof overviewRange>>;

export async function liveOverview() {
  const pending = await getPendingGenerationCounts();
  const [queue] = await rows<{ total: number }>("SELECT COUNT(*) AS total FROM generation_jobs WHERE status = 'queued'");
  return { ...pending, queued: Number(queue.total) };
}

export async function generationMetrics(now = Date.now()) {
  await initializeDatabase();
  const { end, start } = overviewRange(null, 7, now)!;
  const days = Array.from({ length: 7 }, () => ({ total: 0, completed: 0, failed: 0 }));
  const daily = await rows<{ stamp: number; total: number; completed: number; failed: number }>(
    `SELECT (created_at + ${offset}) - ((created_at + ${offset}) % ${day}) AS stamp,
       COUNT(*) AS total, COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
       COUNT(CASE WHEN status = 'failed' THEN 1 END) AS failed
     FROM generations WHERE created_at >= ? AND created_at < ? AND ${media} GROUP BY stamp`, [start, end]);
  for (const row of daily) {
    days[(Number(row.stamp) - offset - start) / day] = {
      total: Number(row.total), completed: Number(row.completed), failed: Number(row.failed),
    };
  }
  const { imageCount, videoCount } = await getPendingGenerationCounts();
  return { days, imageCount, videoCount };
}

async function dailyOverview({ end, days }: Range) {
  const length = Math.max(30, days * 2);
  const from = end - length * day;
  const data = Array.from({ length }, (_, i) => ({
    date: new Date(from + i * day + offset).toISOString().slice(0, 10),
    images: 0, videos: 0, failed: 0, completed: 0, elapsed: 0, timed: 0, users: 0, cents: 0,
  }));
  // Integer buckets keep calendar boundaries independent of the database time zone.
  const bucket = (field: string) => `(${field} + ${offset}) - ((${field} + ${offset}) % ${day})`;
  const index = (value: number) => (Number(value) - offset - from) / day;
  const daily = await rows<{
    stamp: number; images: number; videos: number; failed: number; completed: number; elapsed: number; timed: number;
  }>(`SELECT ${bucket('created_at')} AS stamp,
      COUNT(CASE WHEN type LIKE '%-image' THEN 1 END) AS images,
      COUNT(CASE WHEN type LIKE '%-video' THEN 1 END) AS videos,
      COUNT(CASE WHEN status = 'failed' THEN 1 END) AS failed,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
      SUM(CASE WHEN status = 'completed' AND updated_at > created_at THEN updated_at - created_at ELSE 0 END) AS elapsed,
      COUNT(CASE WHEN status = 'completed' AND updated_at > created_at THEN 1 END) AS timed
    FROM generations WHERE created_at >= ? AND created_at < ? AND ${media} GROUP BY stamp`, [from, end]);
  for (const row of daily) {
    const entry = data[index(row.stamp)];
    for (const key of ['images', 'videos', 'failed', 'completed', 'elapsed', 'timed'] as const) entry[key] = Number(row[key]);
  }
  const users = await rows<{ stamp: number; total: number }>(
    `SELECT ${bucket('created_at')} AS stamp, COUNT(*) AS total FROM users
     WHERE created_at >= ? AND created_at < ? GROUP BY stamp`, [from, end]);
  for (const row of users) data[index(row.stamp)].users = Number(row.total);
  const cash = await rows<{ stamp: number; cents: number }>(
    `SELECT ${bucket('paid_at')} AS stamp, SUM(paid_amount_cents) AS cents FROM payment_orders
     WHERE ${paidChannels} AND status = 'succeeded' AND paid_at >= ? AND paid_at < ? GROUP BY stamp`, [from, end]);
  for (const row of cash) data[index(row.stamp)].cents = Number(row.cents);
  return data;
}

async function channelOverview({ start, end }: Range) {
  const channels = await rows<{ id: string; name: string; kind: 'image' | 'video'; enabled: number }>(
    "SELECT id, name, enabled, 'image' AS kind FROM image_channels UNION ALL SELECT id, name, enabled, 'video' AS kind FROM video_channels");
  if (!channels.length) return [];
  const path = "JSON_EXTRACT(g.params, '$.videoChannelId')";
  const videoId = process.env.DB_TYPE === 'mysql' ? `JSON_UNQUOTE(${path})` : path;
  // Only count recorded routes. Model settings may have changed since submission.
  const usage = await rows<{
    kind: string; route_id: string; total: number; success: number; finished: number; average: number | null;
  }>(`SELECT CASE WHEN g.type LIKE '%-image' THEN 'image' ELSE 'video' END AS kind,
       CASE WHEN g.type LIKE '%-image' THEN j.channel_id
            WHEN JSON_VALID(g.params) THEN ${videoId} END AS route_id,
       COUNT(*) AS total, COUNT(CASE WHEN g.status = 'completed' THEN 1 END) AS success,
       COUNT(CASE WHEN g.status IN ('completed','failed') THEN 1 END) AS finished,
       AVG(CASE WHEN g.status = 'completed' AND g.updated_at > g.created_at THEN g.updated_at - g.created_at END) AS average
     FROM generations g LEFT JOIN generation_jobs j ON g.id = j.generation_id
     WHERE g.created_at >= ? AND g.created_at < ? AND (g.type LIKE '%-image' OR g.type LIKE '%-video')
     GROUP BY kind, route_id`, [start, end]);
  const byId = new Map(usage.map(r => [r.kind + r.route_id, r]));
  return channels.map(c => {
    const row = byId.get(c.kind + c.id);
    return {
      ...c, enabled: Boolean(Number(c.enabled)), total: Number(row?.total ?? 0),
      rate: row && Number(row.finished) ? Number(row.success) / Number(row.finished) : null,
      average: row?.average == null ? null : Number(row.average),
    };
  }).sort((a, b) => b.total - a.total || Number(b.enabled) - Number(a.enabled));
}

export async function getAdminOverview(range: Range, admin: boolean) {
  await initializeDatabase();
  const daily = await dailyOverview(range);
  const orders = await rows<{
    id: string; name: string; cents: number; status: PaymentOrderStatus; method: string; paid: number;
  }>(`SELECT p.id, COALESCE(u.name, '') AS name, p.status, p.paid_at AS paid,
      CASE WHEN p.status = 'succeeded' THEN p.paid_amount_cents ELSE p.amount_cents END AS cents,
      CASE WHEN p.provider = 'alipay' THEN 'alipay_official' ELSE p.payment_type END AS method
    FROM payment_orders p LEFT JOIN users u ON p.user_id = u.id
    WHERE ${paidChannels} AND COALESCE(NULLIF(p.paid_at, 0),p.created_at) >= ?
      AND COALESCE(NULLIF(p.paid_at, 0),p.created_at) < ?
    ORDER BY COALESCE(NULLIF(p.paid_at, 0),p.created_at) DESC, p.id DESC LIMIT 5`, [range.start, range.end]);
  return {
    days: range.days, last: range.last, daily,
    orders: orders.map(row => ({ ...row, cents: Number(row.cents), paid: Number(row.paid) })),
    channels: admin ? await channelOverview(range) : [],
    live: admin ? await liveOverview() : null,
  };
}

export type Overview = Awaited<ReturnType<typeof getAdminOverview>>;
export type DayStat = Overview['daily'][number];
export type LiveStat = NonNullable<Overview['live']>;
