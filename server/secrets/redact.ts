
function redact(text: unknown, values: unknown[] = []): string {
  let out = String(text);
  for (const v of values) {
    if (typeof v === 'string' && v) out = out.split(v).join('[redacted]');
  }
  return out.replace(/[A-Za-z0-9_-]{30,}/g, '[redacted]');
}

export { redact };
