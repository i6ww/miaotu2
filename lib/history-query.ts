import type { DatabaseAdapter } from './db-adapter';
import type { Generation } from '@/types';

export type HistoryItem = Generation & { modelName?: string };
export type HistoryResult = { data: HistoryItem[]; total: number; active: number; failed: number; hasMore: boolean };

export async function queryLibrary(db: DatabaseAdapter, user: string, query: URLSearchParams, mysql: boolean) {
  const kind = query.get('kind');
  const status = query.get('status');
  const page = Math.max(1, Math.min(1_000_000, parseInt(query.get('page') || '1') || 1));
  const size = 24;
  const direction = query.get('sort') === 'oldest' ? 'ASC' : 'DESC';
  const search = query.get('q')?.trim().slice(0, 180);
  const since = Number(query.get('since'));
  const before = Number(query.get('before'));
  const values: (number | string)[] = [];
  const sources: string[] = [];
  const json = (key: string) => {
    const value = "JSON_EXTRACT(g.params, '$." + key + "')";
    return 'CASE WHEN JSON_VALID(g.params) THEN ' + (mysql ? 'JSON_UNQUOTE(' + value + ')' : value) + ' END';
  };

  const model = json('modelId');
  const modelJoins = `LEFT JOIN image_models im ON g.type LIKE '%-image' AND im.id = ${model}
      LEFT JOIN video_models vm ON g.type LIKE '%-video' AND vm.id = ${model}`;

  // Sort only identifiers and metadata. Fetch large media fields for one page below.
  if (kind !== 'character') {
    const typeFilter = kind === 'image' ? " AND g.type LIKE '%-image'" :
      kind === 'video' ? " AND g.type LIKE '%-video'" : " AND g.type NOT IN ('chat','character-card')";
    sources.push(`SELECT g.id, 0 AS is_card, COALESCE(g.status,'completed') AS state,
      CASE WHEN COALESCE(g.status,'completed') = 'completed' THEN COALESCE(NULLIF(g.updated_at,0),g.created_at)
        ELSE g.created_at END AS event_time,
      ${search ? 'COALESCE(im.name,vm.name)' : 'NULL'} AS model_name
      FROM generations g
      ${search ? modelJoins : ''}
      WHERE g.user_id = ?${typeFilter}${search ? ` AND (INSTR(LOWER(g.prompt),LOWER(?)) > 0
        OR INSTR(LOWER(COALESCE(im.name,vm.name,'')),LOWER(?)) > 0
        OR INSTR(LOWER(${json('model')}),LOWER(?)) > 0)` : ''}`);
    values.push(user);
    if (search) values.push(search, search, search);
  }
  if (kind === 'all' || kind === 'character' || !kind) {
    sources.push(`SELECT id, 1 AS is_card, status AS state,
      CASE WHEN status = 'completed' THEN COALESCE(NULLIF(updated_at,0),created_at) ELSE created_at END AS event_time,
      NULL AS model_name FROM character_cards WHERE user_id = ?${search ? ' AND INSTR(LOWER(character_name),LOWER(?)) > 0' : ''}`);
    values.push(user);
    if (search) values.push(search);
  }
  let from = ' FROM (' + sources.join(' UNION ALL ') + ') library WHERE 1=1';
  if (status === 'active') from += " AND state IN ('processing','pending')";
  if (status === 'failed') from += " AND state IN ('failed','cancelled')";
  if (status === 'completed') from += " AND state = 'completed'";
  if (Number.isSafeInteger(since) && since > 0) {
    from += ' AND event_time >= ?';
    values.push(since);
  }
  if (Number.isSafeInteger(before) && before > 0) {
    from += ' AND event_time < ?';
    values.push(before);
  }
  const [counts] = await db.execute(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN state IN ('processing','pending') THEN 1 ELSE 0 END) AS active_count,
    SUM(CASE WHEN is_card = 0 AND state IN ('failed','cancelled') THEN 1 ELSE 0 END) AS failed_count${from}`, values);
  const [count] = counts as { total: number; active_count: number; failed_count: number }[];
  const offset = (page - 1) * size;
  const pageSql = `SELECT id, is_card, model_name, event_time${from}
    ORDER BY event_time ${direction}, id ${direction}, is_card ASC LIMIT ${size} OFFSET ${offset}`;
  const hydrateModels = !search && kind !== 'character';
  const sql = hydrateModels
    ? `SELECT p.id, p.is_card, COALESCE(im.name,vm.name) AS model_name
       FROM (${pageSql}) p
       LEFT JOIN generations g ON p.is_card = 0 AND g.id = p.id AND g.user_id = ?
       ${modelJoins}
       ORDER BY p.event_time ${direction}, p.id ${direction}, p.is_card ASC`
    : pageSql;
  const [rows] = await db.execute(sql, hydrateModels ? [...values, user] : values);
  const keys = rows as { id: string; is_card: number; model_name?: string }[];
  return { keys, total: Number(count.total), failed: Number(count.failed_count), active: Number(count.active_count),
    hasMore: offset + size < Number(count.total) };
}
