// Helpers for `catch (e)`: under `strict`, `e` is `unknown`. Errors from our own code and from Node
// are Error objects; anything else carries no message or code.
export function errorMessage(e: unknown): string | undefined {
  if (e instanceof Error) return e.message;
  const message = typeof e === 'object' && e !== null ? (e as { message?: unknown }).message : undefined; // a thrown plain object can carry one too
  return typeof message === 'string' ? message : undefined;
}

export function errorCode(e: unknown): string | undefined {
  const code = typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined; // Node errors carry a string `code`; read it without assuming the shape
  return typeof code === 'string' ? code : undefined;
}
