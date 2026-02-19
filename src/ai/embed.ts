const EMBEDDING_MODEL = '@cf/baai/bge-base-en-v1.5';
const EMBEDDING_DIM = 768;

export async function embedText(ai: Ai, text: string): Promise<Float32Array> {
  const result = await ai.run(EMBEDDING_MODEL, {
    text: [text],
  });

  const data = (result as { data: number[][] }).data;
  if (!data || !data[0]) {
    throw new Error('Embedding returned no data');
  }

  return new Float32Array(data[0]);
}

export async function embedTexts(ai: Ai, texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];

  // Workers AI allows batching
  const result = await ai.run(EMBEDDING_MODEL, {
    text: texts,
  });

  const data = (result as { data: number[][] }).data;
  if (!data) {
    throw new Error('Embedding returned no data');
  }

  return data.map((d) => new Float32Array(d));
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) return 0;

  return dotProduct / denominator;
}

export function vectorToBlob(vector: Float32Array): ArrayBuffer {
  return (vector.buffer as ArrayBuffer).slice(
    vector.byteOffset,
    vector.byteOffset + vector.byteLength
  );
}

export function blobToVector(blob: ArrayBuffer): Float32Array {
  return new Float32Array(blob);
}

export async function storeEmbedding(
  db: D1Database,
  entityId: string,
  vector: Float32Array
): Promise<void> {
  const blob = vectorToBlob(vector);
  await db
    .prepare(
      `INSERT INTO embeddings (entity_id, vector, model, created_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(entity_id)
       DO UPDATE SET vector = ?, model = ?, created_at = datetime('now')`
    )
    .bind(entityId, blob, EMBEDDING_MODEL, blob, EMBEDDING_MODEL)
    .run();
}

export async function getEmbedding(
  db: D1Database,
  entityId: string
): Promise<Float32Array | null> {
  const result = await db
    .prepare('SELECT vector FROM embeddings WHERE entity_id = ?')
    .bind(entityId)
    .first<{ vector: ArrayBuffer }>();

  if (!result) return null;
  return blobToVector(result.vector);
}

export async function getAllEmbeddings(
  db: D1Database
): Promise<{ entity_id: string; vector: Float32Array }[]> {
  const result = await db
    .prepare('SELECT entity_id, vector FROM embeddings')
    .all<{ entity_id: string; vector: ArrayBuffer }>();

  return result.results.map((row) => ({
    entity_id: row.entity_id,
    vector: blobToVector(row.vector),
  }));
}

export { EMBEDDING_MODEL, EMBEDDING_DIM };
