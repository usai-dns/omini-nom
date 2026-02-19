import { Env } from '../types';
import { logEvent } from '../db/events';

interface DecayReport {
  entities_decayed: number;
  entities_flagged: number;
  entities_archived: number;
}

export async function runConfidenceDecay(env: Env): Promise<DecayReport> {
  const report: DecayReport = {
    entities_decayed: 0,
    entities_flagged: 0,
    entities_archived: 0,
  };

  // Reduce confidence by 0.01 for entities not accessed in 7+ days
  const decayResult = await env.DB
    .prepare(
      `UPDATE entities
       SET confidence = MAX(0.0, confidence - 0.01),
           updated_at = datetime('now')
       WHERE archived = 0
         AND accessed_at < datetime('now', '-7 days')
         AND confidence > 0.0`
    )
    .run();
  report.entities_decayed = decayResult.meta.changes;

  // Count entities flagged for review (below 0.3)
  const flagged = await env.DB
    .prepare(
      `SELECT COUNT(*) as count FROM entities
       WHERE archived = 0 AND confidence < 0.3 AND confidence > 0.1`
    )
    .first<{ count: number }>();
  report.entities_flagged = flagged?.count || 0;

  // Archive entities below 0.1 confidence
  const archiveResult = await env.DB
    .prepare(
      `UPDATE entities
       SET archived = 1, updated_at = datetime('now')
       WHERE archived = 0 AND confidence <= 0.1`
    )
    .run();
  report.entities_archived = archiveResult.meta.changes;

  // Log the decay run
  await logEvent(env.DB, {
    type: 'maintenance',
    detail: { action: 'confidence_decay', ...report },
  });

  return report;
}
