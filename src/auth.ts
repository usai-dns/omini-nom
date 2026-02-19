import { Env } from './types';

export function authenticate(request: Request, env: Env): boolean {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) return false;

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return false;

  return parts[1] === env.KG_AUTH_SECRET;
}

export function unauthorizedResponse(): Response {
  return Response.json(
    { success: false, error: 'Unauthorized' },
    { status: 401 }
  );
}

export function checkAuthCookie(request: Request, env: Env): boolean {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/kg_session=([^;]+)/);
  if (!match) return false;
  return match[1] === env.KG_AUTH_SECRET;
}

export function isAuthenticated(request: Request, env: Env): boolean {
  return authenticate(request, env) || checkAuthCookie(request, env);
}
