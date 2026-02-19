import { Env } from '../types';
import { logEvent } from '../db/events';
import { getOrphanedRelationships } from '../db/relationships';

interface JanitorReport {
  orphaned_entities_archived: number;
  duplicates_merged: number;
  broken_relationships_removed: number;
}

export async function runJanitor(env: Env): Promise<JanitorReport> {
  const report: JanitorReport = {
    orphaned_entities_archived: 0,
    duplicates_merged: 0,
    broken_relationships_removed: 0,
  };

  // 1. Find and archive orphaned entities (no relationships, not accessed in 30+ days)
  const orphans = await env.DB
    .prepare(
      `SELECT e.id FROM entities e
       LEFT JOIN relationships r1 ON e.id = r1.source_id
       LEFT JOIN relationships r2 ON e.id = r2.target_id
       WHERE e.archived = 0
         AND r1.id IS NULL AND r2.id IS NULL
         AND e.accessed_at < datetime('now', '-30 days')`
    )
    .all<{ id: string }>();

  for (const orphan of orphans.results) {
    await env.DB
      .prepare("UPDATE entities SET archived = 1, updated_at = datetime('now') WHERE id = ?")
      .bind(orphan.id)
      .run();
    report.orphaned_entities_archived++;
  }

  // 2. Merge duplicate entities (same name + type, different IDs)
  const duplicates = await env.DB
    .prepare(
      `SELECT name, type, GROUP_CONCAT(id) as ids, COUNT(*) as cnt
       FROM entities WHERE archived = 0
       GROUP BY name, type HAVING cnt > 1`
    )
    .all<{ name: string; type: string; ids: string; cnt: number }>();

  for (const dup of duplicates.results) {
    const ids = dup.ids.split(',');
    const keepId = ids[0]; // Keep the first one
    const mergeIds = ids.slice(1);

    for (const mergeId of mergeIds) {
      // Repoint relationships to the kept entity
      await env.DB
        .prepare('UPDATE OR IGNORE relationships SET source_id = ? WHERE source_id = ?')
        .bind(keepId, mergeId)
        .run();
      await env.DB
        .prepare('UPDATE OR IGNORE relationships SET target_id = ? WHERE target_id = ?')
        .bind(keepId, mergeId)
        .run();

      // Archive the duplicate
      await env.DB
        .prepare("UPDATE entities SET archived = 1, updated_at = datetime('now') WHERE id = ?")
        .bind(mergeId)
        .run();

      report.duplicates_merged++;
    }
  }

  // 3. Remove broken relationships (pointing to nonexistent/archived entities)
  const broken = await getOrphanedRelationships(env.DB);
  for (const rel of broken) {
    await env.DB.prepare('DELETE FROM relationships WHERE id = ?').bind(rel.id).run();
    report.broken_relationships_removed++;
  }

  // Also remove relationships pointing to archived entities
  const archivedRels = await env.DB
    .prepare(
      `SELECT r.id FROM relationships r
       JOIN entities e1 ON r.source_id = e1.id
       JOIN entities e2 ON r.target_id = e2.id
       WHERE e1.archived = 1 OR e2.archived = 1`
    )
    .all<{ id: string }>();

  for (const rel of archivedRels.results) {
    await env.DB.prepare('DELETE FROM relationships WHERE id = ?').bind(rel.id).run();
    report.broken_relationships_removed++;
  }

  // Log the janitor run
  await logEvent(env.DB, {
    type: 'maintenance',
    detail: { action: 'janitor', ...report },
  });

  return report;
}
