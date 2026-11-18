import { DurableObject } from "cloudflare:workers";
import { expiresAt, hit, peek, type GuardPolicy, type GuardWindow } from "@aarti/shared";
import type { Env } from "./room";

export interface GuardAnswer {
  allowed: boolean;
  retryAfterSec: number;
}

/** One client address. Counts events, starts lockouts and deletes itself once nothing is left to remember. */
export class Guard extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const { op, policy } = (await req.json()) as { op: "peek" | "hit"; policy: GuardPolicy };
    const now = Date.now();
    const stored = await this.ctx.storage.get<GuardWindow>("w");
    const result = op === "hit" ? hit(stored, now, policy) : peek(stored, now);
    if (op === "hit") {
      await this.ctx.storage.put("w", result.window);
      await this.ctx.storage.setAlarm(expiresAt(result.window, policy) + 1000);
    }
    return Response.json({ allowed: result.allowed, retryAfterSec: Math.ceil(result.retryAfterMs / 1000) } satisfies GuardAnswer);
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

/** Asks the Guard for one client and one kind of event. */
export async function ask(env: Env, kind: string, client: string, op: "peek" | "hit", policy: GuardPolicy): Promise<GuardAnswer> {
  const stub = env.GUARD.get(env.GUARD.idFromName(`${kind}:${client}`));
  const res = await stub.fetch("https://guard/", { method: "POST", body: JSON.stringify({ op, policy }) });
  return (await res.json()) as GuardAnswer;
}
