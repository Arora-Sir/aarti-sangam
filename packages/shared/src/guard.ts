/** A fixed window of events for one client, plus the time until which it is locked out. */
export interface GuardWindow {
  count: number;
  start: number;
  lockedUntil: number;
}

export interface GuardPolicy {
  /** Events allowed inside one window. The next one triggers the lockout. */
  limit: number;
  windowMs: number;
  lockMs: number;
}

export interface GuardResult {
  window: GuardWindow;
  allowed: boolean;
  retryAfterMs: number;
}

const MINUTE = 60_000;

/** Wrong family passcodes. Only failures are counted, and a locked client is refused even with the right passcode. */
export const PASSCODE_POLICY: GuardPolicy = { limit: 8, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE };
/** Rooms created per client. Keeps one address from filling storage on an open deployment. */
export const CREATE_POLICY: GuardPolicy = { limit: 20, windowMs: 60 * MINUTE, lockMs: 60 * MINUTE };
/** Lookups and joins that named a room which does not exist. Only these misses count, so phones reconnecting to a live room are never limited. */
export const PROBE_POLICY: GuardPolicy = { limit: 30, windowMs: MINUTE, lockMs: 5 * MINUTE };

const fresh = (now: number): GuardWindow => ({ count: 0, start: now, lockedUntil: 0 });

/** Reads the state without counting an event. */
export function peek(w: GuardWindow | undefined, now: number): GuardResult {
  const window = w ?? fresh(now);
  const locked = window.lockedUntil > now;
  return { window, allowed: !locked, retryAfterMs: locked ? window.lockedUntil - now : 0 };
}

/** Counts one event. Crossing the limit starts a lockout, and events during a lockout are refused without being counted. */
export function hit(w: GuardWindow | undefined, now: number, policy: GuardPolicy): GuardResult {
  if (w && w.lockedUntil > now) return { window: w, allowed: false, retryAfterMs: w.lockedUntil - now };
  const base = !w || now - w.start >= policy.windowMs || w.lockedUntil > 0 ? fresh(now) : w;
  const window = { ...base, count: base.count + 1 };
  if (window.count > policy.limit) {
    window.lockedUntil = now + policy.lockMs;
    return { window, allowed: false, retryAfterMs: policy.lockMs };
  }
  return { window, allowed: true, retryAfterMs: 0 };
}

/** When a stored window no longer matters and its storage can be freed. */
export function expiresAt(w: GuardWindow, policy: GuardPolicy): number {
  return Math.max(w.start + policy.windowMs, w.lockedUntil);
}

/**
 * One key per client address. An IPv6 client can pick any address inside its /64, so only the first four groups count.
 * NOTE: The key comes from the connecting address, which a visitor cannot change with a private window, cleared storage or a new browser.
 */
export function clientKey(ip: string | null | undefined): string {
  if (!ip) return "unknown";
  let addr = ip.trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(addr);
  if (mapped) return mapped[1] as string;
  if (!addr.includes(":")) return addr;
  const [head = "", tail] = addr.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  addr = [...left, ...Array<string>(gap).fill("0"), ...right].slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
  return `${addr}::/64`;
}
