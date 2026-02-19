import { Env, Entity, Relationship } from '../types';
import { listEntities, getEntityStats } from '../db/entities';
import { getAllRelationships, getRelationshipStats } from '../db/relationships';
import { getFragmentCount } from '../db/fragments';
import { getEventStats, getRecentActivity } from '../db/events';
import { getAllEmbeddings, cosineSimilarity } from '../ai/embed';

export async function handleGraph(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const format = url.searchParams.get('format');

  const entities = await listEntities(env.DB, { limit: 10000 });
  const relationships = await getAllRelationships(env.DB);

  if (format === 'dot') {
    return new Response(toDot(entities, relationships), {
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return Response.json({
    success: true,
    data: { entities, relationships },
  });
}

export async function handleClusters(request: Request, env: Env): Promise<Response> {
  const allEmbeddings = await getAllEmbeddings(env.DB);

  if (allEmbeddings.length === 0) {
    return Response.json({
      success: true,
      data: { clusters: [], message: 'No embeddings available for clustering' },
    });
  }

  // Simple clustering: group by cosine similarity > threshold
  const threshold = 0.7;
  const assigned = new Set<string>();
  const clusters: { id: number; members: string[] }[] = [];
  let clusterId = 0;

  for (let i = 0; i < allEmbeddings.length; i++) {
    if (assigned.has(allEmbeddings[i].entity_id)) continue;

    const cluster: string[] = [allEmbeddings[i].entity_id];
    assigned.add(allEmbeddings[i].entity_id);

    for (let j = i + 1; j < allEmbeddings.length; j++) {
      if (assigned.has(allEmbeddings[j].entity_id)) continue;

      const sim = cosineSimilarity(allEmbeddings[i].vector, allEmbeddings[j].vector);
      if (sim >= threshold) {
        cluster.push(allEmbeddings[j].entity_id);
        assigned.add(allEmbeddings[j].entity_id);
      }
    }

    clusters.push({ id: clusterId++, members: cluster });
  }

  // Fetch entity names for each cluster
  const enrichedClusters = [];
  for (const cluster of clusters) {
    if (cluster.members.length < 2) continue; // Skip singletons
    const members = [];
    for (const entityId of cluster.members) {
      const entity = await env.DB
        .prepare('SELECT id, name, type FROM entities WHERE id = ?')
        .bind(entityId)
        .first<{ id: string; name: string; type: string }>();
      if (entity) members.push(entity);
    }
    enrichedClusters.push({ id: cluster.id, size: members.length, members });
  }

  return Response.json({
    success: true,
    data: { clusters: enrichedClusters },
  });
}

export async function handleStats(request: Request, env: Env): Promise<Response> {
  const [entityStats, relStats, fragmentCount, eventStats, recentActivity] = await Promise.all([
    getEntityStats(env.DB),
    getRelationshipStats(env.DB),
    getFragmentCount(env.DB),
    getEventStats(env.DB),
    getRecentActivity(env.DB, 5),
  ]);

  const totalEntities = Object.values(entityStats).reduce((a, b) => a + b, 0);
  const totalRelationships = Object.values(relStats).reduce((a, b) => a + b, 0);

  return Response.json({
    success: true,
    data: {
      entities: { total: totalEntities, by_type: entityStats },
      relationships: { total: totalRelationships, by_type: relStats },
      fragments: fragmentCount,
      events: eventStats,
      recent_activity: recentActivity,
    },
  });
}

function toDot(entities: Entity[], relationships: Relationship[]): string {
  const lines: string[] = ['digraph KnowledgeGraph {', '  rankdir=LR;', '  node [shape=box];', ''];

  const typeColors: Record<string, string> = {
    person: '#4CAF50',
    project: '#2196F3',
    concept: '#FF9800',
    tool: '#9C27B0',
    decision: '#F44336',
    event: '#00BCD4',
  };

  for (const entity of entities) {
    const color = typeColors[entity.type] || '#666666';
    const label = entity.name.replace(/"/g, '\\"');
    lines.push(`  "${entity.id}" [label="${label}" color="${color}" style=filled fillcolor="${color}20"];`);
  }

  lines.push('');

  for (const rel of relationships) {
    const label = rel.relation.replace(/"/g, '\\"');
    lines.push(`  "${rel.source_id}" -> "${rel.target_id}" [label="${label}"];`);
  }

  lines.push('}');
  return lines.join('\n');
}
