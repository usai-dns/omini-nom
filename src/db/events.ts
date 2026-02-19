import { EventRecord, EventPayload } from '../types';

export async function logEvent(
  db: D1Database,
  payload: EventPayload
): Promise<EventRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const detail = payload.detail ? JSON.stringify(payload.detail) : null;

  await db
    .prepare(
      `INSERT INTO events (id, type, detail, session_id, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(id, payload.type, detail, payload.session_id || null, now)
    .run();

  return {
    id,
    type: payload.type,
    detail,
    session_id: payload.session_id || null,
    created_at: now,
  };
}

export async function listEvents(
  db: D1Database,
  options: { type?: string; limit?: number } = {}
): Promise<EventRecord[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (options.type) {
    conditions.push('type = ?');
    values.push(options.type);
  }

  const limit = options.limit || 50;
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await db
    .prepare(`SELECT * FROM events ${where} ORDER BY created_at DESC LIMIT ?`)
    .bind(...values, limit)
    .all<EventRecord>();

  return result.results;
}

export async function getEventStats(db: D1Database): Promise<Record<string, number>> {
  const result = await db
    .prepare('SELECT type, COUNT(*) as count FROM events GROUP BY type')
    .all<{ type: string; count: number }>();

  const stats: Record<string, number> = {};
  for (const row of result.results) {
    stats[row.type] = row.count;
  }
  return stats;
}

export async function getRecentActivity(db: D1Database, limit = 10): Promise<EventRecord[]> {
  const result = await db
    .prepare('SELECT * FROM events ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all<EventRecord>();
  return result.results;
}
