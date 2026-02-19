import { EntityInput, RelationshipInput } from '../types';

interface ExtractionResult {
  entities: EntityInput[];
  relationships: RelationshipInput[];
}

const EXTRACTION_PROMPT = `You are an entity extraction system. Given the following text, extract:
1. Entities (people, projects, concepts, tools, decisions, events)
2. Relationships between those entities

Respond ONLY with valid JSON in this exact format:
{
  "entities": [
    {"name": "EntityName", "type": "person|project|concept|tool|decision|event", "description": "brief description"}
  ],
  "relationships": [
    {"source": "SourceEntityName", "target": "TargetEntityName", "relation": "uses|depends_on|contradicts|related_to|created_by|requires|part_of|implements", "context": "why this relationship exists"}
  ]
}

Rules:
- Entity names should be normalized (proper case, no abbreviations unless well-known)
- Types must be one of: person, project, concept, tool, decision, event
- Relations should be directional and specific
- Keep descriptions concise (under 100 chars)
- Only extract entities and relationships that are clearly stated or strongly implied
- If no entities found, return empty arrays

Text to analyze:
`;

export async function extractEntities(
  ai: Ai,
  text: string
): Promise<ExtractionResult> {
  try {
    const response = await (ai as any).run('@cf/meta/llama-3.1-8b-instruct', {
      messages: [
        {
          role: 'user',
          content: EXTRACTION_PROMPT + text,
        },
      ],
      max_tokens: 1024,
      temperature: 0.1,
    });

    const content = typeof response === 'object' && 'response' in response
      ? (response as { response: string }).response
      : String(response);

    // Try to parse JSON from the response, handling markdown code blocks
    let jsonStr = content.trim();
    const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }

    // Find the first { and last } to extract JSON
    const firstBrace = jsonStr.indexOf('{');
    const lastBrace = jsonStr.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      jsonStr = jsonStr.slice(firstBrace, lastBrace + 1);
    }

    const parsed = JSON.parse(jsonStr) as ExtractionResult;

    // Validate structure
    return {
      entities: Array.isArray(parsed.entities)
        ? parsed.entities.filter(
            (e) => e.name && e.type && typeof e.name === 'string'
          )
        : [],
      relationships: Array.isArray(parsed.relationships)
        ? parsed.relationships.filter(
            (r) => r.source && r.target && r.relation
          )
        : [],
    };
  } catch (error) {
    console.error('Entity extraction failed:', error);
    return { entities: [], relationships: [] };
  }
}
