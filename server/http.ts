import type { IncomingMessage } from 'node:http';

// api.ts's body parser: reads the request body and calls back with an error, or with the parsed JSON
// (an empty body is {}). Passed to the route modules so they share one implementation.
export type CollectBody = (req: IncomingMessage, cb: (err: Error | null, body?: unknown) => void) => void;

// The slice of fetch the Twitch and migration code uses: the real fetch fits, and tests pass a fake.
export interface HttpResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}
export interface HttpInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}
export type FetchFn = (url: string, init?: HttpInit) => Promise<HttpResponse>;
