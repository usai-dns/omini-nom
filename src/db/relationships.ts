import { Relationship, RelationshipInput } from '../types';

export async function createRelationship(
  db: D1Database,
  sourceId: string,
  targetId: string,
  relation: string,
  context?: string,
  weight?: number,
  source?: string
): Promise<Relationship> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  // Upsert — if the exact triple exists, update context/weight
  await db
    .prepare(
      `INSERT INTO relationships (id, source_id, target_id, relation, weight, context, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(source_id, target_id, relation)
       DO UPDATE SET weight = ?, context = COALESCE(?, context), source = COALESCE(?, source)`
    )
    .bind(
      id, sourceId, targetId, relation,
      weight || 1.0, context || null, source || null, now,
      weight || 1.0, context || null, source || null
    )
    .run();

  return {
    id,
    source_id: sourceId,
    target_id: targetId,
    relation,
    weight: weight || 1.0,
    context: context || null,
    source: source || null,
    created_at: now,
    validated_at: null,
  };
}

export async function createRelationshipFromInput(
  db: D1Database,
  input: RelationshipInput,
  sourceEntityId: string,
  targetEntityId: string,
  source?: string
): Promise<Relationship> {
  return createRelationship(
    db,
    sourceEntityId,
    targetEntityId,
    input.relation,
    input.context,
    input.weight,
    source
  );
}

export async function getRelationshipsByEntity(
  db: D1Database,
  entityId: string
): Promise<Relationship[]> {
  const result = await db
    .prepare(
      `SELECT * FROM relationships
       WHERE source_id = ? OR target_id = ?
       ORDER BY weight DESC, created_at DESC`
    )
    .bind(entityId, entityId)
    .all<Relationship>();

  return result.results;
}

export async function getRelationshipsBySourceId(
  db: D1Database,
  sourceId: string
): Promise<Relationship[]> {
  const result = await db
    .prepare('SELECT * FROM relationships WHERE source_id = ? ORDER BY weight DESC')
    .bind(sourceId)
    .all<Relationship>();
  return result.results;
}

export async function deleteRelationship(db: D1Database, id: string): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM relationships WHERE id = ?')
    .bind(id)
    .run();
  return result.meta.changes > 0;
}

export async function deleteRelationshipsForEntity(db: D1Database, entityId: string): Promise<number> {
  const result = await db
    .prepare('DELETE FROM relationships WHERE source_id = ? OR target_id = ?')
    .bind(entityId, entityId)
    .run();
  return result.meta.changes;
}

export async function searchRelationships(
  db: D1Database,
  query: string,
  limit = 20
): Promise<Relationship[]> {
  const pattern = `%${query}%`;
  const result = await db
    .prepare(
      `SELECT * FROM relationships
       WHERE relation LIKE ? OR context LIKE ?
       ORDER BY weight DESC
       LIMIT ?`
    )
    .bind(pattern, pattern, limit)
    .all<Relationship>();
  return result.results;
}

export async function getRelationshipStats(db: D1Database): Promise<Record<string, number>> {
  const result = await db
    .prepare('SELECT relation, COUNT(*) as count FROM relationships GROUP BY relation')
    .all<{ relation: string; count: number }>();

  const stats: Record<string, number> = {};
  for (const row of result.results) {
    stats[row.relation] = row.count;
  }
  return stats;
}

export async function getOrphanedRelationships(db: D1Database): Promise<Relationship[]> {
  const result = await db
    .prepare(
      `SELECT r.* FROM relationships r
       LEFT JOIN entities e1 ON r.source_id = e1.id
       LEFT JOIN entities e2 ON r.target_id = e2.id
       WHERE e1.id IS NULL OR e2.id IS NULL`
    )
    .all<Relationship>();
  return result.results;
}

export async function getAllRelationships(db: D1Database): Promise<Relationship[]> {
  const result = await db
    .prepare('SELECT * FROM relationships ORDER BY created_at DESC')
    .all<Relationship>();
  return result.results;
}
