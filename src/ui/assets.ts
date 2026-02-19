export const CSS = `
:root {
  --bg: #0d1117;
  --surface: #161b22;
  --border: #30363d;
  --text: #c9d1d9;
  --text-muted: #8b949e;
  --accent: #58a6ff;
  --accent-hover: #79c0ff;
  --green: #3fb950;
  --orange: #d29922;
  --red: #f85149;
  --purple: #bc8cff;
  --cyan: #39d2c0;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.5;
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
}

a { color: var(--accent); text-decoration: none; }
a:hover { color: var(--accent-hover); text-decoration: underline; }

h1 { font-size: 24px; margin-bottom: 16px; }
h2 { font-size: 18px; margin-bottom: 12px; color: var(--text); }
h3 { font-size: 15px; margin-bottom: 8px; color: var(--text-muted); }

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 16px;
  margin-bottom: 16px;
}

.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }

.stat-value { font-size: 32px; font-weight: 600; color: var(--accent); }
.stat-label { font-size: 13px; color: var(--text-muted); text-transform: uppercase; }

.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 500;
}
.badge-person { background: #3fb95033; color: var(--green); }
.badge-project { background: #58a6ff33; color: var(--accent); }
.badge-concept { background: #d2992233; color: var(--orange); }
.badge-tool { background: #bc8cff33; color: var(--purple); }
.badge-decision { background: #f8514933; color: var(--red); }
.badge-event { background: #39d2c033; color: var(--cyan); }

table { width: 100%; border-collapse: collapse; }
th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--border); }
th { color: var(--text-muted); font-size: 13px; font-weight: 500; text-transform: uppercase; }
td { font-size: 14px; }
tr:hover { background: #1c2128; }

.search-form { display: flex; gap: 8px; margin-bottom: 24px; }
.search-input {
  flex: 1;
  padding: 8px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  font-size: 14px;
}
.search-input:focus { border-color: var(--accent); outline: none; }

.btn {
  padding: 8px 16px;
  background: var(--accent);
  color: #0d1117;
  border: none;
  border-radius: 6px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.btn:hover { background: var(--accent-hover); }
.btn-secondary { background: var(--surface); color: var(--text); border: 1px solid var(--border); }

.nav { display: flex; gap: 16px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
.nav a { font-size: 14px; font-weight: 500; }

.confidence-bar {
  width: 60px;
  height: 6px;
  background: var(--border);
  border-radius: 3px;
  display: inline-block;
  vertical-align: middle;
}
.confidence-fill {
  height: 100%;
  border-radius: 3px;
  background: var(--green);
}

.empty-state { text-align: center; padding: 40px; color: var(--text-muted); }

.tag-list { display: flex; flex-wrap: wrap; gap: 6px; }

.rel-arrow { color: var(--text-muted); margin: 0 4px; }
`;

export function layout(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title} — KG</title>
  <style>${CSS}</style>
</head>
<body>
  <nav class="nav">
    <a href="/">Dashboard</a>
    <a href="/view/graph">Graph</a>
  </nav>
  ${content}
</body>
</html>`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function badgeFor(type: string): string {
  return `<span class="badge badge-${escapeHtml(type)}">${escapeHtml(type)}</span>`;
}

export function confidenceBar(value: number): string {
  const pct = Math.round(value * 100);
  const color = value >= 0.7 ? 'var(--green)' : value >= 0.3 ? 'var(--orange)' : 'var(--red)';
  return `<span class="confidence-bar"><span class="confidence-fill" style="width:${pct}%;background:${color}"></span></span> ${pct}%`;
}
