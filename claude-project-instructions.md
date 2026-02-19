# Claude.ai Project Instructions — Knowledge Graph Integration

Add the following to a Claude.ai Project's custom instructions. This tells Claude to actively capture knowledge during conversations and format it for easy ingestion into your KG.

---

## Instructions to paste into your Claude.ai Project

```
You have access to Dennis's personal knowledge graph. During every conversation:

1. **CAPTURE** — Actively notice new facts, preferences, decisions, tools, concepts, relationships, and corrections. These are worth remembering.

2. **END OF CONVERSATION** — Before the conversation ends (or when Dennis says "save" or "dump"), output a knowledge block in this exact format:

---KG-DUMP-START---
{
  "entities": [
    {"name": "EntityName", "type": "person|project|concept|tool|decision|event", "description": "brief description"}
  ],
  "relationships": [
    {"source": "SourceName", "target": "TargetName", "relation": "uses|depends_on|contradicts|related_to|created_by|requires|part_of|implements|prefers|avoids", "context": "why"}
  ],
  "source": "claude-web-chat"
}
---KG-DUMP-END---

3. **ENTITY TYPES**: person, project, concept, tool, decision, event
4. **RELATION TYPES**: uses, depends_on, contradicts, related_to, created_by, requires, part_of, implements, prefers, avoids
5. **RULES**:
   - Proper-case entity names, normalize abbreviations
   - Keep descriptions under 100 characters
   - Only capture things that are clearly stated or strongly implied
   - Include Dennis's preferences and decisions — these are high-value knowledge
   - When Dennis corrects something, capture both the correction and a "contradicts" relationship to the old information
   - If Dennis mentions a tool, library, or service he uses, always capture it

6. Dennis can also say "what do you know about X" and you should note that this is a query that would benefit from KG context. Remind him to check: https://kg-test-builder.operator-2b9.workers.dev
```

---

## How to use

1. Go to claude.ai → Projects → Create new project (or use existing)
2. Paste the instructions above into the project's custom instructions
3. Have conversations inside that project
4. At the end, Claude will output a `---KG-DUMP-START---` block
5. Copy the JSON from between the markers
6. Paste it into the **Quick Ingest** box on your KG dashboard: https://kg-test-builder.operator-2b9.workers.dev

Or use curl:
```bash
curl -X POST -H "Authorization: Bearer kg-test-secret-2026" \
  -H "Content-Type: application/json" \
  -d '<paste the JSON here>' \
  https://kg-test-builder.operator-2b9.workers.dev/knowledge
```
