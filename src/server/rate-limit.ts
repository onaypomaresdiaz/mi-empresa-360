/**
 * Limitador de tasa anti-abuso en memoria por ventana deslizante (CA-16.8: máx. 5 pedidos/min por IP).
 */
interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export function checkSlidingWindowRateLimit(opts: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - opts.windowMs;
  const bucket = buckets.get(opts.key) || { timestamps: [] };

  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= opts.maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + opts.windowMs - now) / 1000));
    buckets.set(opts.key, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  buckets.set(opts.key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, opts.maxRequests - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function extractClientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}
