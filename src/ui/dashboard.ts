import { Env, Entity } from '../types';
import { getEntityStats, listEntities } from '../db/entities';
import { getRelationshipStats } from '../db/relationships';
import { getFragmentCount } from '../db/fragments';
import { getRecentActivity } from '../db/events';
import { layout, escapeHtml, badgeFor, confidenceBar } from './assets';

export async function renderDashboard(env: Env): Promise<Response> {
  const [entityStats, relStats, fragmentCount, recentActivity, recentEntities] = await Promise.all([
    getEntityStats(env.DB),
    getRelationshipStats(env.DB),
    getFragmentCount(env.DB),
    getRecentActivity(env.DB, 10),
    listEntities(env.DB, { limit: 20 }),
  ]);

  const totalEntities = Object.values(entityStats).reduce((a, b) => a + b, 0);
  const totalRelationships = Object.values(relStats).reduce((a, b) => a + b, 0);

  const statsGrid = `
    <div class="grid">
      <div class="card">
        <div class="stat-value">${totalEntities}</div>
        <div class="stat-label">Entities</div>
      </div>
      <div class="card">
        <div class="stat-value">${totalRelationships}</div>
        <div class="stat-label">Relationships</div>
      </div>
      <div class="card">
        <div class="stat-value">${fragmentCount}</div>
        <div class="stat-label">Fragments</div>
      </div>
      <div class="card">
        <div class="stat-value">${recentActivity.length}</div>
        <div class="stat-label">Recent Events</div>
      </div>
    </div>
  `;

  const searchBar = `
    <form class="search-form" action="/query" method="GET">
      <input class="search-input" type="text" name="q" placeholder="Search entities, relationships, fragments..." />
      <label style="display:flex;align-items:center;gap:4px;color:var(--text-muted);font-size:13px;">
        <input type="checkbox" name="semantic" value="true" /> Semantic
      </label>
      <button class="btn" type="submit">Search</button>
    </form>
  `;

  const entityBreakdown = Object.entries(entityStats).length > 0
    ? `<div class="card">
        <h2>Entities by Type</h2>
        <div class="tag-list" style="margin-top:8px;">
          ${Object.entries(entityStats)
            .sort(([, a], [, b]) => b - a)
            .map(([type, count]) => `${badgeFor(type)} <span style="color:var(--text-muted);margin-right:8px;">${count}</span>`)
            .join('')}
        </div>
      </div>`
    : '';

  const entityTable = recentEntities.length > 0
    ? `<div class="card">
        <h2>Recent Entities</h2>
        <table>
          <thead><tr><th>Name</th><th>Type</th><th>Confidence</th><th>Updated</th></tr></thead>
          <tbody>
            ${recentEntities.map((e: Entity) => `
              <tr>
                <td><a href="/view/entity/${encodeURIComponent(e.id)}">${escapeHtml(e.name)}</a></td>
                <td>${badgeFor(e.type)}</td>
                <td>${confidenceBar(e.confidence)}</td>
                <td style="color:var(--text-muted);font-size:13px;">${escapeHtml(e.updated_at)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`
    : '<div class="card empty-state">No entities yet. Start by ingesting some knowledge!</div>';

  const activityLog = recentActivity.length > 0
    ? `<div class="card">
        <h2>Recent Activity</h2>
        <table>
          <thead><tr><th>Type</th><th>Detail</th><th>Time</th></tr></thead>
          <tbody>
            ${recentActivity.map((e) => `
              <tr>
                <td>${badgeFor(e.type)}</td>
                <td style="font-size:13px;max-width:400px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(e.detail || '')}</td>
                <td style="color:var(--text-muted);font-size:13px;">${escapeHtml(e.created_at)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`
    : '';

  const ingestForm = `
    <div class="card">
      <h2>Quick Ingest</h2>
      <p style="color:var(--text-muted);font-size:13px;margin-bottom:12px;">Paste a conversation, braindump, or notes. AI will extract entities and relationships automatically.</p>
      <div id="ingest-form">
        <textarea id="ingest-content" class="search-input" rows="6" placeholder="Paste conversation text, meeting notes, braindump..."></textarea>
        <div style="display:flex;gap:8px;margin-top:8px;align-items:center;">
          <select id="ingest-source-type" class="search-input" style="flex:0 0 auto;width:180px;">
            <option value="conversation">Conversation</option>
            <option value="braindump">Braindump</option>
            <option value="session">Session</option>
            <option value="import">Import</option>
          </select>
          <input id="ingest-source-id" class="search-input" type="text" placeholder="Source URL or ID (optional)" style="flex:1;" />
          <button class="btn" onclick="submitIngest()">Ingest</button>
        </div>
        <div id="ingest-result" style="margin-top:8px;font-size:13px;"></div>
      </div>
    </div>
    <script>
    async function submitIngest() {
      const content = document.getElementById('ingest-content').value.trim();
      if (!content) return;
      const sourceType = document.getElementById('ingest-source-type').value;
      const sourceId = document.getElementById('ingest-source-id').value.trim();
      const resultEl = document.getElementById('ingest-result');
      resultEl.style.color = 'var(--text-muted)';
      resultEl.textContent = 'Ingesting...';

      try {
        const resp = await fetch('/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content, source_type: sourceType, source_id: sourceId || undefined }),
        });
        const data = await resp.json();
        if (data.success) {
          const e = data.data.entities?.length || 0;
          const r = data.data.relationships?.length || 0;
          resultEl.style.color = 'var(--green)';
          resultEl.textContent = 'Extracted ' + e + ' entities and ' + r + ' relationships.';
          document.getElementById('ingest-content').value = '';
          document.getElementById('ingest-source-id').value = '';
          setTimeout(() => location.reload(), 1500);
        } else {
          resultEl.style.color = 'var(--red)';
          resultEl.textContent = 'Error: ' + (data.error || 'unknown');
        }
      } catch (err) {
        resultEl.style.color = 'var(--red)';
        resultEl.textContent = 'Network error: ' + err.message;
      }
    }
    </script>
  `;

  const html = layout('Dashboard', `
    <h1>Knowledge Graph</h1>
    ${searchBar}
    ${statsGrid}
    ${ingestForm}
    ${entityBreakdown}
    ${entityTable}
    ${activityLog}
  `);

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
