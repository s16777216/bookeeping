import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const SECRET = "test-secret";
const app = createApp(SECRET);

function request(path: string, headers: Record<string, string> = {}) {
  return app.request(path, { headers });
}

describe("來源密鑰驗證", () => {
  it("沒帶密鑰回 403", async () => {
    expect((await request("/internal/health")).status).toBe(403);
  });

  it("密鑰錯誤回 403", async () => {
    const res = await request("/internal/health", { "X-Webhook-Secret": "wrong" });
    expect(res.status).toBe(403);
  });

  it("長度不同的密鑰回 403（不拋出例外）", async () => {
    const res = await request("/internal/health", { "X-Webhook-Secret": "x" });
    expect(res.status).toBe(403);
  });

  it("密鑰正確回 200", async () => {
    const res = await request("/internal/health", { "X-Webhook-Secret": SECRET });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: "dev" });
  });

  it("health 回傳建置時的版本", async () => {
    const res = await createApp(SECRET, "abc1234").request("/internal/health", {
      headers: { "X-Webhook-Secret": SECRET },
    });
    expect(await res.json()).toEqual({ ok: true, version: "abc1234" });
  });

  it("伺服器未設定密鑰時一律拒絕，即使請求也沒帶", async () => {
    const open = createApp("");
    const res = await open.request("/internal/health");
    expect(res.status).toBe(403);
  });
});

describe("需登入的路由", () => {
  it("沒有 X-User-Id 回 401", async () => {
    const res = await request("/internal/me", { "X-Webhook-Secret": SECRET });
    expect(res.status).toBe(401);
  });

  it("X-User-Id 為空字串（PocketBase 對未登入者的傳法）回 401", async () => {
    const res = await request("/internal/me", { "X-Webhook-Secret": SECRET, "X-User-Id": "" });
    expect(res.status).toBe(401);
  });

  it("有 X-User-Id 時回傳該使用者", async () => {
    const res = await request("/internal/me", { "X-Webhook-Secret": SECRET, "X-User-Id": "abc123" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "abc123" });
  });

  it("沒有密鑰時，即使帶了 X-User-Id 也不能通過", async () => {
    const res = await request("/internal/me", { "X-User-Id": "abc123" });
    expect(res.status).toBe(403);
  });
});
