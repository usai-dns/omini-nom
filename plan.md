# Implementation Plan: kg-test-builder Worker

## Overview

Build the `kg-test-builder` Cloudflare Worker as specified in `kg-worker-build-doc.md`. This is a personal knowledge graph worker using D1 + Workers AI + Cron Triggers, deployed to the existing Cloudflare account (ID: `2b95a114649a7330554e287ada5bc56c`). The `CLOUDFLARE_API_TOKEN` is available in the environment.

**Worker name:** `kg-test-builder` (test deployment)
**D1 database name:** `kg-test-builder-db`

---

## Phase 1: Project Scaffold & Infrastructure

### Step 1: Initialize project
- Create `package.json` with dependencies: `wrangler`, `typescript`, `@cloudflare/workers-types`
- Create `tsconfig.json` targeting ES2022 with Cloudflare Workers types
- Run `npm install`

### Step 2: Create wrangler.toml
- Worker name: `kg-test-builder`
- Main: `src/index.ts`
- D1 binding: `DB` (database name `kg-test-builder-db`, ID filled after creation)
- AI binding: `AI`
- Cron triggers: `["0 * * * *", "0 4 * * *", "0 3 * * *"]`
- `ENVIRONMENT = "production"` var

### Step 3: Create D1 database
- Run `wrangler d1 create kg-test-builder-db`
- Update `wrangler.toml` with the returned database ID

### Step 4: Write and apply D1 schema
- Create `src/db/schema.sql` with all 5 tables (entities, relationships, fragments, events, embeddings) plus indexes
- Apply via `wrangler d1 execute kg-test-builder-db --file=src/db/schema.sql --remote`

---

## Phase 2: Core TypeScript Layer

### Step 5: Types & environment bindings (`src/types.ts`)
- Define `Env` interface with `DB: D1Database`, `AI: Ai`, `KG_AUTH_SECRET: string`, `ENVIRONMENT: string`
- Define entity, relationship, fragment, event, embedding types

### Step 6: Auth middleware (`src/auth.ts`)
- Bearer token validation against `KG_AUTH_SECRET`
- Returns 401 on missing/invalid token
- Used by all API routes (web UI routes get cookie-based or same bearer auth)

### Step 7: Database layer (`src/db/`)
- `src/db/entities.ts` — CRUD for entities table (create, getById, getByName, update, archive, list)
- `src/db/relationships.ts` — CRUD for relationships table (create, getByEntity, delete)
- `src/db/fragments.ts` — CRUD for fragments table (create, list, getById)
- `src/db/events.ts` — Event logging (create, list by type, stats)
- All use parameterized D1 queries, generate UUIDs via `crypto.randomUUID()`

---

## Phase 3: AI Integration

### Step 8: Entity extraction (`src/ai/extract.ts`)
- Use `@cf/meta/llama-3.1-8b-instruct` via Workers AI binding
- Prompt engineering: given raw text, extract entities (name, type, description) and relationships (source, target, relation, context)
- Return structured JSON for DB insertion

### Step 9: Embeddings (`src/ai/embed.ts`)
- Use `@cf/baai/bge-base-en-v1.5` for 768-dim embeddings
- Functions: `embedText(text) -> Float32Array`, `cosineSimilarity(a, b) -> number`
- Store/retrieve from embeddings table as BLOBs

---

## Phase 4: API Endpoints

### Step 10: Ingestion routes (`src/api/ingest.ts`)
- `POST /ingest` — raw text -> AI extraction -> DB write, returns created entities/relationships
- `POST /fragment` — store raw text fragment, no extraction

### Step 11: Knowledge routes (`src/api/knowledge.ts`)
- `POST /knowledge` — structured entity/relationship write
- `POST /knowledge/batch` — array of structured writes

### Step 12: Query routes (`src/api/query.ts`)
- `GET /query?q=...` — keyword search across entities, relationships, fragments
- `GET /query?q=...&semantic=true` — semantic search via embeddings with keyword fallback
- Supports `?type=` and `?limit=` params

### Step 13: Entity routes (`src/api/entity.ts`)
- `GET /entity/:name` — entity details + connected relationships
- `GET /entity/:id/subgraph?depth=2` — entity + N-hop neighborhood
- `PUT /entity/:id` — update entity properties
- `DELETE /entity/:id` — soft-delete (archive)

