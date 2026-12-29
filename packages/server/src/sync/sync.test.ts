import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { MemoryStore } from "./memory-store.testutil.js";
import { StoreError } from "./types.js";
import type { SyncStore } from "./types.js";

const SECRET = "s3cret";
const USER_A = "aaaaaaaaaaaaaaa";
const USER_B = "bbbbbbbbbbbbbbb";
const NOW = Date.UTC(2026, 11, 23, 3, 0, 0);

function setup(store: SyncStore = new MemoryStore()) {
  const app = createApp(SECRET, "test", { syncStore: store, now: () => NOW });
  const call = (path: string, user: string | null, init: RequestInit = {}) =>
    app.request(path, {
      ...init,
      headers: {
        "X-Webhook-Secret": SECRET,
        ...(user ? { "X-User-Id": user } : {}),
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  const push = (user: string | null, body: unknown) =>
    call("/internal/sync/push", user, { method: "POST", body: JSON.stringify(body) });
  const pull = (user: string, cursor?: unknown, limit?: number) => {
    const q = new URLSearchParams();
    if (cursor) q.set("cursor", JSON.stringify(cursor));
    if (limit) q.set("limit", String(limit));
    return call(`/internal/sync/pull?${q}`, user);
  };
  const status = (user: string, cursor?: unknown) =>
    call(`/internal/sync/status${cursor ? `?cursor=${encodeURIComponent(JSON.stringify(cursor))}` : ""}`, user);
  return { app, store, push, pull, status, call };
}

const node = (id: string, updated_at = 1000, extra: Record<string, unknown> = {}) => ({
  id,
  name: `node-${id}`,
  owner: "me",
  updated_at,
  is_deleted: false,
  ...extra,
});
const tag = (id: string, normalized_name: string, updated_at = 1000, is_deleted = false) => ({
  id,
  name: normalized_name,
  normalized_name,
  updated_at,
  is_deleted,
});
const edge = (id: string, updated_at = 1000, extra: Record<string, unknown> = {}) => ({
  id,
  from_node_id: "N1",
  to_node_id: "N2",
  amount: 120,
  created_at: 500,
  executed_at: null,
  updated_at,
  is_deleted: false,
  ...extra,
});

describe("push：新增與 LWW", () => {
  it("新紀錄為 accepted，並可由 pull 取回（executed_at null 往返）", async () => {
    const { push, pull } = setup();
    const res = await push(USER_A, {
      nodes: [node("N1", 1000, { icon: "wallet", color: "#111" })],
      edges: [edge("E1", 1000, { memo: "午餐", tag_ids: ["T1"], items: [{ id: "I1", name: "麵", amount: 120 }] })],
      tags: [tag("T1", "餐飲")],
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.nodes).toEqual([{ id: "N1", status: "accepted" }]);
    expect(body.edges).toEqual([{ id: "E1", status: "accepted" }]);

    const got = await (await pull(USER_A)).json();
    expect(got.nodes[0]).toMatchObject({ id: "N1", icon: "wallet", color: "#111", owner: "me" });
    expect(got.edges[0]).toMatchObject({ id: "E1", executed_at: null, memo: "午餐", tag_ids: ["T1"] });
    expect(got.edges[0].items).toEqual([{ id: "I1", name: "麵", amount: 120 }]);
    expect(got.tags[0]).toMatchObject({ id: "T1", normalized_name: "餐飲" });
  });

  it("executed_at 有值時原樣往返；儲存層以 0 代表未執行", async () => {
    const { push, pull, store } = setup();
    await push(USER_A, { edges: [edge("E1", 1000, { executed_at: 777 }), edge("E2")] });
    const rows = (store as MemoryStore).dump("edges", USER_A);
    expect(rows.map((r) => r.executed_at)).toEqual([777, 0]);
    const got = await (await pull(USER_A)).json();
    expect(got.edges.map((e: { executed_at: number | null }) => e.executed_at)).toEqual([777, null]);
  });

  it("較舊或相等的 updated_at 回 stale 且不覆蓋；較新的 accepted", async () => {
    const { push, pull } = setup();
    await push(USER_A, { nodes: [node("N1", 2000, { name: "新" })] });

    const older = await (await push(USER_A, { nodes: [node("N1", 1000, { name: "舊" })] })).json();
    expect(older.nodes).toEqual([{ id: "N1", status: "stale" }]);
    const same = await (await push(USER_A, { nodes: [node("N1", 2000, { name: "同時" })] })).json();
    expect(same.nodes[0].status).toBe("stale");
    expect((await (await pull(USER_A)).json()).nodes[0].name).toBe("新");

    const newer = await (await push(USER_A, { nodes: [node("N1", 3000, { name: "更新" })] })).json();
    expect(newer.nodes[0].status).toBe("accepted");
    expect((await (await pull(USER_A)).json()).nodes[0].name).toBe("更新");
  });

  it("stale 只影響該筆，其餘照常寫入", async () => {
    const { push } = setup();
    await push(USER_A, { nodes: [node("N1", 2000)] });
    const res = await (await push(USER_A, { nodes: [node("N1", 1000), node("N2", 1000)] })).json();
    expect(res.nodes.map((r: { status: string }) => r.status)).toEqual(["stale", "accepted"]);
  });

  it("超前伺服器時間超過 5 分鐘的 updated_at 以伺服器時間取代", async () => {
    const { push, store } = setup();
    await push(USER_A, { nodes: [node("N1", NOW + 6 * 60 * 1000), node("N2", NOW + 4 * 60 * 1000)] });
    const rows = (store as MemoryStore).dump("nodes", USER_A);
    expect(rows.find((r) => r.client_id === "N1")?.updated_at).toBe(NOW);
    expect(rows.find((r) => r.client_id === "N2")?.updated_at).toBe(NOW + 4 * 60 * 1000);
  });

  it("同一次請求內同一 id 出現兩次：較舊的為 stale", async () => {
    const { push, pull } = setup();
    const res = await (await push(USER_A, { nodes: [node("N1", 2000, { name: "b" }), node("N1", 1000, { name: "a" })] })).json();
    expect(res.nodes.map((r: { status: string }) => r.status)).toEqual(["accepted", "stale"]);
    expect((await (await pull(USER_A)).json()).nodes[0].name).toBe("b");
  });

  it("軟刪除會保留墓碑並可被下載", async () => {
    const { push, pull } = setup();
    await push(USER_A, { edges: [edge("E1", 1000)] });
    await push(USER_A, { edges: [edge("E1", 2000, { is_deleted: true })] });
    const got = await (await pull(USER_A)).json();
    expect(got.edges).toHaveLength(1);
    expect(got.edges[0].is_deleted).toBe(true);
  });
});

describe("push：型別與範圍驗證", () => {
  it("錯誤型別標為 invalid，其餘照常處理", async () => {
    const { push, store } = setup();
    const res = await (
      await push(USER_A, {
        nodes: [
          node("N1"),
          node("N2", "abc" as unknown as number),
          node("N3", 1000, { owner: "bank" }),
          node("N4", 1000, { is_deleted: "no" }),
          { ...node("N5"), name: 123 },
          "not an object",
        ],
        edges: [edge("E1", 1000, { amount: "12" }), edge("E2", 1000, { amount: Infinity }), edge("E3", 1000, { executed_at: 0 })],
      })
    ).json();
    expect(res.nodes.map((r: { status: string }) => r.status)).toEqual([
      "accepted", "invalid", "invalid", "invalid", "invalid", "invalid",
    ]);
    expect(res.edges.map((r: { status: string }) => r.status)).toEqual(["invalid", "invalid", "invalid"]);
    expect((store as MemoryStore).dump("nodes", USER_A)).toHaveLength(1);
  });

  it("不安全的 id（含引號或空白）一律 invalid，且不回傳該 id", async () => {
    const { push } = setup();
    const res = await (await push(USER_A, { nodes: [node('x" || 1=1 || "')] })).json();
    expect(res.nodes).toEqual([{ id: null, status: "invalid" }]);
  });

  it("超出長度或數量限制為 invalid", async () => {
    const { push } = setup();
    const res = await (
      await push(USER_A, {
        nodes: [node("N1", 1000, { name: "x".repeat(201) })],
        edges: [edge("E1", 1000, { memo: "x".repeat(2001) }), edge("E2", 1000, { tag_ids: Array(101).fill("T") })],
      })
    ).json();
    expect(res.nodes[0].status).toBe("invalid");
    expect(res.edges.map((r: { status: string }) => r.status)).toEqual(["invalid", "invalid"]);
  });

  it("請求格式錯誤回 400", async () => {
    const { push, call } = setup();
    expect((await push(USER_A, [1, 2])).status).toBe(400);
    expect((await push(USER_A, { nodes: "x" })).status).toBe(400);
    expect((await push(USER_A, { nodes: Array.from({ length: 201 }, (_, i) => node(`N${i}`)) })).status).toBe(400);
    const bad = await call("/internal/sync/push", USER_A, { method: "POST", body: "{not json" });
    expect(bad.status).toBe(400);
  });

  it("過大的請求內容回 413", async () => {
    const { call } = setup();
    const res = await call("/internal/sync/push", USER_A, {
      method: "POST",
      body: JSON.stringify({ nodes: [], pad: "x".repeat(5 * 1024 * 1024) }),
    });
    expect(res.status).toBe(413);
  });
});

describe("push：標籤去重", () => {
  it("同名但 id 不同的未刪除標籤回 duplicate_tag 並指出正規標籤", async () => {
    const { push } = setup();
    await push(USER_A, { tags: [tag("T1", "餐飲")] });
    const res = await (await push(USER_A, { tags: [tag("T2", "餐飲")] })).json();
    expect(res.tags).toEqual([{ id: "T2", status: "duplicate_tag", canonical: "T1" }]);
  });

  it("同一 id 更新自己、或同名但已刪除，不算重複", async () => {
    const { push } = setup();
    await push(USER_A, { tags: [tag("T1", "餐飲", 1000)] });
    expect((await (await push(USER_A, { tags: [tag("T1", "餐飲", 2000)] })).json()).tags[0].status).toBe("accepted");
    expect((await (await push(USER_A, { tags: [tag("T2", "餐飲", 3000, true)] })).json()).tags[0].status).toBe("accepted");
  });

  it("原標籤刪除後，同名新標籤可建立", async () => {
    const { push } = setup();
    await push(USER_A, { tags: [tag("T1", "餐飲", 1000)] });
    await push(USER_A, { tags: [tag("T1", "餐飲", 2000, true)] });
    expect((await (await push(USER_A, { tags: [tag("T2", "餐飲", 3000)] })).json()).tags[0].status).toBe("accepted");
  });

  it("同一次請求內兩個同名標籤：第二個為 duplicate_tag", async () => {
    const { push } = setup();
    const res = await (await push(USER_A, { tags: [tag("T1", "交通"), tag("T2", "交通")] })).json();
    expect(res.tags.map((r: { status: string }) => r.status)).toEqual(["accepted", "duplicate_tag"]);
  });

  it("不同使用者可有同名標籤", async () => {
    const { push } = setup();
    await push(USER_A, { tags: [tag("T1", "餐飲")] });
    expect((await (await push(USER_B, { tags: [tag("T1", "餐飲")] })).json()).tags[0].status).toBe("accepted");
  });
});

describe("跨使用者隔離", () => {
  it("B 使用 A 的 client_id 只會建立自己的紀錄，不會改到 A 的", async () => {
    const { push, pull } = setup();
    await push(USER_A, { nodes: [node("N1", 1000, { name: "A的" })] });
    const res = await (await push(USER_B, { nodes: [node("N1", 5000, { name: "B的" })] })).json();
    expect(res.nodes[0].status).toBe("accepted");
    expect((await (await pull(USER_A)).json()).nodes[0].name).toBe("A的");
    expect((await (await pull(USER_B)).json()).nodes[0].name).toBe("B的");
  });

  it("pull 與 status 只看得到自己的資料", async () => {
    const { push, pull, status } = setup();
    await push(USER_A, { nodes: [node("N1"), node("N2")] });
    expect((await (await pull(USER_B)).json()).nodes).toEqual([]);
    expect((await (await status(USER_B)).json()).total).toBe(0);
    expect((await (await status(USER_A)).json()).total).toBe(2);
  });
});

describe("pull：游標與分頁", () => {
  async function drain(pull: ReturnType<typeof setup>["pull"], limit: number) {
    const seen: string[] = [];
    let cursor: unknown;
    let pages = 0;
    for (;;) {
      const page = await (await pull(USER_A, cursor, limit)).json();
      pages++;
      seen.push(...page.nodes.map((n: { id: string }) => n.id));
      cursor = page.cursor;
      if (!page.hasMore) break;
      if (pages > 50) throw new Error("pagination did not terminate");
    }
    return { seen, cursor };
  }

  it("分頁下載不重複、不漏", async () => {
    const { push, pull } = setup();
    const ids = ["N1", "N2", "N3", "N4", "N5"];
    for (const id of ids) await push(USER_A, { nodes: [node(id)] });
    const { seen } = await drain(pull, 2);
    expect(seen).toEqual(ids);
  });

  it("同毫秒的紀錄也不會重複或遺漏", async () => {
    const { push, pull } = setup(new MemoryStore({ sameMs: true }));
    const ids = ["N1", "N2", "N3", "N4", "N5", "N6", "N7"];
    await push(USER_A, { nodes: ids.map((id) => node(id)) });
    const { seen } = await drain(pull, 3);
    expect([...seen].sort()).toEqual(ids);
    expect(new Set(seen).size).toBe(ids.length);
  });

  it("游標為伺服器的原字串，往返不被改格式；之後只回新的變更", async () => {
    const { push, pull } = setup();
    await push(USER_A, { nodes: [node("N1")] });
    const first = await (await pull(USER_A)).json();
    expect(first.cursor.nodes.u).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const again = await (await pull(USER_A, first.cursor)).json();
    expect(again.nodes).toEqual([]);
    expect(again.cursor).toEqual(first.cursor);

    await push(USER_A, { nodes: [node("N2")] });
    const next = await (await pull(USER_A, first.cursor)).json();
    expect(next.nodes.map((n: { id: string }) => n.id)).toEqual(["N2"]);
  });

  it("改成 ISO 的 T 分隔格式的游標會被拒絕（避免靜默漏資料）", async () => {
    const { pull } = setup();
    const res = await pull(USER_A, { nodes: { u: "2026-01-01T00:00:01.123Z", id: "r00000000000001" } });
    expect(res.status).toBe(400);
  });

  it("游標與 limit 格式錯誤回 400；limit 超過上限會被截斷", async () => {
    const { call } = setup();
    expect((await call("/internal/sync/pull?cursor=%7Bbad", USER_A)).status).toBe(400);
    expect((await call("/internal/sync/pull?cursor=" + encodeURIComponent('{"nodes":{"u":"x\\"","id":"1"}}'), USER_A)).status).toBe(400);
    expect((await call("/internal/sync/pull?limit=0", USER_A)).status).toBe(400);
    expect((await call("/internal/sync/pull?limit=abc", USER_A)).status).toBe(400);
    expect((await call("/internal/sync/pull?limit=99999", USER_A)).status).toBe(200);
  });
});

describe("status：遠端領先筆數", () => {
  it("沒有游標回全部筆數；用 pull 取得的游標後為 0", async () => {
    const { push, pull, status } = setup();
    await push(USER_A, { nodes: [node("N1")], edges: [edge("E1")], tags: [tag("T1", "x")] });
    expect(await (await status(USER_A)).json()).toEqual({ nodes: 1, edges: 1, tags: 1, total: 3 });
    const cursor = (await (await pull(USER_A)).json()).cursor;
    expect((await (await status(USER_A, cursor)).json()).total).toBe(0);
  });

  it("別的裝置再上傳後，領先筆數增加", async () => {
    const { push, pull, status } = setup();
    await push(USER_A, { nodes: [node("N1")] });
    const cursor = (await (await pull(USER_A)).json()).cursor;
    await push(USER_A, { nodes: [node("N2"), node("N1", 2000, { name: "改" })], edges: [edge("E1")] });
    expect(await (await status(USER_A, cursor)).json()).toEqual({ nodes: 2, edges: 1, tags: 0, total: 3 });
  });

  it("同毫秒下，已 pull 過的紀錄不算領先", async () => {
    const { push, pull, status } = setup(new MemoryStore({ sameMs: true }));
    await push(USER_A, { nodes: [node("N1"), node("N2"), node("N3")] });
    const cursor = (await (await pull(USER_A, undefined, 2)).json()).cursor;
    expect((await (await status(USER_A, cursor)).json()).total).toBe(1);
  });

  it("游標格式錯誤回 400", async () => {
    const { call } = setup();
    expect((await call("/internal/sync/status?cursor=nope", USER_A)).status).toBe(400);
  });
});

describe("存取控制與錯誤處理", () => {
  it("沒有登入身分回 401，且不碰儲存層", async () => {
    const store = new MemoryStore();
    const { push, call } = setup(store);
    expect((await push(null, { nodes: [node("N1")] })).status).toBe(401);
    expect((await call("/internal/sync/pull", null)).status).toBe(401);
    expect((await call("/internal/sync/status", null)).status).toBe(401);
    expect(store.calls.create).toBe(0);
  });

  it("使用者 id 格式不對（可能被拿來注入 filter）回 401", async () => {
    const { call } = setup();
    expect((await call("/internal/sync/pull", 'abc" || 1=1')).status).toBe(401);
  });

  it("沒有密鑰回 403", async () => {
    const { app } = setup();
    const res = await app.request("/internal/sync/pull", { headers: { "X-User-Id": USER_A } });
    expect(res.status).toBe(403);
  });

  it("未設定儲存層時回 503，其他路由不受影響", async () => {
    const app = createApp(SECRET);
    const headers = { "X-Webhook-Secret": SECRET, "X-User-Id": USER_A };
    expect((await app.request("/internal/sync/pull", { headers })).status).toBe(503);
    expect((await app.request("/internal/health", { headers })).status).toBe(200);
  });

  it("儲存層錯誤回 502，不洩漏內部訊息", async () => {
    const broken = new MemoryStore();
    broken.listChanges = async () => {
      throw new StoreError("secret detail: password=hunter2");
    };
    const { pull } = setup(broken);
    const res = await pull(USER_A);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("hunter2");
  });
});
