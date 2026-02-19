import { Env, Entity } from '../types';
import { searchEntities } from '../db/entities';
import { searchRelationships } from '../db/relationships';
import { searchFragments } from '../db/fragments';
import { embedText, getAllEmbeddings, cosineSimilarity, blobToVector } from '../ai/embed';
import { logEvent } from '../db/events';

interface SearchResult {
  type: 'entity' | 'relationship' | 'fragment';
  score: number;
  data: unknown;
}

export async function handleQuery(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const q = url.searchParams.get('q');
  const semantic = url.searchParams.get('semantic') === 'true';
  const typeFilter = url.searchParams.get('type');
  const limit = parseInt(url.searchParams.get('limit') || '20', 10);

  if (!q) {
    return Response.json({ success: false, error: 'q parameter is required' }, { status: 400 });
  }

  let results: SearchResult[] = [];

  if (semantic) {
    // Semantic search via embeddings
    try {
      const queryVector = await embedText(env.AI, q);
      const allEmbeddings = await getAllEmbeddings(env.DB);

      // Score all entities by cosine similarity
      const scored: { entity_id: string; score: number }[] = [];
      for (const emb of allEmbeddings) {
        const score = cosineSimilarity(queryVector, emb.vector);
        scored.push({ entity_id: emb.entity_id, score });
      }

      // Sort by score descending
      scored.sort((a, b) => b.score - a.score);

      // Fetch top entities
      const topIds = scored.slice(0, limit);
      for (const item of topIds) {
        if (item.score < 0.3) continue; // threshold
        const entity = await env.DB
          .prepare('SELECT * FROM entities WHERE id = ? AND archived = 0')
          .bind(item.entity_id)
          .first<Entity>();

        if (entity && (!typeFilter || entity.type === typeFilter)) {
          results.push({
            type: 'entity',
            score: item.score,
            data: entity,
          });
        }
      }
    } catch (e) {
      console.error('Semantic search failed, falling back to keyword:', e);
      // Fall through to keyword search
      results = await keywordSearch(env.DB, q, typeFilter, limit);
    }
  } else {
    results = await keywordSearch(env.DB, q, typeFilter, limit);
  }

  await logEvent(env.DB, {
    type: 'query',
    detail: { query: q, semantic, results_count: results.length },
  });

  return Response.json({
    success: true,
    data: {
      query: q,
      semantic,
      count: results.length,
      results,
    },
  });
}

async function keywordSearch(
  db: D1Database,
  query: string,
  typeFilter: string | null,
  limit: number
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];

  // Search entities
  const entities = await searchEntities(db, query, limit);
  for (const entity of entities) {
    if (typeFilter && entity.type !== typeFilter) continue;
    results.push({ type: 'entity', score: entity.confidence, data: entity });
  }

  // Search relationships
  if (!typeFilter || typeFilter === 'relationship') {
    const relationships = await searchRelationships(db, query, limit);
    for (const rel of relationships) {
      results.push({ type: 'relationship', score: rel.weight, data: rel });
    }
  }

  // Search fragments
  if (!typeFilter || typeFilter === 'fragment') {
    const fragments = await searchFragments(db, query, limit);
    for (const frag of fragments) {
      results.push({ type: 'fragment', score: 0.5, data: frag });
    }
  }

  // Sort by score descending and limit
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}
