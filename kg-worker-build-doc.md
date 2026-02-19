# kg-worker — Personal Knowledge Graph

## Build Document for Claude Code Development Session

**Owner:** Dennis Lee
**Stack:** Cloudflare Worker + D1 + Workers AI + Cron Triggers
**Repo:** new standalone repo `kg-worker`
**Purpose:** Portable personal knowledge infrastructure. Provider-agnostic. Dennis owns the data.

---

## 1. What This Is

A single Cloudflare Worker that stores, retrieves, maintains, and visualizes a personal knowledge graph. It serves both an HTTP API (for any AI tool, CLI, or agent to read/write knowledge) and a web UI (for human exploration of the graph).

The knowledge graph is the authoritative source of context for any AI conversation Dennis has — replacing provider-specific memory systems with infrastructure he controls.

---

## 2. Architecture

```
┌─────────────────────────────────────────────┐
│                 kg-worker                    │
│            (Cloudflare Worker)               │
│                                              │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐ │
│  │ HTTP API │  │  Web UI  │  │   Crons   │ │
│  └────┬─────┘  └────┬─────┘  └─────┬─────┘ │
│       │              │              │        │
│       └──────────┬───┘              │        │
│                  ▼                  ▼        │
│           ┌────────────┐    ┌────────────┐  │
│           │     D1     │    │ Workers AI │  │
│           │  (storage) │    │ (embed +   │  │
│           │            │    │  extract)  │  │
│           └────────────┘    └────────────┘  │
└─────────────────────────────────────────────┘

Consumers:
- Claude Code (curl from terminal)
- Claude CLI (via MCP wrapper or curl)
- Any LLM agent (HTTP API)
- Dennis (web UI in browser)
```

---

## 3. D1 Schema

```sql
-- Core entities: people, projects, concepts, tools, decisions, etc.
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,           -- person, project, concept, tool, decision, event
  description TEXT,
  confidence REAL DEFAULT 1.0,  -- 0.0 to 1.0, decays over time
  source TEXT,                  -- what created this: session ID, manual, import
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  accessed_at TEXT DEFAULT (datetime('now')),
  archived INTEGER DEFAULT 0
);

-- Typed relationships between entities
CREATE TABLE relationships (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES entities(id),
  target_id TEXT NOT NULL REFERENCES entities(id),
  relation TEXT NOT NULL,       -- uses, depends_on, contradicts, related_to, created_by, etc.
  weight REAL DEFAULT 1.0,      -- strength of connection
  context TEXT,                 -- why this relationship exists
  source TEXT,                  -- what created this relationship
  created_at TEXT DEFAULT (datetime('now')),
  validated_at TEXT,
  UNIQUE(source_id, target_id, relation)
);

-- Raw text fragments with source metadata
CREATE TABLE fragments (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  source_type TEXT NOT NULL,    -- conversation, braindump, session, import
  source_id TEXT,               -- conversation URI, session ID, etc.
  entity_ids TEXT,              -- JSON array of entity IDs extracted from this fragment
  created_at TEXT DEFAULT (datetime('now'))
);

-- Bolt-on metrics: observe system usage without interfering
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,           -- query, retrieval, ingestion, maintenance
  detail TEXT,                  -- JSON blob with event-specific data
  session_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Embedding vectors for semantic search (Workers AI)
CREATE TABLE embeddings (
  entity_id TEXT PRIMARY KEY REFERENCES entities(id),
  vector BLOB NOT NULL,         -- float32 array from Workers AI
  model TEXT NOT NULL,           -- which model generated this
  created_at TEXT DEFAULT (datetime('now'))
);

-- Indexes
CREATE INDEX idx_entities_name ON entities(name);
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_entities_archived ON entities(archived);
CREATE INDEX idx_relationships_source ON relationships(source_id);
CREATE INDEX idx_relationships_target ON relationships(target_id);
CREATE INDEX idx_relationships_relation ON relationships(relation);
CREATE INDEX idx_fragments_source_type ON fragments(source_type);
CREATE INDEX idx_events_type ON events(type);
CREATE INDEX idx_events_created ON events(created_at);
```

---

## 4. API Endpoints

All endpoints require `Authorization: Bearer <secret>` header.
All responses are JSON unless noted.

