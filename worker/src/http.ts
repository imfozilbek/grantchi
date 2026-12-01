export interface Env {
  DB: D1Database;
  INGEST_SECRET?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  BOT_TOKEN?: string;
  BOT_WEBHOOK_SECRET?: string;
  APP_URL?: string;
  CHANNEL_ID?: string;
  PREMIUM_STARS?: string;
  BOT_USERNAME?: string;
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function error(status: number, message: string): Response {
  return json({ error: message }, status);
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readJson<T>(request: Request, maxBytes = 512_000): Promise<T> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new HttpError(413, "body too large");
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, "body too large");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
