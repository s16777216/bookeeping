import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";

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

export function createApp(internalSecret: string, version = "dev") {
  return new Hono<Env>()
    .use("/internal/*", requireInternalSecret(internalSecret))
    .get("/internal/health", (c) => c.json({ ok: true, version }))
    .get("/internal/me", requireAuth, (c) => c.json({ userId: c.get("userId") }));
}

export type AppType = ReturnType<typeof createApp>;