### Ingestion

**POST /ingest**
Raw text in. Workers AI extracts entities and relationships. Writes to D1.
```json
{
  "content": "Discovered that ElevenLabs requires 200ms chunk intervals for stable streaming",
  "source_type": "session",
  "source_id": "claude-code-session-xyz"
}
```
Returns: extracted entities and relationships that were created.

**POST /knowledge**
Structured write. Caller already knows the entity/relation format.
```json
{
  "entities": [
    { "name": "ElevenLabs", "type": "tool", "description": "Voice synthesis API" }
  ],
  "relationships": [
    { "source": "ElevenLabs", "target": "200ms chunk interval", "relation": "requires", "context": "for stable streaming" }
  ],
  "source": "claude-code-session-xyz"
}
```

**POST /knowledge/batch**
Array of structured writes. For end-of-session dumps.

**POST /fragment**
Store a raw text fragment with metadata. No extraction — just archival.
```json
{
  "content": "full text of a conversation or braindump",
  "source_type": "conversation",
  "source_id": "https://claude.ai/chat/abc123"
}
```

### Retrieval

**GET /query?q=deepgram+websocket+timeout**
Keyword search across entities, relationships, and fragments. Returns ranked results.
Optional params: `?type=concept&limit=20`

**GET /query?q=deepgram+websocket&semantic=true**
Semantic search using Workers AI embeddings. Falls back to keyword if embeddings unavailable.

**GET /entity/:name**
Everything known about a named entity — its properties and all connected relationships.

**GET /entity/:id/subgraph?depth=2**
Entity plus everything connected within N hops.

**GET /graph**
Full graph export. JSON format: `{ entities: [...], relationships: [...] }`.
Optional param: `?format=dot` for Graphviz DOT format.

**GET /clusters**
Entities grouped by embedding similarity. Returns cluster labels and members.

**GET /stats**
Graph overview: entity count by type, relationship count by type, fragment count, last activity.

### Metrics (fire-and-forget)

**POST /event**
```json
{
  "type": "retrieval",
  "detail": { "query": "elevenlabs chunking", "results_returned": 2, "was_useful": true },
  "session_id": "claude-code-session-xyz"
}
```
Returns 202 immediately. Never blocks.

### Management

**DELETE /entity/:id**
Archives an entity (soft delete). Relationships preserved but inactive.

**PUT /entity/:id**
Update entity properties.

**POST /maintenance/run**
Manually trigger the janitor. Returns report of what was cleaned.

### Web UI

