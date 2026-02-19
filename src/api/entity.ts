import { Env, Entity, Relationship } from '../types';
import { getEntityById, getEntityByName, updateEntity, archiveEntity } from '../db/entities';
import { getRelationshipsByEntity } from '../db/relationships';
import { logEvent } from '../db/events';

export async function handleGetEntity(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  // /entity/:nameOrId
  const nameOrId = decodeURIComponent(parts[1]);

  // Try by ID first, then by name
  let entity = await getEntityById(env.DB, nameOrId);
  if (!entity) {
    entity = await getEntityByName(env.DB, nameOrId);
  }

  if (!entity) {
    return Response.json({ success: false, error: 'Entity not found' }, { status: 404 });
  }

  const relationships = await getRelationshipsByEntity(env.DB, entity.id);

  // Enrich relationships with entity names
  const enriched = await enrichRelationships(env.DB, relationships);

  await logEvent(env.DB, {
    type: 'retrieval',
    detail: { entity_id: entity.id, entity_name: entity.name },
  });

  return Response.json({
    success: true,
    data: {
      entity,
      relationships: enriched,
    },
  });
}

export async function handleGetSubgraph(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  // /entity/:id/subgraph
  const entityId = decodeURIComponent(parts[1]);
  const depth = parseInt(url.searchParams.get('depth') || '2', 10);

  const rootEntity = await getEntityById(env.DB, entityId);
  if (!rootEntity) {
    return Response.json({ success: false, error: 'Entity not found' }, { status: 404 });
  }

  // BFS to collect subgraph
  const visited = new Set<string>();
  const entities: Entity[] = [];
  const allRelationships: Relationship[] = [];
  const queue: { id: string; currentDepth: number }[] = [{ id: entityId, currentDepth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.id)) continue;
    visited.add(current.id);

    const entity = current.id === entityId ? rootEntity : await getEntityById(env.DB, current.id);
    if (!entity || entity.archived) continue;
    entities.push(entity);

    if (current.currentDepth < depth) {
      const rels = await getRelationshipsByEntity(env.DB, current.id);
      for (const rel of rels) {
        if (!allRelationships.find((r) => r.id === rel.id)) {
          allRelationships.push(rel);
        }
        const neighborId = rel.source_id === current.id ? rel.target_id : rel.source_id;
        if (!visited.has(neighborId)) {
          queue.push({ id: neighborId, currentDepth: current.currentDepth + 1 });
        }
      }
    }
  }

  return Response.json({
    success: true,
    data: { entities, relationships: allRelationships },
  });
}

export async function handleUpdateEntity(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const entityId = decodeURIComponent(parts[1]);

  const body = await request.json<Partial<Pick<Entity, 'name' | 'type' | 'description' | 'confidence'>>>();

  const entity = await updateEntity(env.DB, entityId, body);
  if (!entity) {
    return Response.json({ success: false, error: 'Entity not found' }, { status: 404 });
  }

  return Response.json({ success: true, data: entity });
}

export async function handleDeleteEntity(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const entityId = decodeURIComponent(parts[1]);

  const archived = await archiveEntity(env.DB, entityId);
  if (!archived) {
    return Response.json({ success: false, error: 'Entity not found' }, { status: 404 });
  }

  await logEvent(env.DB, {
    type: 'maintenance',
    detail: { action: 'archive', entity_id: entityId },
  });

  return Response.json({ success: true, data: { archived: true } });
}

async function enrichRelationships(
  db: D1Database,
  relationships: Relationship[]
): Promise<(Relationship & { source_name?: string; target_name?: string })[]> {
  const enriched = [];
  for (const rel of relationships) {
    const source = await db
      .prepare('SELECT name FROM entities WHERE id = ?')
      .bind(rel.source_id)
      .first<{ name: string }>();
    const target = await db
      .prepare('SELECT name FROM entities WHERE id = ?')
      .bind(rel.target_id)
      .first<{ name: string }>();

    enriched.push({
      ...rel,
      source_name: source?.name,
      target_name: target?.name,
    });
  }
  return enriched;
}
