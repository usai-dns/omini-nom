import { Env } from '../types';
import { embedText, storeEmbedding, getAllEmbeddings, cosineSimilarity } from '../ai/embed';
import { logEvent } from '../db/events';

interface ClusterReport {
  entities_embedded: number;
  clusters_found: number;
  cross_cluster_connections: number;
}

export async function runClustering(env: Env): Promise<ClusterReport> {
  const report: ClusterReport = {
    entities_embedded: 0,
    clusters_found: 0,
    cross_cluster_connections: 0,
  };

  // 1. Re-embed entities that have changed since their last embedding
  const needsEmbedding = await env.DB
    .prepare(
      `SELECT e.id, e.name, e.type, e.description
       FROM entities e
       LEFT JOIN embeddings emb ON e.id = emb.entity_id
       WHERE e.archived = 0
         AND (emb.entity_id IS NULL OR e.updated_at > emb.created_at)`
    )
    .all<{ id: string; name: string; type: string; description: string | null }>();

  for (const entity of needsEmbedding.results) {
    try {
      const text = `${entity.name}: ${entity.description || entity.type}`;
      const vector = await embedText(env.AI, text);
      await storeEmbedding(env.DB, entity.id, vector);
      report.entities_embedded++;
    } catch (e) {
      console.error(`Failed to embed entity ${entity.name}:`, e);
    }
  }

  // 2. Cluster entities by cosine similarity
  const allEmbeddings = await getAllEmbeddings(env.DB);
  const threshold = 0.7;
  const assigned = new Set<string>();
  const clusters: Set<string>[] = [];

  for (let i = 0; i < allEmbeddings.length; i++) {
    if (assigned.has(allEmbeddings[i].entity_id)) continue;

    const cluster = new Set<string>([allEmbeddings[i].entity_id]);
    assigned.add(allEmbeddings[i].entity_id);

    for (let j = i + 1; j < allEmbeddings.length; j++) {
      if (assigned.has(allEmbeddings[j].entity_id)) continue;

      const sim = cosineSimilarity(allEmbeddings[i].vector, allEmbeddings[j].vector);
      if (sim >= threshold) {
        cluster.add(allEmbeddings[j].entity_id);
        assigned.add(allEmbeddings[j].entity_id);
      }
    }

    if (cluster.size >= 2) {
      clusters.push(cluster);
    }
  }

  report.clusters_found = clusters.length;

  // 3. Check for relationships that cross cluster boundaries
  if (clusters.length >= 2) {
    const clusterMap = new Map<string, number>();
    clusters.forEach((cluster, idx) => {
      for (const entityId of cluster) {
        clusterMap.set(entityId, idx);
      }
    });

    const relationships = await env.DB
      .prepare('SELECT source_id, target_id FROM relationships')
      .all<{ source_id: string; target_id: string }>();

    for (const rel of relationships.results) {
      const sourceCluster = clusterMap.get(rel.source_id);
      const targetCluster = clusterMap.get(rel.target_id);

      if (
        sourceCluster !== undefined &&
        targetCluster !== undefined &&
        sourceCluster !== targetCluster
      ) {
        report.cross_cluster_connections++;
      }
    }
  }

  await logEvent(env.DB, {
    type: 'maintenance',
    detail: { action: 'clustering', ...report },
  });

  return report;
}
