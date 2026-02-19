import { Entity, EntityInput } from '../types';

export async function createEntity(
  db: D1Database,
  input: EntityInput,
  source?: string
): Promise<Entity> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO entities (id, name, type, description, source, created_at, updated_at, accessed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, input.name, input.type, input.description || null, source || null, now, now, now)
    .run();

  return {
    id,
    name: input.name,
    type: input.type,
    description: input.description || null,
    confidence: 1.0,
    source: source || null,
    created_at: now,
    updated_at: now,
    accessed_at: now,
    archived: 0,
  };
}

export async function getEntityById(db: D1Database, id: string): Promise<Entity | null> {
  const result = await db.prepare('SELECT * FROM entities WHERE id = ?').bind(id).first<Entity>();
  if (result) {
    await db
      .prepare("UPDATE entities SET accessed_at = datetime('now') WHERE id = ?")
      .bind(id)
      .run();
  }
  return result;
}

export async function getEntityByName(db: D1Database, name: string): Promise<Entity | null> {
  const result = await db
    .prepare('SELECT * FROM entities WHERE name = ? AND archived = 0')
    .bind(name)
    .first<Entity>();
  if (result) {
    await db
      .prepare("UPDATE entities SET accessed_at = datetime('now') WHERE id = ?")
      .bind(result.id)
      .run();
  }
  return result;
}

export async function findOrCreateEntity(
  db: D1Database,
  input: EntityInput,
  source?: string
): Promise<Entity> {
  const existing = await db
    .prepare('SELECT * FROM entities WHERE name = ? AND type = ? AND archived = 0')
    .bind(input.name, input.type)
    .first<Entity>();

  if (existing) {
    // Update description if a new one is provided and existing is empty
    if (input.description && !existing.description) {
      await db
        .prepare("UPDATE entities SET description = ?, updated_at = datetime('now'), accessed_at = datetime('now') WHERE id = ?")
        .bind(input.description, existing.id)
        .run();
      existing.description = input.description;
    } else {
      await db
        .prepare("UPDATE entities SET accessed_at = datetime('now'), confidence = MIN(1.0, confidence + 0.1) WHERE id = ?")
        .bind(existing.id)
        .run();
    }
    return existing;
  }

  return createEntity(db, input, source);
}

export async function updateEntity(
  db: D1Database,
  id: string,
  updates: Partial<Pick<Entity, 'name' | 'type' | 'description' | 'confidence'>>
): Promise<Entity | null> {
  const fields: string[] = [];
  const values: unknown[] = [];

  if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
  if (updates.type !== undefined) { fields.push('type = ?'); values.push(updates.type); }
  if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
  if (updates.confidence !== undefined) { fields.push('confidence = ?'); values.push(updates.confidence); }

  if (fields.length === 0) return getEntityById(db, id);

  fields.push("updated_at = datetime('now')");
  values.push(id);

  await db
    .prepare(`UPDATE entities SET ${fields.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();

  return getEntityById(db, id);
}

export async function archiveEntity(db: D1Database, id: string): Promise<boolean> {
  const result = await db
    .prepare("UPDATE entities SET archived = 1, updated_at = datetime('now') WHERE id = ?")
    .bind(id)
    .run();
  return result.meta.changes > 0;
}

export async function listEntities(
  db: D1Database,
  options: { type?: string; archived?: boolean; limit?: number; offset?: number } = {}
): Promise<Entity[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (options.type) {
    conditions.push('type = ?');
    values.push(options.type);
  }
  conditions.push('archived = ?');
  values.push(options.archived ? 1 : 0);

  const limit = options.limit || 50;
  const offset = options.offset || 0;

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await db
    .prepare(`SELECT * FROM entities ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
    .bind(...values, limit, offset)
    .all<Entity>();

  return result.results;
}

export async function searchEntities(db: D1Database, query: string, limit = 20): Promise<Entity[]> {
  const pattern = `%${query}%`;
  const result = await db
    .prepare(
      `SELECT * FROM entities
       WHERE archived = 0 AND (name LIKE ? OR description LIKE ? OR type LIKE ?)
       ORDER BY confidence DESC, updated_at DESC
       LIMIT ?`
    )
    .bind(pattern, pattern, pattern, limit)
    .all<Entity>();

  return result.results;
}

export async function getEntityStats(db: D1Database): Promise<Record<string, number>> {
  const result = await db
    .prepare('SELECT type, COUNT(*) as count FROM entities WHERE archived = 0 GROUP BY type')
    .all<{ type: string; count: number }>();

  const stats: Record<string, number> = {};
  for (const row of result.results) {
    stats[row.type] = row.count;
  }
  return stats;
}
