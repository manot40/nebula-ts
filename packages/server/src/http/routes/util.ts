export function jsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function emptyResponse(status: number): Response {
  return new Response(new Uint8Array(0), { status });
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface AuthorizationHead {
  UID?: string;
  Token?: string;
  Channel?: string;
}

export interface AuthorizationData {
  Head?: AuthorizationHead;
  Sign?: string;
}

/** Parses the `Authorization` header like Gson's JsonUtils.decode(..., authDataJson.class). */
export function parseAuthorization(request: Request): AuthorizationData | null {
  const header = request.headers.get('Authorization');
  if (!header) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(header);
    if (!isRecord(parsed)) {
      return null;
    }
    const result: AuthorizationData = {};
    if (typeof parsed.Sign === 'string') {
      result.Sign = parsed.Sign;
    }
    const head = isRecord(parsed.Head) ? parsed.Head : null;
    if (head !== null) {
      const parsedHead: AuthorizationHead = {};
      if (typeof head.UID === 'string') parsedHead.UID = head.UID;
      if (typeof head.Token === 'string') parsedHead.Token = head.Token;
      if (typeof head.Channel === 'string') parsedHead.Channel = head.Channel;
      result.Head = parsedHead;
    }
    return result;
  } catch {
    return null;
  }
}

export function getAuthorizationChannel(request: Request): string {
  return parseAuthorization(request)?.Head?.Channel ?? '';
}
