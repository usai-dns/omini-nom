import { Env, Relationship } from '../types';
import { getEntityById } from '../db/entities';
import { getRelationshipsByEntity } from '../db/relationships';
import { layout, escapeHtml, badgeFor, confidenceBar } from './assets';

export async function renderEntityView(env: Env, entityId: string): Promise<Response> {
  const entity = await getEntityById(env.DB, entityId);

  if (!entity) {
    return new Response(
      layout('Not Found', '<div class="card empty-state">Entity not found.</div>'),
      { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }

  const relationships = await getRelationshipsByEntity(env.DB, entity.id);

  // Enrich with entity names
  const enriched: (Relationship & { source_name: string; target_name: string })[] = [];
  for (const rel of relationships) {
    const source = await env.DB
      .prepare('SELECT name FROM entities WHERE id = ?')
      .bind(rel.source_id)
      .first<{ name: string }>();
    const target = await env.DB
      .prepare('SELECT name FROM entities WHERE id = ?')
      .bind(rel.target_id)
      .first<{ name: string }>();
    enriched.push({
      ...rel,
      source_name: source?.name || rel.source_id,
      target_name: target?.name || rel.target_id,
    });
  }

  const outgoing = enriched.filter((r) => r.source_id === entity.id);
  const incoming = enriched.filter((r) => r.target_id === entity.id);

  const entityCard = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:start;">
        <div>
          <h1>${escapeHtml(entity.name)}</h1>
          <div style="margin-top:4px;">${badgeFor(entity.type)}</div>
        </div>
        <div style="text-align:right;">
          <div>${confidenceBar(entity.confidence)}</div>
          <div style="color:var(--text-muted);font-size:12px;margin-top:4px;">ID: ${escapeHtml(entity.id.slice(0, 8))}...</div>
        </div>
      </div>
      ${entity.description ? `<p style="margin-top:12px;color:var(--text);">${escapeHtml(entity.description)}</p>` : ''}
      <div style="margin-top:12px;display:flex;gap:16px;font-size:13px;color:var(--text-muted);">
        <span>Created: ${escapeHtml(entity.created_at)}</span>
        <span>Updated: ${escapeHtml(entity.updated_at)}</span>
        <span>Accessed: ${escapeHtml(entity.accessed_at)}</span>
        ${entity.source ? `<span>Source: ${escapeHtml(entity.source)}</span>` : ''}
      </div>
    </div>
  `;

  const renderRelTable = (rels: typeof enriched, direction: 'outgoing' | 'incoming') => {
    if (rels.length === 0) return '<div class="card empty-state">No relationships</div>';
    return `
      <table>
        <thead>
          <tr>
            <th>${direction === 'outgoing' ? 'Relation' : 'From'}</th>
            <th>${direction === 'outgoing' ? 'Target' : 'Relation'}</th>
            ${direction === 'incoming' ? '' : ''}
            <th>Context</th>
            <th>Weight</th>
          </tr>
        </thead>
        <tbody>
          ${rels.map((r) => {
            const other = direction === 'outgoing' ? r.target_name : r.source_name;
            const otherId = direction === 'outgoing' ? r.target_id : r.source_id;
            return `
              <tr>
                <td>${direction === 'outgoing' ? escapeHtml(r.relation) : `<a href="/view/entity/${encodeURIComponent(otherId)}">${escapeHtml(other)}</a>`}</td>
                <td>${direction === 'outgoing' ? `<a href="/view/entity/${encodeURIComponent(otherId)}">${escapeHtml(other)}</a>` : escapeHtml(r.relation)}</td>
                <td style="font-size:13px;color:var(--text-muted);">${r.context ? escapeHtml(r.context) : ''}</td>
                <td>${r.weight.toFixed(1)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  };

  const html = layout(entity.name, `
    ${entityCard}
    <div class="card">
      <h2>Outgoing Relationships (${outgoing.length})</h2>
      ${renderRelTable(outgoing, 'outgoing')}
    </div>
    <div class="card">
      <h2>Incoming Relationships (${incoming.length})</h2>
      ${renderRelTable(incoming, 'incoming')}
    </div>
    <div style="margin-top:16px;">
      <a href="/entity/${encodeURIComponent(entity.id)}/subgraph?depth=2" class="btn btn-secondary">View Subgraph (JSON)</a>
    </div>
  `);

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
