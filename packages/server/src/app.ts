import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { clampLimit, pull, push, status, type SyncDeps } from "./sync/service.js";
import { StoreError, type SyncStore } from "./sync/types.js";
import { isPbId, parseCursor } from "./sync/validate.js";

type Env = {
  Variables: {
    userId: string;
  };
};

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** 只接受來自 PocketBase 轉接層、帶有共用密鑰的請求 */
function requireInternalSecret(secret: string) {
  return createMiddleware<Env>(async (c, next) => {
    const provided = c.req.header("X-Webhook-Secret") ?? "";
    if (!secret || !safeEqual(provided, secret)) {
      return c.json({ error: "Forbidden" }, 403);
    }
    await next();
  });
}

/** 需登入的路由：PocketBase 已解析身分並以 X-User-Id 傳入，未登入為空字串 */
const requireAuth = createMiddleware<Env>(async (c, next) => {
  const userId = c.req.header("X-User-Id");
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  c.set("userId", userId);
  await next();
});

export interface AppDeps {
  /** 同步用的資料存取；未提供時 /internal/sync/* 回 503 */
  syncStore?: SyncStore;
  now?: () => number;
}

/** 上傳內容大小上限（200 筆 × 三種，含品項明細） */
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export function createApp(internalSecret: string, version = "dev", deps: AppDeps = {}) {
  const syncDeps = (): SyncDeps | null =>
    deps.syncStore ? { store: deps.syncStore, now: deps.now ?? Date.now } : null;

  /** 同步路由共用：需登入、PocketBase 使用者 id 格式正確、已設定儲存層 */
  const requireSync = createMiddleware<Env>(async (c, next) => {
    if (!isPbId(c.get("userId"))) return c.json({ error: "Unauthorized" }, 401);
    if (!syncDeps()) return c.json({ error: "Sync is not configured" }, 503);
    await next();
  });

  return new Hono<Env>()
    .use("/internal/*", requireInternalSecret(internalSecret))
    .onError((err, c) => {
      // 儲存層錯誤不把細節回給瀏覽器，只留在伺服器 log
      if (err instanceof StoreError) {
        console.error("sync store error:", err.message);
        return c.json({ error: "Upstream error" }, 502);
      }
      console.error("unhandled error:", err);
      return c.json({ error: "Internal error" }, 500);
    })
    .get("/internal/health", (c) => c.json({ ok: true, version }))
    .get("/internal/me", requireAuth, (c) => c.json({ userId: c.get("userId") }))
    .post(
      "/internal/sync/push",
      requireAuth,
      requireSync,
      bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "Payload too large" }, 413) }),
      async (c) => {
        let body: unknown;
        try {
          body = await c.req.json();
        } catch {
          return c.json({ error: "Invalid JSON" }, 400);
        }
        const outcome = await push(c.get("userId"), body, syncDeps()!);
        return outcome.ok ? c.json(outcome.response) : c.json({ error: outcome.error }, 400);
      },
    )
    .get("/internal/sync/pull", requireAuth, requireSync, async (c) => {
      const cursor = parseCursor(c.req.query("cursor"));
      const limit = clampLimit(c.req.query("limit"));
      if (!cursor) return c.json({ error: "Invalid cursor" }, 400);
      if (limit === null) return c.json({ error: "Invalid limit" }, 400);
      return c.json(await pull(c.get("userId"), cursor, limit, syncDeps()!));
    })
    .get("/internal/sync/status", requireAuth, requireSync, async (c) => {
      const cursor = parseCursor(c.req.query("cursor"));
      if (!cursor) return c.json({ error: "Invalid cursor" }, 400);
      return c.json(await status(c.get("userId"), cursor, syncDeps()!));
    });
}

export type AppType = ReturnType<typeof createApp>;