**GET /**
Dashboard. Served as HTML from the Worker. Shows:
- Graph stats (entity counts, relationship counts, recent activity)
- Search bar (keyword + semantic toggle)
- Entity browser (filterable by type)
- Relationship explorer
- Cluster visualization
- Recent ingestion log

**GET /view/entity/:id**
Detail page for a single entity with all its connections.

**GET /view/graph**
Interactive graph visualization. D3 force-directed or similar.
Start simple — list view first, visualization as the data demands it.

---

## 5. Cron Jobs

Defined in `wrangler.toml`:

```toml
[triggers]
crons = ["0 * * * *", "0 4 * * *", "0 3 * * *"]
```

### Janitor (hourly)
- Find orphaned entities (no relationships, no recent access)
- Merge duplicate entities (same name + type, different IDs)
- Remove broken relationships (pointing to nonexistent entities)
- Log all actions to events table

### Confidence Decay (daily, 4am UTC)
- Reduce confidence by 0.01 for entities not accessed in 7+ days
- Flag entities below 0.3 confidence for review (visible in dashboard)
- Archive entities below 0.1 confidence
- Relationships inherit the lower confidence of their two endpoints

### Clustering (daily, 3am UTC)
- Re-embed any entities that changed since last run (Workers AI)
- Group entities by cosine similarity
- Store cluster assignments
- Flag new connections between previously unrelated clusters (these are the interesting discoveries)

---

## 6. Auth

Single shared secret stored as a Wrangler secret:

```bash
wrangler secret put KG_AUTH_SECRET
```

Every API request must include:
```
Authorization: Bearer <secret>
```

The web UI is also behind auth — either the same bearer token via a cookie/session, or a simple login page that sets a session cookie.

---

## 7. Workers AI Models

**Entity extraction from raw text:**
`@cf/meta/llama-3.1-8b-instruct` — free tier, extract entities and relationships from unstructured text.

**Embeddings for semantic search:**
`@cf/baai/bge-base-en-v1.5` — 768-dimension embeddings, free tier.

No external API calls. Everything runs at the edge on Cloudflare's infrastructure.

---

## 8. wrangler.toml

```toml
name = "kg-worker"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[[d1_databases]]
binding = "DB"
database_name = "kg-db"
database_id = "<created during bootstrap>"

[ai]
binding = "AI"

[triggers]
crons = ["0 * * * *", "0 4 * * *", "0 3 * * *"]

[vars]
ENVIRONMENT = "production"
```

---

## 9. Repo Structure

```
kg-worker/
├── wrangler.toml
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts              # Router: API + UI + cron dispatch
│   ├── auth.ts               # Bearer token validation
│   ├── db/
│   │   ├── schema.sql        # D1 table definitions
│   │   ├── entities.ts       # Entity CRUD
│   │   ├── relationships.ts  # Relationship CRUD
│   │   ├── fragments.ts      # Fragment storage
│   │   └── events.ts         # Event logging
│   ├── api/
│   │   ├── ingest.ts         # POST /ingest — raw text → entities
│   │   ├── knowledge.ts      # POST /knowledge — structured write
│   │   ├── query.ts          # GET /query — search
│   │   ├── entity.ts         # GET/PUT/DELETE /entity
│   │   └── graph.ts          # GET /graph, /clusters, /stats
│   ├── ai/
│   │   ├── extract.ts        # Workers AI entity extraction
│   │   └── embed.ts          # Workers AI embeddings
│   ├── crons/
│   │   ├── janitor.ts        # Hourly cleanup
│   │   ├── decay.ts          # Daily confidence decay
│   │   └── cluster.ts        # Daily re-clustering
│   └── ui/
│       ├── dashboard.ts      # GET / — main dashboard HTML
│       ├── entity-view.ts    # GET /view/entity/:id
│       ├── graph-view.ts     # GET /view/graph
│       └── assets.ts         # CSS, JS inlined or served
```

---

## 10. MCP Interface (Phase 2)

Wrap the HTTP API as an MCP server so any MCP-compatible client can use the knowledge graph as a native tool:

```bash
claude mcp add --scope user kg-worker -- npx -y kg-worker-mcp
```

Tools exposed:
- `kg_search` — query the graph
- `kg_write` — add knowledge
- `kg_ingest` — raw text ingestion
- `kg_entity` — get entity details

This makes the knowledge graph available to Claude CLI, Claude Code, or any future MCP-speaking agent without curl.

---

## 11. Bootstrap Sequence

Run these in order to get the Worker live and accepting data:

```bash
# 1. Create the repo
mkdir kg-worker && cd kg-worker
git init
npm init -y
npm install wrangler typescript @cloudflare/workers-types --save-dev

# 2. Create D1 database
wrangler d1 create kg-db
# Copy the database_id into wrangler.toml

# 3. Run schema
wrangler d1 execute kg-db --file=src/db/schema.sql

# 4. Set auth secret
wrangler secret put KG_AUTH_SECRET

# 5. Deploy
wrangler deploy

# 6. Verify
curl -H "Authorization: Bearer <secret>" https://kg-worker.<subdomain>.workers.dev/stats
```

---

## 12. What Success Looks Like

**Day 1:** Worker is live. Can write and read entities via API. Dashboard shows graph stats.

**Week 1:** Claude Code sessions are depositing knowledge at end of each session. Keyword search works. Dashboard shows growing graph.

**Week 2:** Semantic search working. Janitor running hourly. Confidence decay active. Dennis can see clusters forming in the dashboard.

**Month 1:** The graph has enough data to meaningfully accelerate new Claude Code sessions. New sessions pull relevant context before starting. The system observes its own usage patterns via the events table.

**Ongoing:** Any AI provider can read from and write to the graph. Dennis's knowledge is portable, transparent, and under his control.

---

*This document is the development artifact. Hand it to Claude Code to begin building.*
