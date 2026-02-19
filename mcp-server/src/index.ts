#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const KG_URL = process.env.KG_URL || 'https://kg-test-builder.operator-2b9.workers.dev';
const KG_TOKEN = process.env.KG_TOKEN || '';

if (!KG_TOKEN) {
  console.error('KG_TOKEN environment variable is required');
  process.exit(1);
}

async function kgFetch(path: string, options: RequestInit = {}): Promise<unknown> {
  const url = `${KG_URL}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Authorization': `Bearer ${KG_TOKEN}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`KG API error ${response.status}: ${text}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return response.text();
}

const server = new McpServer({
  name: 'kg-test-builder',
  version: '0.1.0',
});

// ── kg_search: Query the knowledge graph ──
server.tool(
  'kg_search',
  'Search the knowledge graph by keyword or semantic similarity. Use this to find relevant context before starting work, or to check what is already known about a topic.',
  {
    query: z.string().describe('Search query — keywords or natural language question'),
    semantic: z.boolean().optional().default(false).describe('Use AI-powered semantic search instead of keyword matching'),
    type: z.string().optional().describe('Filter by entity type: person, project, concept, tool, decision, event'),
    limit: z.number().optional().default(10).describe('Max results to return'),
  },
  async ({ query, semantic, type, limit }) => {
    const params = new URLSearchParams({ q: query });
    if (semantic) params.set('semantic', 'true');
    if (type) params.set('type', type);
    if (limit) params.set('limit', String(limit));

    const result = await kgFetch(`/query?${params}`);
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

// ── kg_write: Add structured knowledge ──
server.tool(
  'kg_write',
  'Write structured knowledge to the graph. Use this when you learn something new during a conversation — a fact, a preference, a decision, a tool the user uses, a relationship between concepts. Always capture knowledge worth remembering.',
  {
    entities: z.array(z.object({
      name: z.string().describe('Entity name, normalized (proper case)'),
      type: z.enum(['person', 'project', 'concept', 'tool', 'decision', 'event']).describe('Entity type'),
      description: z.string().optional().describe('Brief description (under 100 chars)'),
    })).optional().describe('Entities to create or update'),
    relationships: z.array(z.object({
      source: z.string().describe('Source entity name'),
      target: z.string().describe('Target entity name'),
      relation: z.string().describe('Relationship type: uses, depends_on, contradicts, related_to, created_by, requires, part_of, implements, prefers, avoids'),
      context: z.string().optional().describe('Why this relationship exists'),
    })).optional().describe('Relationships between entities'),
    source: z.string().optional().describe('What created this knowledge — e.g. "claude-desktop-chat" or a session ID'),
  },
  async ({ entities, relationships, source }) => {
    const result = await kgFetch('/knowledge', {
      method: 'POST',
      body: JSON.stringify({ entities, relationships, source }),
    });
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

// ── kg_ingest: Raw text ingestion with AI extraction ──
server.tool(
  'kg_ingest',
  'Ingest raw text and let AI extract entities and relationships automatically. Use this for conversation summaries, braindumps, meeting notes, or any unstructured text worth remembering.',
  {
    content: z.string().describe('The raw text to ingest — conversation summary, braindump, notes, etc.'),
    source_type: z.enum(['conversation', 'braindump', 'session', 'import']).default('conversation').describe('What kind of content this is'),
    source_id: z.string().optional().describe('Source identifier — conversation URL, session ID, etc.'),
  },
  async ({ content, source_type, source_id }) => {
    const result = await kgFetch('/ingest', {
      method: 'POST',
      body: JSON.stringify({ content, source_type, source_id }),
    });
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

// ── kg_entity: Get details about a specific entity ──
server.tool(
  'kg_entity',
  'Get everything known about a specific entity — its properties and all connected relationships. Use this to deep-dive into a topic.',
  {
    name: z.string().describe('Entity name or ID to look up'),
  },
  async ({ name }) => {
    const result = await kgFetch(`/entity/${encodeURIComponent(name)}`);
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

// ── kg_stats: Get graph overview ──
server.tool(
  'kg_stats',
  'Get an overview of the knowledge graph — entity counts, relationship counts, recent activity. Useful to understand how much context is available.',
  {},
  async () => {
    const result = await kgFetch('/stats');
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

// ── kg_remember: Store a raw fragment for later ──
server.tool(
  'kg_remember',
  'Store a raw text fragment verbatim — no AI extraction, just archival. Use for full conversation transcripts, long documents, or anything you want to keep word-for-word.',
  {
    content: z.string().describe('The full text to store'),
    source_type: z.enum(['conversation', 'braindump', 'session', 'import']).default('conversation'),
    source_id: z.string().optional().describe('Source identifier'),
  },
  async ({ content, source_type, source_id }) => {
    const result = await kgFetch('/fragment', {
      method: 'POST',
      body: JSON.stringify({ content, source_type, source_id }),
    });
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('MCP server failed:', error);
  process.exit(1);
});
