import { Env, KnowledgePayload } from '../types';
import { findOrCreateEntity } from '../db/entities';
import { createRelationship } from '../db/relationships';
import { embedText, storeEmbedding } from '../ai/embed';
import { logEvent } from '../db/events';

export async function handleKnowledge(request: Request, env: Env): Promise<Response> {
  const body = await request.json<KnowledgePayload>();

  if (!body.entities?.length && !body.relationships?.length) {
    return Response.json(
      { success: false, error: 'At least one entity or relationship is required' },
      { status: 400 }
    );
  }

  const entityMap = new Map<string, string>(); // name -> id
  const createdEntities = [];

  // Create entities
  if (body.entities) {
    for (const input of body.entities) {
      const entity = await findOrCreateEntity(env.DB, input, body.source);
      createdEntities.push(entity);
      entityMap.set(entity.name, entity.id);

      // Embed
      try {
        const text = `${entity.name}: ${entity.description || entity.type}`;
        const vector = await embedText(env.AI, text);
        await storeEmbedding(env.DB, entity.id, vector);
      } catch (e) {
        console.error(`Failed to embed entity ${entity.name}:`, e);
      }
    }
  }

  // Create relationships
  const createdRelationships = [];
  if (body.relationships) {
    for (const rel of body.relationships) {
      // Look up entity IDs — first check our map, then query DB
      let sourceId = entityMap.get(rel.source);
      let targetId = entityMap.get(rel.target);

      if (!sourceId) {
        // Auto-create source entity if not found
        const entity = await findOrCreateEntity(
          env.DB,
          { name: rel.source, type: 'concept' },
          body.source
        );
        sourceId = entity.id;
        entityMap.set(rel.source, sourceId);
        createdEntities.push(entity);
      }

      if (!targetId) {
        // Auto-create target entity if not found
        const entity = await findOrCreateEntity(
          env.DB,
          { name: rel.target, type: 'concept' },
          body.source
        );
        targetId = entity.id;
        entityMap.set(rel.target, targetId);
        createdEntities.push(entity);
      }

      const relationship = await createRelationship(
        env.DB,
        sourceId,
        targetId,
        rel.relation,
        rel.context,
        rel.weight,
        body.source
      );
      createdRelationships.push(relationship);
    }
  }

  await logEvent(env.DB, {
    type: 'ingestion',
    detail: {
      method: 'structured',
      entities_created: createdEntities.length,
      relationships_created: createdRelationships.length,
    },
  });

  return Response.json({
    success: true,
    data: {
      entities: createdEntities,
      relationships: createdRelationships,
    },
  });
}

export async function handleKnowledgeBatch(request: Request, env: Env): Promise<Response> {
  const body = await request.json<KnowledgePayload[]>();

  if (!Array.isArray(body) || body.length === 0) {
    return Response.json(
      { success: false, error: 'Expected array of knowledge payloads' },
      { status: 400 }
    );
  }

  let totalEntities = 0;
  let totalRelationships = 0;

  for (const payload of body) {
    const entityMap = new Map<string, string>();

    if (payload.entities) {
      for (const input of payload.entities) {
        const entity = await findOrCreateEntity(env.DB, input, payload.source);
        entityMap.set(entity.name, entity.id);
        totalEntities++;
      }
    }

    if (payload.relationships) {
      for (const rel of payload.relationships) {
        let sourceId = entityMap.get(rel.source);
        let targetId = entityMap.get(rel.target);

        if (!sourceId) {
          const entity = await findOrCreateEntity(
            env.DB,
            { name: rel.source, type: 'concept' },
            payload.source
          );
          sourceId = entity.id;
          entityMap.set(rel.source, sourceId);
        }

        if (!targetId) {
          const entity = await findOrCreateEntity(
            env.DB,
            { name: rel.target, type: 'concept' },
            payload.source
          );
          targetId = entity.id;
          entityMap.set(rel.target, targetId);
        }

        await createRelationship(
          env.DB,
          sourceId,
          targetId,
          rel.relation,
          rel.context,
          rel.weight,
          payload.source
        );
        totalRelationships++;
      }
    }
  }

  await logEvent(env.DB, {
    type: 'ingestion',
    detail: {
      method: 'batch',
      batch_size: body.length,
      entities_created: totalEntities,
      relationships_created: totalRelationships,
    },
  });

  return Response.json({
    success: true,
    data: {
      batch_size: body.length,
      entities_processed: totalEntities,
      relationships_processed: totalRelationships,
    },
  });
}
