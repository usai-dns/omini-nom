import { Env } from '../types';
import { extractEntities } from '../ai/extract';
import { embedText, storeEmbedding } from '../ai/embed';
import { findOrCreateEntity } from '../db/entities';
import { createRelationship } from '../db/relationships';
import { createFragment } from '../db/fragments';
import { logEvent } from '../db/events';

const CLAUDE_API = 'https://claude.ai/api';

interface ClaudeConversation {
  uuid: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface ClaudeMessage {
  uuid: string;
  sender: string;
  text: string;
  created_at: string;
}

interface ClaudeConversationFull {
  uuid: string;
  name: string;
  chat_messages: ClaudeMessage[];
}

interface SyncReport {
  conversations_checked: number;
  conversations_synced: number;
  entities_extracted: number;
  relationships_extracted: number;
  skipped_already_synced: number;
  errors: string[];
}

async function claudeFetch(path: string, sessionKey: string): Promise<Response> {
  return fetch(`${CLAUDE_API}${path}`, {
    headers: {
      'Cookie': `sessionKey=${sessionKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'kg-test-builder/0.1',
    },
  });
}

async function listConversations(
  orgId: string,
  sessionKey: string,
  limit = 50
): Promise<ClaudeConversation[]> {
  const resp = await claudeFetch(
    `/organizations/${orgId}/chat_conversations?limit=${limit}`,
    sessionKey
  );
  if (!resp.ok) {
    throw new Error(`Claude API list error: ${resp.status} ${await resp.text()}`);
  }
  return resp.json() as Promise<ClaudeConversation[]>;
}

async function getConversation(
  orgId: string,
  sessionKey: string,
  conversationId: string
): Promise<ClaudeConversationFull> {
  const resp = await claudeFetch(
    `/organizations/${orgId}/chat_conversations/${conversationId}`,
    sessionKey
  );
  if (!resp.ok) {
    throw new Error(`Claude API get error: ${resp.status} ${await resp.text()}`);
  }
  return resp.json() as Promise<ClaudeConversationFull>;
}

function formatConversation(conv: ClaudeConversationFull): string {
  const lines: string[] = [];
  lines.push(`# ${conv.name || 'Untitled Conversation'}`);
  lines.push('');

  for (const msg of conv.chat_messages) {
    const role = msg.sender === 'human' ? 'User' : 'Claude';
    lines.push(`**${role}:** ${msg.text}`);
    lines.push('');
  }

  return lines.join('\n');
}

async function isAlreadySynced(db: D1Database, conversationId: string): Promise<boolean> {
  const result = await db
    .prepare('SELECT 1 FROM fragments WHERE source_type = ? AND source_id = ? LIMIT 1')
    .bind('claude-web', conversationId)
    .first();
  return result !== null;
}

export async function runClaudeSync(env: Env): Promise<SyncReport> {
  const report: SyncReport = {
    conversations_checked: 0,
    conversations_synced: 0,
    entities_extracted: 0,
    relationships_extracted: 0,
    skipped_already_synced: 0,
    errors: [],
  };

  if (!env.CLAUDE_SESSION_KEY || !env.CLAUDE_ORG_ID) {
    report.errors.push('CLAUDE_SESSION_KEY and CLAUDE_ORG_ID are required');
    await logEvent(env.DB, {
      type: 'sync',
      detail: { action: 'claude_sync', ...report },
    });
    return report;
  }

  let conversations: ClaudeConversation[];
  try {
    conversations = await listConversations(env.CLAUDE_ORG_ID, env.CLAUDE_SESSION_KEY);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    report.errors.push(`Failed to list conversations: ${msg}`);
    await logEvent(env.DB, {
      type: 'sync',
      detail: { action: 'claude_sync', ...report },
    });
    return report;
  }

  report.conversations_checked = conversations.length;

  for (const conv of conversations) {
    try {
      // Skip if already ingested
      if (await isAlreadySynced(env.DB, conv.uuid)) {
        report.skipped_already_synced++;
        continue;
      }

      // Fetch full conversation
      const full = await getConversation(env.CLAUDE_ORG_ID, env.CLAUDE_SESSION_KEY, conv.uuid);

      // Skip empty conversations
      if (!full.chat_messages || full.chat_messages.length === 0) {
        continue;
      }

      // Format into readable text
      const text = formatConversation(full);

      // Extract entities and relationships via AI
      const extracted = await extractEntities(env.AI, text);

      // Store entities
      const entityMap = new Map<string, string>();
      for (const entityInput of extracted.entities) {
        const entity = await findOrCreateEntity(env.DB, entityInput, conv.uuid);
        entityMap.set(entity.name, entity.id);
        report.entities_extracted++;

        try {
          const embedText_ = `${entity.name}: ${entity.description || entity.type}`;
          const vector = await embedText(env.AI, embedText_);
          await storeEmbedding(env.DB, entity.id, vector);
        } catch {
          // Embedding failures are non-fatal
        }
      }

      // Store relationships
      for (const relInput of extracted.relationships) {
        const sourceId = entityMap.get(relInput.source);
        const targetId = entityMap.get(relInput.target);
        if (sourceId && targetId) {
          await createRelationship(env.DB, sourceId, targetId, relInput.relation, relInput.context, relInput.weight, conv.uuid);
          report.relationships_extracted++;
        }
      }

      // Store fragment for dedup tracking
      const entityIds = [...entityMap.values()];
      await createFragment(
        env.DB,
        { content: text, source_type: 'claude-web', source_id: conv.uuid },
        entityIds
      );

      report.conversations_synced++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      report.errors.push(`Conversation ${conv.uuid}: ${msg}`);
    }
  }

  await logEvent(env.DB, {
    type: 'sync',
    detail: { action: 'claude_sync', ...report },
  });

  return report;
}
