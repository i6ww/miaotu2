import type { DatabaseAdapter, SchemaConnection } from './db-adapter';

export type Migration = {
  version: string;
  apply: (db: SchemaConnection) => Promise<void>;
};

async function appliedVersions(db: SchemaConnection) {
  try {
    const [rows] = await db.execute('SELECT version FROM studio_schema_migrations');
    return new Set((rows as { version: string }[]).map(row => row.version));
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    if (code === 'ER_NO_SUCH_TABLE' || (code === 'SQLITE_ERROR' && message?.includes('no such table: studio_schema_migrations'))) {
      return new Set<string>();
    }
    throw error;
  }
}

export async function migrate(db: DatabaseAdapter, steps: Migration[]) {
  const known = await appliedVersions(db);
  if (steps.every(step => known.has(step.version))) return;
  await db.withMigrationLock(async connection => {
    await connection.execute(`CREATE TABLE IF NOT EXISTS studio_schema_migrations (
      version VARCHAR(96) PRIMARY KEY, applied_at BIGINT NOT NULL
    )`);
    const applied = await appliedVersions(connection);
    for (const step of steps) {
      if (applied.has(step.version)) continue;
      const started = Date.now();
      await step.apply(connection);
      await connection.execute('INSERT INTO studio_schema_migrations (version, applied_at) VALUES (?, ?)', [
        step.version, Date.now(),
      ]);
      // eslint-disable-next-line no-console
      console.info('[DB] Applied migration', step.version, Date.now() - started, 'ms');
    }
  });
}

export async function ensureColumns(db: SchemaConnection, mysql: boolean, table: string, definitions: string[]) {
  const [rows] = await db.execute(mysql
    ? 'SELECT COLUMN_NAME AS name, COLUMN_TYPE AS kind FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?'
    : 'SELECT name, type AS kind FROM pragma_table_info(?)', [table]);
  const columns = new Map((rows as { name: string; kind: string }[]).map(row => [row.name.toLowerCase(), row.kind]));
  const missing = definitions.filter(def => !columns.has(def.split(' ')[0]));
  if (mysql && missing.length) {
    await db.execute('ALTER TABLE ' + table + ' ' + missing.map(def => 'ADD COLUMN ' + def).join(', '));
  } else {
    for (const def of missing) await db.execute('ALTER TABLE ' + table + ' ADD COLUMN ' + def);
  }
  return columns;
}

// Never narrow custom schemas or reorder existing enum values.
export async function extendEnum(db: SchemaConnection, table: string, name: string, kind: string | undefined,
  required: string[], suffix: string) {
  if (!kind?.startsWith('enum(')) return;
  const missing = required.filter(value => !kind.includes("'" + value + "'"));
  if (!missing.length) return;
  const type = kind.slice(0, -1) + missing.map(value => ",'" + value + "'").join('') + ')';
  await db.execute(`ALTER TABLE ${table} MODIFY COLUMN ${name} ${type} ${suffix}`);
}

type Index = { name: string; columns: string; unique?: boolean; where?: string };

export async function ensureIndexes(db: SchemaConnection, mysql: boolean, table: string, indexes: Index[]) {
  const [rows] = await db.execute(mysql
    ? `SELECT INDEX_NAME AS name, NON_UNIQUE AS non_unique,
         GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ',') AS cols
       FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
       GROUP BY INDEX_NAME, NON_UNIQUE HAVING COUNT(SUB_PART) = 0`
    : `SELECT name, 1 - "unique" AS non_unique,
         (SELECT group_concat(name, ',') FROM pragma_index_info(i.name)) AS cols,
         partial FROM pragma_index_list(?) i`, [table]);
  const existing = rows as { name: string; non_unique: number; cols: string; partial?: number }[];
  const missing = indexes.filter(index => {
    const found = existing.some(row => {
      const cols = row.cols?.toLowerCase();
      if (row.partial) return index.where && row.name === index.name && cols === index.columns;
      if (index.unique) return !Number(row.non_unique) && cols === index.columns;
      if (index.where) return false;
      return cols === index.columns || cols?.startsWith(index.columns + ',');
    });
    if (!found && existing.some(row => row.name === index.name)) {
      throw new Error('Incompatible existing index: ' + table + '.' + index.name);
    }
    return !found;
  });
  if (!missing.length) return;
  if (mysql) {
    const clauses = missing.map(index =>
      `ADD ${index.unique ? 'UNIQUE ' : ''}INDEX ${index.name} (${index.columns})`);
    // Do not silently fall back to copying or write-locking a live table.
    await db.execute(`ALTER TABLE ${table} ${clauses.join(', ')}, ALGORITHM=INPLACE, LOCK=NONE`);
    return;
  }
  for (const index of missing) {
    const filter = index.where ? ' WHERE ' + index.where : '';
    await db.execute(`CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX ${index.name} ON ${table} (${index.columns})${filter}`);
  }
}

export async function addQueryIndexes(db: SchemaConnection, mysql: boolean) {
  await ensureIndexes(db, mysql, 'generations', [
    // InnoDB secondary indexes include the primary key. SQLite needs it explicitly for history pages.
    { name: 'idx_gen_user_date', columns: mysql
      ? 'user_id,created_at,type,status,updated_at' : 'user_id,created_at,type,status,updated_at,id' },
    { name: 'idx_gen_status_type', columns: 'status,type' },
    mysql ? { name: 'idx_gen_user_status_date', columns: 'user_id,status,created_at' }
      : { name: 'idx_gen_active_user_date', columns: 'user_id,created_at', where: "status IN ('pending','processing')" },
    { name: 'idx_gen_type_date', columns: 'type,created_at' },
    { name: 'idx_gen_date', columns: 'created_at' },
  ]);
  await ensureIndexes(db, mysql, 'generation_jobs', [
    { name: 'idx_job_state_expiry_date', columns: 'status,locked_until,created_at' },
  ]);
  await ensureIndexes(db, mysql, 'character_cards', [
    { name: 'idx_cards_user_date', columns: 'user_id,created_at' },
  ]);
  await ensureIndexes(db, mysql, 'payment_orders', [
    { name: 'idx_payment_provider_trade', columns: 'provider,provider_trade_no' },
  ]);
}
