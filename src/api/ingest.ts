import { Env, IngestPayload, FragmentPayload } from '../types';
import { extractEntities } from '../ai/extract';
import { embedText, storeEmbedding } from '../ai/embed';
import { findOrCreateEntity } from '../db/entities';
import { createRelationship } from '../db/relationships';
import { createFragment } from '../db/fragments';
import { logEvent } from '../db/events';

export async function handleIngest(request: Request, env: Env): Promise<Response> {
  const body = await request.json<IngestPayload>();

  if (!body.content) {
    return Response.json({ success: false, error: 'content is required' }, { status: 400 });
  }

  // Extract entities and relationships using AI
  const extracted = await extractEntities(env.AI, body.content);

  // Create entities in DB
  const createdEntities = [];
  const entityMap = new Map<string, string>(); // name -> id

  for (const entityInput of extracted.entities) {
    const entity = await findOrCreateEntity(env.DB, entityInput, body.source_id);
    createdEntities.push(entity);
    entityMap.set(entity.name, entity.id);

    // Generate and store embedding
    try {
      const text = `${entity.name}: ${entity.description || entity.type}`;
      const vector = await embedText(env.AI, text);
      await storeEmbedding(env.DB, entity.id, vector);
    } catch (e) {
      console.error(`Failed to embed entity ${entity.name}:`, e);
    }
  }

  // Create relationships
  const createdRelationships = [];
  for (const relInput of extracted.relationships) {
    const sourceId = entityMap.get(relInput.source);
    const targetId = entityMap.get(relInput.target);

    if (sourceId && targetId) {
      const rel = await createRelationship(
        env.DB,
        sourceId,
        targetId,
        relInput.relation,
        relInput.context,
        relInput.weight,
        body.source_id
      );
      createdRelationships.push(rel);
    }
  }

  // Store as fragment
  const entityIds = createdEntities.map((e) => e.id);
  await createFragment(
    env.DB,
    { content: body.content, source_type: body.source_type || 'session', source_id: body.source_id },
    entityIds
  );

  // Log event
  await logEvent(env.DB, {
    type: 'ingestion',
    detail: {
      entities_created: createdEntities.length,
      relationships_created: createdRelationships.length,
      source_type: body.source_type,
    },
    session_id: body.source_id,
  });

  return Response.json({
    success: true,
    data: {
      entities: createdEntities,
      relationships: createdRelationships,
    },
  });
}

export async function handleFragment(request: Request, env: Env): Promise<Response> {
  const body = await request.json<FragmentPayload>();

  if (!body.content || !body.source_type) {
    return Response.json(
      { success: false, error: 'content and source_type are required' },
      { status: 400 }
    );
  }

  const fragment = await createFragment(env.DB, body);

  await logEvent(env.DB, {
    type: 'ingestion',
    detail: { fragment_id: fragment.id, source_type: body.source_type },
  });

  return Response.json({ success: true, data: fragment });
}
