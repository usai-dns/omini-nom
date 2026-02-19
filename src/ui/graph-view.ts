import { Env, Entity, Relationship } from '../types';
import { listEntities } from '../db/entities';
import { getAllRelationships } from '../db/relationships';
import { layout, escapeHtml, badgeFor } from './assets';

export async function renderGraphView(env: Env): Promise<Response> {
  const entities = await listEntities(env.DB, { limit: 500 });
  const relationships = await getAllRelationships(env.DB);

  // Build adjacency for the list view
  const entityMap = new Map<string, Entity>();
  for (const e of entities) entityMap.set(e.id, e);

  const graphData = JSON.stringify({
    nodes: entities.map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      confidence: e.confidence,
    })),
    links: relationships
      .filter((r) => entityMap.has(r.source_id) && entityMap.has(r.target_id))
      .map((r) => ({
        source: r.source_id,
        target: r.target_id,
        relation: r.relation,
        weight: r.weight,
      })),
  });

  const html = layout('Graph', `
    <h1>Knowledge Graph</h1>
    <div style="display:flex;gap:16px;margin-bottom:16px;">
      <a href="/graph" class="btn btn-secondary">Export JSON</a>
      <a href="/graph?format=dot" class="btn btn-secondary">Export DOT</a>
    </div>

    <div class="card">
      <h2>Graph Visualization</h2>
      <div id="graph" style="width:100%;height:500px;border:1px solid var(--border);border-radius:4px;overflow:hidden;"></div>
    </div>

    <div class="card">
      <h2>Entity List (${entities.length})</h2>
      ${entities.length > 0 ? `
        <table>
          <thead><tr><th>Name</th><th>Type</th><th>Connections</th></tr></thead>
          <tbody>
            ${entities.map((e) => {
              const connCount = relationships.filter(
                (r) => r.source_id === e.id || r.target_id === e.id
              ).length;
              return `
                <tr>
                  <td><a href="/view/entity/${encodeURIComponent(e.id)}">${escapeHtml(e.name)}</a></td>
                  <td>${badgeFor(e.type)}</td>
                  <td>${connCount}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      ` : '<div class="empty-state">No entities yet.</div>'}
    </div>

    <div class="card">
      <h2>Relationship List (${relationships.length})</h2>
      ${relationships.length > 0 ? `
        <table>
          <thead><tr><th>Source</th><th>Relation</th><th>Target</th></tr></thead>
          <tbody>
            ${relationships.slice(0, 100).map((r) => {
              const src = entityMap.get(r.source_id);
              const tgt = entityMap.get(r.target_id);
              return `
                <tr>
                  <td>${src ? `<a href="/view/entity/${encodeURIComponent(src.id)}">${escapeHtml(src.name)}</a>` : escapeHtml(r.source_id.slice(0, 8))}</td>
                  <td style="color:var(--text-muted);">${escapeHtml(r.relation)}</td>
                  <td>${tgt ? `<a href="/view/entity/${encodeURIComponent(tgt.id)}">${escapeHtml(tgt.name)}</a>` : escapeHtml(r.target_id.slice(0, 8))}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        ${relationships.length > 100 ? `<p style="color:var(--text-muted);font-size:13px;margin-top:8px;">Showing 100 of ${relationships.length} relationships</p>` : ''}
      ` : '<div class="empty-state">No relationships yet.</div>'}
    </div>

    <script>
      (function() {
        const data = ${graphData};
        const container = document.getElementById('graph');
        if (!data.nodes.length) {
          container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#8b949e;">No data to visualize</div>';
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = container.clientWidth;
        canvas.height = 500;
        container.appendChild(canvas);
        const ctx = canvas.getContext('2d');

        const typeColors = {
          person: '#3fb950', project: '#58a6ff', concept: '#d29922',
          tool: '#bc8cff', decision: '#f85149', event: '#39d2c0'
        };

        // Simple force-directed layout
        const nodes = data.nodes.map((n, i) => ({
          ...n,
          x: canvas.width/2 + (Math.random() - 0.5) * 300,
          y: canvas.height/2 + (Math.random() - 0.5) * 300,
          vx: 0, vy: 0,
        }));
        const nodeMap = new Map();
        nodes.forEach(n => nodeMap.set(n.id, n));

        const links = data.links.map(l => ({
          source: nodeMap.get(l.source),
          target: nodeMap.get(l.target),
          relation: l.relation,
        })).filter(l => l.source && l.target);

        function tick() {
          // Repulsion
          for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
              let dx = nodes[j].x - nodes[i].x;
              let dy = nodes[j].y - nodes[i].y;
              let dist = Math.sqrt(dx*dx + dy*dy) || 1;
              let force = 800 / (dist * dist);
              nodes[i].vx -= dx/dist * force;
              nodes[i].vy -= dy/dist * force;
              nodes[j].vx += dx/dist * force;
              nodes[j].vy += dy/dist * force;
            }
          }
          // Attraction along edges
          for (const l of links) {
            let dx = l.target.x - l.source.x;
            let dy = l.target.y - l.source.y;
            let dist = Math.sqrt(dx*dx + dy*dy) || 1;
            let force = (dist - 100) * 0.01;
            l.source.vx += dx/dist * force;
            l.source.vy += dy/dist * force;
            l.target.vx -= dx/dist * force;
            l.target.vy -= dy/dist * force;
          }
          // Center gravity
          for (const n of nodes) {
            n.vx += (canvas.width/2 - n.x) * 0.001;
            n.vy += (canvas.height/2 - n.y) * 0.001;
            n.vx *= 0.9; n.vy *= 0.9;
            n.x += n.vx; n.y += n.vy;
            n.x = Math.max(20, Math.min(canvas.width - 20, n.x));
            n.y = Math.max(20, Math.min(canvas.height - 20, n.y));
          }
        }

        function draw() {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          // Edges
          ctx.strokeStyle = '#30363d';
          ctx.lineWidth = 1;
          for (const l of links) {
            ctx.beginPath();
            ctx.moveTo(l.source.x, l.source.y);
            ctx.lineTo(l.target.x, l.target.y);
            ctx.stroke();
          }
          // Nodes
          for (const n of nodes) {
            ctx.fillStyle = typeColors[n.type] || '#666';
            ctx.beginPath();
            ctx.arc(n.x, n.y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#c9d1d9';
            ctx.font = '11px sans-serif';
            ctx.fillText(n.name, n.x + 9, n.y + 4);
          }
        }

        let frame = 0;
        function animate() {
          tick();
          draw();
          frame++;
          if (frame < 200) requestAnimationFrame(animate);
        }
        animate();
      })();
    </script>
  `);

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
