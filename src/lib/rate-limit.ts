/**
 * Minimal in-memory fixed-window limiter (single instance only).
 * Swap for Redis/Upstash when running more than one server process.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function hit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

export function clear(key: string): void {
  buckets.delete(key);
}
