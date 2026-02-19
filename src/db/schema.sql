-- Core entities: people, projects, concepts, tools, decisions, etc.
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  description TEXT,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  accessed_at TEXT DEFAULT (datetime('now')),
  archived INTEGER DEFAULT 0
);

-- Typed relationships between entities
CREATE TABLE IF NOT EXISTS relationships (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES entities(id),
  target_id TEXT NOT NULL REFERENCES entities(id),
  relation TEXT NOT NULL,
  weight REAL DEFAULT 1.0,
  context TEXT,
  source TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  validated_at TEXT,
  UNIQUE(source_id, target_id, relation)
);

-- Raw text fragments with source metadata
CREATE TABLE IF NOT EXISTS fragments (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,
  entity_ids TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Bolt-on metrics: observe system usage without interfering
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  detail TEXT,
  session_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Embedding vectors for semantic search (Workers AI)
CREATE TABLE IF NOT EXISTS embeddings (
  entity_id TEXT PRIMARY KEY REFERENCES entities(id),
  vector BLOB NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name);
CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_entities_archived ON entities(archived);
CREATE INDEX IF NOT EXISTS idx_relationships_source ON relationships(source_id);
CREATE INDEX IF NOT EXISTS idx_relationships_target ON relationships(target_id);
CREATE INDEX IF NOT EXISTS idx_relationships_relation ON relationships(relation);
CREATE INDEX IF NOT EXISTS idx_fragments_source_type ON fragments(source_type);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);
