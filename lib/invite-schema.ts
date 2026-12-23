import { ensureColumns, ensureIndexes } from './db-migrations';
import type { SchemaConnection } from './db-adapter';

export async function installInvitations(db: SchemaConnection) {
  const mysql = process.env.DB_TYPE?.toLowerCase() === 'mysql';
  await ensureColumns(db, mysql, 'system_config', ['invite_policy TEXT']);
  await db.execute(`CREATE TABLE IF NOT EXISTS invite_codes (
    id VARCHAR(36) PRIMARY KEY, code VARCHAR(20) UNIQUE NOT NULL, creator_id VARCHAR(36) NOT NULL,
    used_by VARCHAR(36), used_at BIGINT, bonus_points INT DEFAULT 0, creator_bonus INT DEFAULT 0,
    expires_at BIGINT, created_at BIGINT NOT NULL
  )`);
  await ensureIndexes(db, mysql, 'invite_codes', [
    { name: 'idx_invite_used_by', columns: 'used_by' },
    { name: 'idx_invite_creator', columns: 'creator_id' },
  ]);
  await db.execute(`CREATE TABLE IF NOT EXISTS user_invite_codes (
    user_id VARCHAR(36) PRIMARY KEY, code VARCHAR(8) NOT NULL UNIQUE, enabled INT NOT NULL DEFAULT 1,
    day_key INT DEFAULT 0, day_count INT DEFAULT 0, month_key INT DEFAULT 0, month_count INT DEFAULT 0
  )`);
  await db.execute(`CREATE TABLE IF NOT EXISTS invite_relations (
    invitee_id VARCHAR(36) PRIMARY KEY, inviter_id VARCHAR(36) NOT NULL, code VARCHAR(20) NOT NULL,
    source VARCHAR(12) NOT NULL, created_at BIGINT NOT NULL, qualified_at BIGINT,
    verified INT NOT NULL DEFAULT 0,
    trigger_name VARCHAR(16) NOT NULL DEFAULT 'none',
    inviter_points INT NOT NULL DEFAULT 0, first_paid_at BIGINT,
    CHECK (inviter_id <> invitee_id)
  )`);
  await ensureIndexes(db, mysql, 'invite_relations', [
    { name: 'idx_inviter_created', columns: 'inviter_id,created_at' },
    { name: 'idx_invite_created', columns: 'created_at' },
  ]);
  await db.execute(`CREATE TABLE IF NOT EXISTS invite_rewards (
    invitee_id VARCHAR(36) NOT NULL, recipient_id VARCHAR(36) NOT NULL,
    event_type VARCHAR(20) NOT NULL, event_id VARCHAR(64) NOT NULL,
    points BIGINT NOT NULL, created_at BIGINT NOT NULL,
    PRIMARY KEY (invitee_id, event_type, event_id)
  )`);
  await ensureIndexes(db, mysql, 'invite_rewards', [
    { name: 'idx_invite_recipient', columns: 'recipient_id,created_at' },
  ]);

  // Only import unambiguous, non-campaign links. Never replay old credits.
  await db.execute(`INSERT INTO invite_relations
    (invitee_id, inviter_id, code, source, created_at)
    SELECT h.used_by, h.creator_id, h.code, 'legacy', COALESCE(h.used_at, h.created_at)
    FROM invite_codes h
    JOIN (SELECT used_by, MAX(id) AS last_id FROM invite_codes WHERE used_by IS NOT NULL
      GROUP BY used_by HAVING COUNT(DISTINCT creator_id) = 1) x ON h.id = x.last_id
    JOIN users a ON a.id = h.creator_id AND a.role <> 'admin'
    JOIN users b ON b.id = h.used_by
    LEFT JOIN invite_relations r ON r.invitee_id = h.used_by
    WHERE h.creator_id <> h.used_by AND r.invitee_id IS NULL`);
}
