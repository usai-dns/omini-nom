# kg-test-builder — Setup Guide

## Your Knowledge Graph

- **Dashboard**: https://kg-test-builder.operator-2b9.workers.dev
- **Auth token**: `kg-test-secret-2026`
- **Login**: Visit `/login` and enter the token

---

## Surface 1: Claude Desktop

Claude Desktop has native MCP support. Add the KG as a tool server:

### Option A: CLI command
```bash
claude mcp add --scope user kg-test-builder \
  -e KG_TOKEN=kg-test-secret-2026 \
  -e KG_URL=https://kg-test-builder.operator-2b9.workers.dev \
  -- node /path/to/omini-nom/mcp-server/dist/index.js
```

### Option B: Manual config
Edit `~/.claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "kg-test-builder": {
      "command": "node",
      "args": ["/path/to/omini-nom/mcp-server/dist/index.js"],
      "env": {
        "KG_TOKEN": "kg-test-secret-2026",
        "KG_URL": "https://kg-test-builder.operator-2b9.workers.dev"
      }
    }
  }
}
```

Restart Claude Desktop. You'll see these tools available:
- `kg_search` — query the graph
- `kg_write` — add structured knowledge
- `kg_ingest` — raw text extraction
- `kg_entity` — entity details
- `kg_stats` — graph overview
- `kg_remember` — store raw text verbatim

---

## Surface 2: Claude CLI

```bash
claude mcp add --scope user kg-test-builder \
  -e KG_TOKEN=kg-test-secret-2026 \
  -e KG_URL=https://kg-test-builder.operator-2b9.workers.dev \
  -- node /path/to/omini-nom/mcp-server/dist/index.js
```

Claude CLI will now have KG tools available in every conversation.

---

## Surface 3: Claude Code (Cloud & Local)

### Add MCP server
```bash
claude mcp add --scope user kg-test-builder \
  -e KG_TOKEN=kg-test-secret-2026 \
  -e KG_URL=https://kg-test-builder.operator-2b9.workers.dev \
  -- node /path/to/omini-nom/mcp-server/dist/index.js
```

### Optional: Add to project CLAUDE.md
Add this to your project's `CLAUDE.md` to remind Claude Code to use the KG:

```markdown
## Knowledge Graph
This project has access to a personal knowledge graph via MCP tools.
- At session start: use `kg_search` to find relevant context
- During work: use `kg_write` to capture new learnings
- At session end: use `kg_ingest` to dump a session summary
```

---

## Surface 4: Claude.ai (Web)

Claude.ai doesn't support MCP yet, so we use a two-step approach:

### Step 1: Create a Claude Project with KG instructions
1. Go to [claude.ai](https://claude.ai) → Projects → New Project
2. Paste the instructions from `claude-project-instructions.md` into custom instructions
3. Have all conversations inside this project

### Step 2: Capture knowledge
Claude will output a `---KG-DUMP-START---` block at the end of conversations.

**Easy way**: Copy the conversation text and paste it into the **Quick Ingest** box on the dashboard.

**Precise way**: Copy just the JSON block and paste it into Quick Ingest, or POST to `/knowledge`.

---

## Available MCP Tools

| Tool | What it does | When to use |
|------|-------------|-------------|
| `kg_search` | Query by keyword or semantic similarity | Start of session, looking up context |
| `kg_write` | Add structured entities + relationships | You learn a specific fact or decision |
| `kg_ingest` | Raw text → AI extraction | Session summaries, braindumps |
| `kg_entity` | Get full details on one entity | Deep-dive into a topic |
| `kg_stats` | Graph overview | Check what's in the graph |
| `kg_remember` | Store raw text verbatim | Full transcripts, documents |

---

## API Quick Reference

All requests need: `Authorization: Bearer kg-test-secret-2026`

```bash
# Search
curl -H "Authorization: Bearer kg-test-secret-2026" \
  "https://kg-test-builder.operator-2b9.workers.dev/query?q=topic"

# Add knowledge
curl -X POST -H "Authorization: Bearer kg-test-secret-2026" \
  -H "Content-Type: application/json" \
  -d '{"entities":[...],"relationships":[...]}' \
  https://kg-test-builder.operator-2b9.workers.dev/knowledge

# Ingest raw text
curl -X POST -H "Authorization: Bearer kg-test-secret-2026" \
  -H "Content-Type: application/json" \
  -d '{"content":"raw text here","source_type":"braindump"}' \
  https://kg-test-builder.operator-2b9.workers.dev/ingest

# Stats
curl -H "Authorization: Bearer kg-test-secret-2026" \
  https://kg-test-builder.operator-2b9.workers.dev/stats
```
