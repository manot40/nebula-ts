import { stat } from 'node:fs/promises';
import path from 'node:path';

function notFoundResponse(): Response {
  return new Response('{}', {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function serveStatic(request: Request, webFilesDir: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return notFoundResponse();
  }

  const url = new URL(request.url);
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return notFoundResponse();
  }
  if (decoded.includes('\0')) {
    return notFoundResponse();
  }

  const root = path.resolve(webFilesDir);
  const relative = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(root, relative);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) {
    return notFoundResponse();
  }

  try {
    const info = await stat(candidate);
    if (!info.isFile()) {
      return notFoundResponse();
    }
    return new Response(Bun.file(candidate));
  } catch {
    return notFoundResponse();
  }
}