### Step 14: Graph routes (`src/api/graph.ts`)
- `GET /graph` — full graph export JSON (optional `?format=dot` for Graphviz)
- `GET /clusters` — entities grouped by embedding similarity
- `GET /stats` — counts by type, recent activity overview

### Step 15: Event route
- `POST /event` — fire-and-forget event logging, returns 202

### Step 16: Maintenance route
- `POST /maintenance/run` — manually trigger janitor, return report

---

## Phase 5: Cron Jobs

### Step 17: Janitor (`src/crons/janitor.ts`) — hourly
- Find orphaned entities (no relationships, no recent access)
- Merge duplicate entities (same name + type)
- Remove broken relationships (referencing nonexistent entities)
- Log all actions to events table

### Step 18: Confidence decay (`src/crons/decay.ts`) — daily 4am UTC
- Reduce confidence by 0.01 for entities not accessed in 7+ days
- Flag entities below 0.3 for review
- Archive entities below 0.1
- Relationships inherit lower confidence of their endpoints

### Step 19: Clustering (`src/crons/cluster.ts`) — daily 3am UTC
- Re-embed changed entities
- Group by cosine similarity
- Store cluster assignments
- Flag new cross-cluster connections

---

## Phase 6: Web UI

### Step 20: Dashboard (`src/ui/dashboard.ts`) — `GET /`
- HTML served from worker
- Graph stats, search bar, entity browser, recent ingestion log
- Minimal inline CSS/JS, no external dependencies

### Step 21: Entity view (`src/ui/entity-view.ts`) — `GET /view/entity/:id`
- Detail page for single entity with all connections

### Step 22: Graph view (`src/ui/graph-view.ts`) — `GET /view/graph`
- List-based visualization initially (D3 force-directed as stretch goal)

### Step 23: Assets (`src/ui/assets.ts`)
- Shared CSS, inline JS utilities

---

## Phase 7: Router & Entry Point

### Step 24: Main router (`src/index.ts`)
- Hono or raw `fetch` handler with URL pattern matching
- Route to API handlers, UI handlers
- `scheduled()` export dispatching crons by schedule
- Auth middleware applied to all routes

---

## Phase 8: Deploy & Verify

### Step 25: Set auth secret
- `wrangler secret put KG_AUTH_SECRET` (will need user to provide value, or generate one)

### Step 26: Deploy
- `wrangler deploy`
- Verify with `curl /stats`

### Step 27: Smoke test
- POST to `/knowledge` with a test entity
- GET `/query?q=test`
- GET `/stats`
- Verify web UI loads at `/`

---

## File Tree (Final)

```
omini-nom/
├── kg-worker-build-doc.md     # existing spec
├── plan.md                    # this plan
├── wrangler.toml
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts
│   ├── types.ts
│   ├── auth.ts
│   ├── db/
│   │   ├── schema.sql
│   │   ├── entities.ts
│   │   ├── relationships.ts
│   │   ├── fragments.ts
│   │   └── events.ts
│   ├── api/
│   │   ├── ingest.ts
│   │   ├── knowledge.ts
│   │   ├── query.ts
│   │   ├── entity.ts
│   │   └── graph.ts
│   ├── ai/
│   │   ├── extract.ts
│   │   └── embed.ts
│   ├── crons/
│   │   ├── janitor.ts
│   │   ├── decay.ts
│   │   └── cluster.ts
│   └── ui/
│       ├── dashboard.ts
│       ├── entity-view.ts
│       ├── graph-view.ts
│       └── assets.ts
```

## Key Decisions

1. **Router approach:** Use raw `fetch` handler with simple URL pattern matching (no framework dependency) to keep the worker lean. If routing becomes complex, can add Hono later.
2. **Worker name:** `kg-test-builder` as requested (differs from `kg-worker` in the spec doc).
3. **D1 database name:** `kg-test-builder-db` to match the worker name.
4. **No external dependencies beyond Cloudflare SDK** — keeps worker small and fast.
5. **Auth secret:** Will generate a random token and set via `wrangler secret put`.
6. **Web UI:** Server-rendered HTML with inline CSS/JS. No build step for frontend.
7. **Embeddings storage:** Float32Array serialized to BLOB in D1, compared via cosine similarity in worker code.

## Environment Available

- `CLOUDFLARE_API_TOKEN` — set in environment
- `CLOUDFLARE_ACCOUNT_ID` — `2b95a114649a7330554e287ada5bc56c`
- Node.js v22.22.0, npm 10.9.4, wrangler 4.66.0
- No existing KG-related D1 database (need to create)
