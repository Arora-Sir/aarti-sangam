import { describe, expect, it } from "vitest";
import { clientKey, expiresAt, hit, peek, type GuardPolicy, type GuardWindow } from "./guard";

const policy: GuardPolicy = { limit: 3, windowMs: 10_000, lockMs: 60_000 };

function run(times: number, start = 0, from?: GuardWindow) {
  let w = from;
  let last = hit(w, start, policy);
  w = last.window;
  for (let i = 1; i < times; i++) {
    last = hit(w, start + i, policy);
    w = last.window;
  }
  return last;
}

describe("hit", () => {
  it("allows events up to the limit", () => {
    expect(run(3).allowed).toBe(true);
  });

  it("locks out on the event after the limit", () => {
    const r = run(4);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterMs).toBe(60_000);
  });

  it("refuses during the lockout without counting more", () => {
    const locked = run(4).window;
    const again = hit(locked, 5_000, policy);
    expect(again.allowed).toBe(false);
    expect(again.window.count).toBe(locked.count);
    expect(again.retryAfterMs).toBe(locked.lockedUntil - 5_000);
  });

  it("starts clean once the lockout has passed", () => {
    const locked = run(4).window;
    const later = hit(locked, locked.lockedUntil + 1, policy);
    expect(later.allowed).toBe(true);
    expect(later.window.count).toBe(1);
    expect(later.window.lockedUntil).toBe(0);
  });

  it("resets the count when the window runs out", () => {
    const w = run(3).window;
    expect(hit(w, 10_000, policy).window.count).toBe(1);
  });
});

describe("peek", () => {
  it("reports a lockout without counting", () => {
    const locked = run(4).window;
    const r = peek(locked, 1_000);
    expect(r.allowed).toBe(false);
    expect(r.window).toBe(locked);
  });

  it("allows an unknown client and a client past the lockout", () => {
    expect(peek(undefined, 0).allowed).toBe(true);
    const locked = run(4).window;
    expect(peek(locked, locked.lockedUntil).allowed).toBe(true);
  });
});

describe("expiresAt", () => {
  it("covers the longer of the window and the lockout", () => {
    expect(expiresAt({ count: 1, start: 100, lockedUntil: 0 }, policy)).toBe(10_100);
    expect(expiresAt(run(4).window, policy)).toBeGreaterThanOrEqual(60_000);
  });
});

describe("clientKey", () => {
  it("keeps an IPv4 address as it is", () => {
    expect(clientKey("203.0.113.9")).toBe("203.0.113.9");
  });

  it("unwraps an IPv4 address mapped into IPv6", () => {
    expect(clientKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
  });

  it("groups an IPv6 client by its /64", () => {
    const a = clientKey("2001:db8:abcd:12:1:2:3:4");
    expect(a).toBe("2001:0db8:abcd:0012::/64");
    expect(clientKey("2001:DB8:ABCD:12:ffff:ffff:ffff:ffff")).toBe(a);
  });

  it("expands a compressed IPv6 address", () => {
    expect(clientKey("2001:db8::1")).toBe("2001:0db8:0000:0000::/64");
    expect(clientKey("::1")).toBe("0000:0000:0000:0000::/64");
  });

  it("gives missing addresses one shared key", () => {
    expect(clientKey(null)).toBe("unknown");
    expect(clientKey("")).toBe("unknown");
  });
});
