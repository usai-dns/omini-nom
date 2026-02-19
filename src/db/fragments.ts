import { Fragment, FragmentPayload } from '../types';

export async function createFragment(
  db: D1Database,
  payload: FragmentPayload,
  entityIds?: string[]
): Promise<Fragment> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const entityIdsJson = entityIds ? JSON.stringify(entityIds) : null;

  await db
    .prepare(
      `INSERT INTO fragments (id, content, source_type, source_id, entity_ids, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(id, payload.content, payload.source_type, payload.source_id || null, entityIdsJson, now)
    .run();

  return {
    id,
    content: payload.content,
    source_type: payload.source_type,
    source_id: payload.source_id || null,
    entity_ids: entityIdsJson,
    created_at: now,
  };
}

export async function getFragmentById(db: D1Database, id: string): Promise<Fragment | null> {
  return db.prepare('SELECT * FROM fragments WHERE id = ?').bind(id).first<Fragment>();
}

export async function listFragments(
  db: D1Database,
  options: { source_type?: string; limit?: number; offset?: number } = {}
): Promise<Fragment[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (options.source_type) {
    conditions.push('source_type = ?');
    values.push(options.source_type);
  }

  const limit = options.limit || 50;
  const offset = options.offset || 0;
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await db
    .prepare(`SELECT * FROM fragments ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .bind(...values, limit, offset)
    .all<Fragment>();

  return result.results;
}

export async function searchFragments(
  db: D1Database,
  query: string,
  limit = 20
): Promise<Fragment[]> {
  const pattern = `%${query}%`;
  const result = await db
    .prepare(
      `SELECT * FROM fragments WHERE content LIKE ? ORDER BY created_at DESC LIMIT ?`
    )
    .bind(pattern, limit)
    .all<Fragment>();
  return result.results;
}

export async function getFragmentCount(db: D1Database): Promise<number> {
  const result = await db
    .prepare('SELECT COUNT(*) as count FROM fragments')
    .first<{ count: number }>();
  return result?.count || 0;
}
