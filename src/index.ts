import { Env, EventPayload } from './types';
import { isAuthenticated, unauthorizedResponse } from './auth';
import { handleIngest, handleFragment } from './api/ingest';
import { handleKnowledge, handleKnowledgeBatch } from './api/knowledge';
import { handleQuery } from './api/query';
import { handleGetEntity, handleGetSubgraph, handleUpdateEntity, handleDeleteEntity } from './api/entity';
import { handleGraph, handleClusters, handleStats } from './api/graph';
import { logEvent } from './db/events';
import { runJanitor } from './crons/janitor';
import { runConfidenceDecay } from './crons/decay';
import { runClustering } from './crons/cluster';
import { runClaudeSync } from './crons/claude-sync';
import { renderDashboard } from './ui/dashboard';
import { renderEntityView } from './ui/entity-view';
import { renderGraphView } from './ui/graph-view';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // CORS headers for API usage
    if (method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    }

    // Auth check — all routes require authentication
    if (!isAuthenticated(request, env)) {
      // Allow login page for web UI
      if (path === '/login' && method === 'GET') {
        return renderLoginPage();
      }
      if (path === '/login' && method === 'POST') {
        return handleLogin(request, env);
      }
      return unauthorizedResponse();
    }

    const response = await route(request, env, method, path, url);

    // Add CORS headers
    response.headers.set('Access-Control-Allow-Origin', '*');

    return response;
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const hour = new Date(event.scheduledTime).getUTCHours();
    const minute = new Date(event.scheduledTime).getUTCMinutes();

    if (minute === 0 && hour !== 3 && hour !== 4) {
      // Hourly janitor (but not at 3am or 4am when other crons run)
      ctx.waitUntil(runJanitor(env).catch(console.error));
    }

    if (hour === 4 && minute === 0) {
      // Daily confidence decay at 4am UTC
      ctx.waitUntil(runConfidenceDecay(env).catch(console.error));
    }

    if (hour === 3 && minute === 0) {
      // Daily clustering at 3am UTC
      ctx.waitUntil(runClustering(env).catch(console.error));
    }

    if (hour === 5 && minute === 0) {
      // Daily Claude.ai conversation sync at 5am UTC
      ctx.waitUntil(runClaudeSync(env).catch(console.error));
    }
  },
};

async function route(
  request: Request,
  env: Env,
  method: string,
  path: string,
  url: URL
): Promise<Response> {
  try {
    // ── Web UI routes ──
    if (method === 'GET' && path === '/') {
      return renderDashboard(env);
    }

    if (method === 'GET' && path.startsWith('/view/entity/')) {
      const entityId = decodeURIComponent(path.slice('/view/entity/'.length));
      return renderEntityView(env, entityId);
    }

    if (method === 'GET' && path === '/view/graph') {
      return renderGraphView(env);
    }

    // ── API routes ──

    // Ingestion
    if (method === 'POST' && path === '/ingest') {
      return handleIngest(request, env);
    }

    if (method === 'POST' && path === '/fragment') {
      return handleFragment(request, env);
    }

    // Knowledge
    if (method === 'POST' && path === '/knowledge') {
      return handleKnowledge(request, env);
    }

    if (method === 'POST' && path === '/knowledge/batch') {
      return handleKnowledgeBatch(request, env);
    }

    // Query
    if (method === 'GET' && path === '/query') {
      return handleQuery(request, env);
    }

    // Entity CRUD
    if (method === 'GET' && path.match(/^\/entity\/[^/]+\/subgraph$/)) {
      return handleGetSubgraph(request, env);
    }

    if (method === 'GET' && path.match(/^\/entity\/[^/]+$/)) {
      return handleGetEntity(request, env);
    }

    if (method === 'PUT' && path.match(/^\/entity\/[^/]+$/)) {
      return handleUpdateEntity(request, env);
    }

    if (method === 'DELETE' && path.match(/^\/entity\/[^/]+$/)) {
      return handleDeleteEntity(request, env);
    }

    // Graph
    if (method === 'GET' && path === '/graph') {
      return handleGraph(request, env);
    }

    if (method === 'GET' && path === '/clusters') {
      return handleClusters(request, env);
    }

    if (method === 'GET' && path === '/stats') {
      return handleStats(request, env);
    }

    // Events
    if (method === 'POST' && path === '/event') {
      const body = await request.json<EventPayload>();
      // Fire-and-forget
      logEvent(env.DB, body).catch(console.error);
      return new Response(null, { status: 202 });
    }

    // Maintenance
    if (method === 'POST' && path === '/maintenance/run') {
      const report = await runJanitor(env);
      return Response.json({ success: true, data: report });
    }

    // Manual Claude.ai sync trigger
    if (method === 'POST' && path === '/sync/claude') {
      const report = await runClaudeSync(env);
      return Response.json({ success: true, data: report });
    }

    return Response.json({ success: false, error: 'Not found' }, { status: 404 });
  } catch (err) {
    console.error('Route error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    return Response.json({ success: false, error: message }, { status: 500 });
  }
}

function renderLoginPage(): Response {
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Login — KG</title>
  <style>
    body { font-family: system-ui; background: #0d1117; color: #c9d1d9; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .login { background: #161b22; border: 1px solid #30363d; border-radius: 6px; padding: 32px; width: 320px; }
    h1 { font-size: 20px; margin-bottom: 16px; }
    input { width: 100%; padding: 8px 12px; background: #0d1117; border: 1px solid #30363d; border-radius: 6px; color: #c9d1d9; font-size: 14px; margin-bottom: 12px; box-sizing: border-box; }
    button { width: 100%; padding: 8px; background: #58a6ff; color: #0d1117; border: none; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer; }
    button:hover { background: #79c0ff; }
  </style>
</head>
<body>
  <form class="login" method="POST" action="/login">
    <h1>Knowledge Graph</h1>
    <input type="password" name="token" placeholder="Enter token" required />
    <button type="submit">Login</button>
  </form>
</body>
</html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const formData = await request.formData();
  const token = formData.get('token') as string;

  if (token !== env.KG_AUTH_SECRET) {
    return new Response('Invalid token', { status: 401 });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: '/',
      'Set-Cookie': `kg_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`,
    },
  });
}
