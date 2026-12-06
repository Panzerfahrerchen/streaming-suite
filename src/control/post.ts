// A non-2xx answer to postJson; `status` is the HTTP status (0 when there was no answer object).
export class PostError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('request failed');
    this.name = 'PostError';
    this.status = status;
  }
}

// POST JSON and reject on a non-2xx answer, so callers can tell success from failure.
export async function postJson(url: string, body?: unknown): Promise<Response> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!res || !res.ok) throw new PostError(res ? res.status : 0);
  return res;
}
