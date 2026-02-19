export interface Env {
  DB: D1Database;
  AI: Ai;
  KG_AUTH_SECRET: string;
  ENVIRONMENT: string;
  CLAUDE_SESSION_KEY?: string;
  CLAUDE_ORG_ID?: string;
}

export interface Entity {
  id: string;
  name: string;
  type: string;
  description: string | null;
  confidence: number;
  source: string | null;
  created_at: string;
  updated_at: string;
  accessed_at: string;
  archived: number;
}

export interface Relationship {
  id: string;
  source_id: string;
  target_id: string;
  relation: string;
  weight: number;
  context: string | null;
  source: string | null;
  created_at: string;
  validated_at: string | null;
}

export interface Fragment {
  id: string;
  content: string;
  source_type: string;
  source_id: string | null;
  entity_ids: string | null;
  created_at: string;
}

export interface EventRecord {
  id: string;
  type: string;
  detail: string | null;
  session_id: string | null;
  created_at: string;
}

export interface Embedding {
  entity_id: string;
  vector: ArrayBuffer;
  model: string;
  created_at: string;
}

export interface EntityInput {
  name: string;
  type: string;
  description?: string;
}

export interface RelationshipInput {
  source: string;
  target: string;
  relation: string;
  context?: string;
  weight?: number;
}

export interface KnowledgePayload {
  entities?: EntityInput[];
  relationships?: RelationshipInput[];
  source?: string;
}

export interface IngestPayload {
  content: string;
  source_type: string;
  source_id?: string;
}

export interface FragmentPayload {
  content: string;
  source_type: string;
  source_id?: string;
}

export interface EventPayload {
  type: string;
  detail?: Record<string, unknown>;
  session_id?: string;
}

export type JsonResponse = {
  success: boolean;
  data?: unknown;
  error?: string;
};
