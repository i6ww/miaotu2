import { getDatabaseAdapter } from './db-adapter';
import { cachedSnapshot } from './cache';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initializeDatabase, getPendingGenerationCounts } from './db';
import type { PaymentOrderStatus } from '@/types';

const day = 86_400_000;
const offset = 8 * 3_600_000;
const media = "(type LIKE '%-image' OR type LIKE '%-video')";
const paidChannels = "provider IN ('easypay','zpay','alipay')";

async function rows<T>(sql: string, args: number[] = []) {
  const [data] = await getDatabaseAdapter().execute(sql, args);
  return data as T[];
}

export function overviewRange(date: string | null, days: number, now = Date.now()) {
  if (![1, 7, 30].includes(days)) return null;
  return statsRange(date, days, now);
}

export function statsRange(date: string | null, days: number, now = Date.now()) {
  if (!Number.isInteger(days) || days < 1 || days > 90) return null;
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

// A synchronous SQLite scan must not stall other requests. A separate process
// can also be stopped while the native driver is still inside a long read.
const runFile = promisify(execFile);
const sqliteRead = `
  const Database = require('better-sqlite3');
  const [file, sql, params] = process.argv.slice(1);
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    process.stdout.write(JSON.stringify(db.prepare(sql).all(...JSON.parse(params))));
  } finally {
    db.close();
  }
`;

type ReportOptions = { currentPointsOnly?: boolean; signal?: AbortSignal };
type GenerationDay = {
  stamp: number; images: number; videos: number; points: number;
  failed?: number; completed?: number; elapsed?: number; timed?: number;
};

async function reportGenerations(sql: string, params: number[], signal?: AbortSignal): Promise<GenerationDay[]> {
  const file = process.env.SQLITE_PATH || './data/sanhub.db';
  if (process.env.DB_TYPE?.toLowerCase() === 'mysql' || file === ':memory:') {
    return rows<GenerationDay>(sql, params);
  }
  const { stdout } = await runFile(process.execPath, ['-e', sqliteRead, '--', file, sql, JSON.stringify(params)], {
    signal, timeout: 20_000, windowsHide: true,
  });
  return JSON.parse(stdout);
}

async function dailyOverview({ end, days, start }: Range, report?: ReportOptions) {
  const detailed = !!report;
  const length = detailed ? days * 2 : Math.max(30, days * 2);
  const from = end - length * day;
  const data = Array.from({ length }, (_, i) => ({
    date: new Date(from + i * day + offset).toISOString().slice(0, 10),
    images: 0, videos: 0, failed: 0, completed: 0, elapsed: 0, timed: 0, users: 0, cents: 0, payers: 0, points: 0,
  }));
  // Integer buckets keep calendar boundaries independent of the database time zone.
  const bucket = (field: string) => `(${field} + ${offset}) - ((${field} + ${offset}) % ${day})`;
  const index = (value: number) => (Number(value) - offset - from) / day;
  const counts = `SELECT ${bucket('created_at')} AS stamp,
      COUNT(CASE WHEN type LIKE '%-image' THEN 1 END) AS images,
      COUNT(CASE WHEN type LIKE '%-video' THEN 1 END) AS videos`;
  const grouped = `FROM generations WHERE created_at >= ? AND created_at < ? AND ${media} GROUP BY stamp`;
  let daily: GenerationDay[];
  if (report && process.env.DB_TYPE?.toLowerCase() === 'mysql') {
    // Both periods use the same day boundaries. Keep payment and user queries live.
    const load = () => rows<GenerationDay>(`${counts}, SUM(cost) AS points ${grouped}`, [from, end]);
    daily = report.currentPointsOnly
      ? await cachedSnapshot(`admin:chart:generations:${from}:${end}`, 30, load)
      : await load();
  } else if (report) {
    // The comparison chart needs only counts. On SQLite, use the covering
    // (type, created_at) index without depending on a particular index name.
    const previous = `FROM generations WHERE type IN (SELECT DISTINCT type FROM generations WHERE ${media})
         AND created_at >= ? AND created_at < ? GROUP BY stamp`;
    const totals = `${counts}, SUM(cost) AS points ${grouped}`;
    daily = report.currentPointsOnly
      ? await reportGenerations(`${counts}, NULL AS points ${previous} UNION ALL ${totals}`,
          [from, start, start, end], report.signal)
      : await reportGenerations(totals, [from, end], report.signal);
  } else {
    daily = await rows<GenerationDay>(`${counts}, 0 AS points,
      COUNT(CASE WHEN status = 'failed' THEN 1 END) AS failed,
      COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
      SUM(CASE WHEN status = 'completed' AND updated_at > created_at THEN updated_at - created_at ELSE 0 END) AS elapsed,
      COUNT(CASE WHEN status = 'completed' AND updated_at > created_at THEN 1 END) AS timed
      ${grouped}`, [from, end]);
  }
  for (const row of daily) {
    const entry = data[index(row.stamp)];
    entry.points = Number(row.points || 0);
    for (const key of ['images', 'videos', 'failed', 'completed', 'elapsed', 'timed'] as const) entry[key] = Number(row[key] ?? 0);
  }
  const users = await rows<{ stamp: number; total: number }>(
    `SELECT ${bucket('created_at')} AS stamp, COUNT(*) AS total FROM users
     WHERE created_at >= ? AND created_at < ? GROUP BY stamp`, [from, end]);
  for (const row of users) data[index(row.stamp)].users = Number(row.total);
  const cash = await rows<{ stamp: number; cents: number; payers: number }>(
    `SELECT ${bucket('paid_at')} AS stamp, SUM(paid_amount_cents) AS cents,
       ${detailed ? 'COUNT(DISTINCT user_id)' : '0'} AS payers FROM payment_orders
     WHERE ${paidChannels} AND status = 'succeeded' AND paid_at >= ? AND paid_at < ? GROUP BY stamp`, [from, end]);
  for (const row of cash) {
    const entry = data[index(row.stamp)];
    entry.cents = Number(row.cents);
    entry.payers = Number(row.payers);
  }
  return data;
}

export async function getStatsReport(range: Range, options: ReportOptions = {}) {
  await initializeDatabase();
  const { start, end, days } = range;
  const daily = await dailyOverview(range, options);
  // Count each payer once per period, even across days and providers.
  const [people] = await rows<{ current_count: number; previous_count: number }>(
    `SELECT COUNT(DISTINCT CASE WHEN paid_at >= ? THEN user_id END) AS current_count,
            COUNT(DISTINCT CASE WHEN paid_at < ? THEN user_id END) AS previous_count
     FROM payment_orders WHERE ${paidChannels} AND status = 'succeeded' AND paid_at >= ? AND paid_at < ?`,
    [start, start, start - days * day, end]);
  const methods = await rows<{ provider: string; payment_type: string; cents: number; total: number }>(
    `SELECT provider, payment_type,
       SUM(CASE WHEN status = 'succeeded' AND paid_at >= ? THEN paid_amount_cents ELSE 0 END) AS cents,
       COUNT(CASE WHEN status = 'succeeded' AND paid_at >= ? THEN 1 END) AS total
     FROM payment_orders WHERE ${paidChannels} AND COALESCE(NULLIF(paid_at, 0), created_at) >= ?
       AND COALESCE(NULLIF(paid_at, 0), created_at) < ? GROUP BY provider, payment_type`, [start, start, start, end]);
  return {
    daily: daily.map(({ date, cents, users, payers, images, videos, points }, i) =>
      ({ date, cents, users, payers, images, videos, points: options.currentPointsOnly && i < days ? null : points, tasks: images + videos })),
    payers: Number(people.current_count), previousPayers: Number(people.previous_count),
    channels: methods.map(m => ({
      provider: m.provider, paymentType: m.payment_type, cents: Number(m.cents), total: Number(m.total),
    })).sort((a, b) => b.cents - a.cents || a.paymentType.localeCompare(b.paymentType)),
  };
}

export type StatsReport = Awaited<ReturnType<typeof getStatsReport>>;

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
