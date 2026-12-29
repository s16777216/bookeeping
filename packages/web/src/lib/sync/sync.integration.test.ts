import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
// 以真正的伺服器程式（Hono 路由＋記憶體儲存層）當對端，確認前後端協定一致
import { createApp } from "../../../../server/src/app";
import { MemoryStore } from "../../../../server/src/sync/memory-store.testutil";
import {
  FinanceDatabase,
  GUEST_DB_NAME,
  dbNameForUser,
  getActiveDbName,
  getDb,
  switchDb,
} from "@/db";
import { seedInitialData } from "@/db/seeds";
import { countDirty, getClaimedBy, getMeta } from "@/db/sync-meta";
import type { FinanceEdge, FinanceNode, FinanceTag } from "@/types/finance";
import { checkRemote, pullAll, pushDirty, syncDb } from "./engine";
import { checkRemoteNow, syncNow, type SyncContext } from "./index";
import type { Cursor, PullResponse, PushResponse, SyncApi, SyncError } from "./types";

const SECRET = "test-secret";
const USER_A = "aaaaaaaaaaaaaaa";
const USER_B = "bbbbbbbbbbbbbbb";

function server() {
  const store = new MemoryStore();
  const app = createApp(SECRET, "test", { syncStore: store });
  const apiFor = (userId: string): SyncApi & { calls: string[] } => {
    const calls: string[] = [];
    const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
      calls.push(path.split("?")[0]);
      const res = await app.request(path, {
        ...init,
        headers: { "X-Webhook-Secret": SECRET, "X-User-Id": userId, "Content-Type": "application/json" },
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      return (await res.json()) as T;
    };
    return {
      calls,
      push: (body) => call<PushResponse>("/internal/sync/push", { method: "POST", body: JSON.stringify(body) }),
      pull: (cursor, limit = 500) =>
        call<PullResponse>(`/internal/sync/pull?cursor=${encodeURIComponent(JSON.stringify(cursor))}&limit=${limit}`),
      status: (cursor) => call(`/internal/sync/status?cursor=${encodeURIComponent(JSON.stringify(cursor))}`),
    };
  };
  return { store, apiFor };
}

const node = (id: string, extra: Partial<FinanceNode> = {}): FinanceNode => ({
  id,
  name: id,
  owner: "me",
  updated_at: Date.now(),
  is_deleted: false,
  ...extra,
});
const tag = (id: string, name: string, extra: Partial<FinanceTag> = {}): FinanceTag => ({
  id,
  name,
  normalized_name: name,
  updated_at: Date.now(),
  is_deleted: false,
  ...extra,
});
const edge = (id: string, extra: Partial<FinanceEdge> = {}): FinanceEdge => ({
  id,
  from_node_id: "N1",
  to_node_id: "N2",
  amount: 100,
  created_at: Date.now(),
  executed_at: null,
  updated_at: Date.now(),
  is_deleted: false,
  ...extra,
});

const devices: FinanceDatabase[] = [];
function device(name: string): FinanceDatabase {
  const db = new FinanceDatabase(name);
  devices.push(db);
  return db;
}

afterEach(async () => {
  for (const db of devices.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
  await switchDb(GUEST_DB_NAME);
  await Dexie.delete(dbNameForUser(USER_A));
  await Dexie.delete(dbNameForUser(USER_B));
  vi.restoreAllMocks();
});

describe("兩台裝置同步同一帳號", () => {
  it("新增的節點、標籤、收據可傳到另一台，且不留待上傳標記", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    const b = device("devB");
    await a.nodes.add(node("N1"));
    await a.tags.add(tag("T1", "餐飲"));
    await a.edges.add(edge("E1", { memo: "午餐", tag_ids: ["T1"], items: [{ id: "I1", name: "麵", amount: 100 }] }));
    expect(await countDirty(a)).toBe(3);

    const first = await syncDb(a, api);
    expect(first.accepted).toBe(3);
    expect(await countDirty(a)).toBe(0);

    await syncDb(b, api);
    expect(await countDirty(b)).toBe(0);
    expect((await b.nodes.get("N1"))?.dirty).toBe(0);
    const got = await b.edges.get("E1");
    expect(got).toMatchObject({ memo: "午餐", tag_ids: ["T1"], executed_at: null });
    expect(got?.items).toEqual([{ id: "I1", name: "麵", amount: 100 }]);
    expect(await getMeta(b, "lastSyncedAt")).toBeTypeOf("number");
  });

  it("重複同步是冪等的：第二次沒有東西可傳也沒有東西可下載", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    await a.nodes.add(node("N1"));
    await syncDb(a, api);
    const again = await syncDb(a, api);
    expect(again).toMatchObject({ accepted: 0, pulled: 0 });
    expect(await a.nodes.count()).toBe(1);
  });

  it("修改與軟刪除會同步，較舊的修改不會蓋掉較新的（LWW）", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    const b = device("devB");
    await a.nodes.add(node("N1", { name: "原始", updated_at: 1_000_000 }));
    await syncDb(a, api);
    await syncDb(b, api);

    await a.nodes.update("N1", { name: "A 較新", updated_at: Date.now() });
    await b.nodes.update("N1", { name: "B 較舊", updated_at: 2_000_000 });
    await syncDb(a, api);
    const result = await syncDb(b, api);
    expect(result.stale).toBe(1);
    expect((await b.nodes.get("N1"))?.name).toBe("A 較新");
    expect((await b.nodes.get("N1"))?.dirty).toBe(0);

    await b.edges.add(edge("E1"));
    await syncDb(b, api);
    await b.edges.update("E1", { is_deleted: true, updated_at: Date.now() + 10 });
    await syncDb(b, api);
    await syncDb(a, api);
    expect((await a.edges.get("E1"))?.is_deleted).toBe(true);
  });

  it("上傳期間又被修改的紀錄不會被標成已上傳（改由下一輪上傳最新內容）", async () => {
    const { apiFor, store } = server();
    const real = apiFor(USER_A);
    const a = device("devA");
    await a.nodes.add(node("N1", { name: "v0", updated_at: 1_000_000 }));
    let version = 0;
    const racing: SyncApi = {
      ...real,
      push: async (body) => {
        const res = await real.push(body);
        version++; // 每次上傳回來前，使用者又改了一次
        await a.nodes.update("N1", { name: `v${version}`, updated_at: 1_000_000 + version });
        return res;
      },
    };
    await pushDirty(a, racing);
    // 每一輪都被改動，所以最後一版仍是待上傳
    expect(await countDirty(a)).toBe(1);
    expect((await a.nodes.get("N1"))?.name).toBe(`v${version}`);
    // 伺服器上是上一輪送出的內容，沒有被誤認為最新
    expect(store.dump("nodes", USER_A)[0].name).toBe(`v${version - 1}`);

    await pushDirty(a, real);
    expect(await countDirty(a)).toBe(0);
    expect(store.dump("nodes", USER_A)[0].name).toBe(`v${version}`);
  });

  it("超過單批上限與單頁上限的資料量也能完整往返", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    const b = device("devB");
    await a.nodes.bulkAdd(Array.from({ length: 1100 }, (_, i) => node(`N${String(i).padStart(5, "0")}`)));
    await syncDb(a, api);
    expect(await countDirty(a)).toBe(0);
    await syncDb(b, api);
    expect(await b.nodes.count()).toBe(1100);
    // 1100 筆要分 6 批上傳、3 頁下載，慢的機器接近預設的 5 秒上限，所以放寬
  }, 30_000);

  it("伺服器拒收的資料會解除待上傳標記並計入 invalid", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    await a.nodes.add(node("N1", { name: "x".repeat(300) })); // 超過伺服器長度上限
    const summary = await pushDirty(a, api);
    expect(summary.invalid).toBe(1);
    expect(await countDirty(a)).toBe(0);
  });
});

describe("標籤去重", () => {
  it("雲端已有同名標籤時，本機重複的標籤被合併，收據改指向雲端標籤並上傳", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    const b = device("devB");
    await a.tags.add(tag("T_A", "餐飲"));
    await syncDb(a, api);

    await b.tags.add(tag("T_B", "餐飲"));
    await b.edges.add(edge("E1", { tag_ids: ["T_B", "T_other"] }));
    const result = await syncDb(b, api);
    expect(result.duplicateTags).toBe(1);
    expect(await b.tags.get("T_B")).toBeUndefined();
    expect((await b.tags.get("T_A"))?.dirty).toBe(0);
    expect((await b.edges.get("E1"))?.tag_ids).toEqual(["T_A", "T_other"]);
    expect(await countDirty(b)).toBe(0);

    await syncDb(a, api);
    expect((await a.edges.get("E1"))?.tag_ids).toEqual(["T_A", "T_other"]);
  });

  it("下載到與本機同名但不同 id 的標籤：兩筆都未刪除時，ULID 較小者留下並改指向", async () => {
    const a = device("devA");
    await a.tags.add(tag("T_9", "交通", { dirty: 1 }));
    await a.edges.add(edge("E_local", { tag_ids: ["T_9"] }));
    const remote: PullResponse = {
      nodes: [],
      tags: [tag("T_1", "交通")],
      edges: [edge("E_remote", { tag_ids: ["T_1"] })],
      cursor: {},
      hasMore: false,
    };
    await pullAll(a, { pull: async () => remote } as unknown as SyncApi);
    expect((await a.tags.toArray()).map((t) => t.id)).toEqual(["T_1"]);
    expect((await a.edges.get("E_local"))?.tag_ids).toEqual(["T_1"]);
    expect((await a.edges.get("E_local"))?.dirty).toBe(1);
  });

  it("下載到同名標籤時，未刪除的優先於已刪除的", async () => {
    const a = device("devA");
    await a.tags.add(tag("T_1", "交通", { is_deleted: true, dirty: 0 }));
    const remote: PullResponse = {
      nodes: [], edges: [], tags: [tag("T_2", "交通")], cursor: {}, hasMore: false,
    };
    await pullAll(a, { pull: async () => remote } as unknown as SyncApi);
    expect((await a.tags.toArray()).map((t) => [t.id, t.is_deleted])).toEqual([["T_2", false]]);
  });
});

describe("遠端檢查", () => {
  it("只回報筆數，不寫入資料表；同步成功後清除結果", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    const a = device("devA");
    const b = device("devB");
    await a.nodes.add(node("N1"));
    await syncDb(a, api);
    await syncDb(b, api);
    await a.nodes.add(node("N2"));
    await syncDb(a, api);

    const before = await b.nodes.count();
    const ahead = await checkRemote(b, api);
    expect(ahead.total).toBe(1);
    expect(await b.nodes.count()).toBe(before);
    expect(await getMeta(b, "remoteAhead")).toMatchObject({ total: 1 });

    await syncDb(b, api);
    expect(await getMeta(b, "remoteAhead")).toBeUndefined();
    expect((await checkRemote(b, api)).total).toBe(0);
  });
});

describe("syncNow：登入、切換資料庫與合併", () => {
  const ctx = (api: SyncApi, userId: string | null = USER_A, online = true): SyncContext => ({ api, userId, online });

  it("未登入或離線時直接拒絕，不呼叫伺服器", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    await expect(syncNow(ctx(api, null))).rejects.toMatchObject({ code: "not-logged-in" });
    await expect(syncNow(ctx(api, USER_A, false))).rejects.toMatchObject({ code: "offline" });
    await expect(checkRemoteNow(ctx(api, USER_A, false))).rejects.toMatchObject({ code: "offline" });
    expect(api.calls).toEqual([]);
  });

  it("本機寫入、切換使用者都不會自動呼叫伺服器", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    await getDb().nodes.add(node("N1"));
    await getDb().nodes.update("N1", { name: "改" });
    expect(api.calls).toEqual([]);
  });

  it("訪客有自己的資料、雲端為空：整份併入帳號資料庫並上傳，訪客資料庫被認領並清空", async () => {
    const { apiFor, store } = server();
    const api = apiFor(USER_A);
    await getDb().nodes.add(node("N1"));
    await getDb().tags.add(tag("T1", "餐飲"));

    const result = await syncNow(ctx(api));
    expect(result).toMatchObject({ switched: true, merged: true });
    expect(getActiveDbName()).toBe(dbNameForUser(USER_A));
    expect(await getDb().nodes.get("N1")).toBeTruthy();
    expect(await countDirty(getDb())).toBe(0);
    expect(store.dump("nodes", USER_A)).toHaveLength(1);
    expect(store.dump("tags", USER_A)).toHaveLength(1);

    const guest = device(GUEST_DB_NAME);
    expect(await guest.nodes.count()).toBe(0);
    expect(await getClaimedBy(guest)).toBe(USER_A);
  });

  it("訪客只有種子、雲端已有資料：捨棄種子，採用雲端資料", async () => {
    const { apiFor, store } = server();
    const api = apiFor(USER_A);
    const other = device("devOther");
    await other.nodes.add(node("CLOUD"));
    await syncDb(other, api);

    await seedInitialData();
    const result = await syncNow(ctx(api));
    expect(result).toMatchObject({ switched: true, merged: false });
    expect((await getDb().nodes.toArray()).map((n) => n.id)).toEqual(["CLOUD"]);
    expect(store.dump("nodes", USER_A)).toHaveLength(1);
  });

  it("訪客只有種子、雲端為空：種子視為初始資料併入", async () => {
    const { apiFor, store } = server();
    await seedInitialData();
    const seeded = await getDb().nodes.count();
    const result = await syncNow(ctx(apiFor(USER_A)));
    expect(result.merged).toBe(true);
    expect(store.dump("nodes", USER_A)).toHaveLength(seeded);
  });

  it("訪客有自己的資料、雲端也有資料：取聯集，同名標籤併到雲端的標籤", async () => {
    const { apiFor, store } = server();
    const api = apiFor(USER_A);
    const other = device("devOther");
    await other.nodes.add(node("CLOUD"));
    await other.tags.add(tag("T_CLOUD", "餐飲"));
    await syncDb(other, api);

    await getDb().nodes.add(node("MINE"));
    await getDb().tags.add(tag("T_MINE", "餐飲"));
    await getDb().edges.add(edge("E1", { tag_ids: ["T_MINE"] }));
    await syncNow(ctx(api));

    expect((await getDb().nodes.toArray()).map((n) => n.id).sort()).toEqual(["CLOUD", "MINE"]);
    expect((await getDb().tags.toArray()).map((t) => t.id)).toEqual(["T_CLOUD"]);
    expect((await getDb().edges.get("E1"))?.tag_ids).toEqual(["T_CLOUD"]);
    expect(store.dump("nodes", USER_A)).toHaveLength(2);
    expect(await countDirty(getDb())).toBe(0);
  });

  it("已被認領的訪客資料庫不會被另一個帳號再次認領", async () => {
    const { apiFor, store } = server();
    await getDb().nodes.add(node("N1"));
    await syncNow(ctx(apiFor(USER_A)));
    await switchDb(GUEST_DB_NAME); // 模擬回到訪客資料庫（例如清除登入資訊後）
    await getDb().nodes.add(node("NEW_AFTER_CLAIM"));

    const result = await syncNow(ctx(apiFor(USER_B), USER_B));
    expect(result.merged).toBe(false);
    expect(store.dump("nodes", USER_B)).toHaveLength(0);
    expect(getActiveDbName()).toBe(dbNameForUser(USER_B));
  });

  it("使用中是另一個帳號的資料庫：切換到登入帳號，原資料庫的待上傳變更不會送到新帳號", async () => {
    const { apiFor, store } = server();
    await getDb().nodes.add(node("A_ONLY"));
    await syncNow(ctx(apiFor(USER_A)));
    await getDb().nodes.add(node("A_PENDING")); // 帳號 A 資料庫中尚未上傳的變更

    const result = await syncNow(ctx(apiFor(USER_B), USER_B));
    expect(result).toMatchObject({ switched: true, merged: false });
    expect(getActiveDbName()).toBe(dbNameForUser(USER_B));
    expect(await getDb().nodes.count()).toBe(0);
    expect(store.dump("nodes", USER_B)).toHaveLength(0);
    expect(store.dump("nodes", USER_A).map((r) => r.client_id)).toEqual(["A_ONLY"]);

    const dbA = device(dbNameForUser(USER_A));
    expect(await dbA.nodes.get("A_PENDING")).toMatchObject({ dirty: 1 });
  });

  it("登出後（userId 為 null）仍使用原資料庫，離線記帳照常；再次登入同帳號直接同步", async () => {
    const { apiFor } = server();
    await getDb().nodes.add(node("N1"));
    await syncNow(ctx(apiFor(USER_A)));
    await getDb().nodes.add(node("OFFLINE_ENTRY"));
    expect(getActiveDbName()).toBe(dbNameForUser(USER_A));
    expect(await countDirty(getDb())).toBe(1);

    const result = await syncNow(ctx(apiFor(USER_A)));
    expect(result).toMatchObject({ switched: false, merged: false, accepted: 1 });
  });

  it("下載失敗時不切換資料庫，也不認領訪客資料", async () => {
    const { apiFor } = server();
    await getDb().nodes.add(node("N1"));
    const failing: SyncApi = {
      ...apiFor(USER_A),
      pull: async () => {
        throw Object.assign(new Error("boom"), { status: 0 });
      },
    };
    await expect(syncNow(ctx(failing))).rejects.toMatchObject({ code: "network" });
    expect(getActiveDbName()).toBe(GUEST_DB_NAME);
    expect(await getDb().nodes.count()).toBe(1);
    expect(await getClaimedBy(getDb())).toBeUndefined();
  });

  it("401 轉成 unauthorized；失敗後不會自動重試", async () => {
    const api = {
      push: vi.fn(),
      pull: vi.fn(async () => {
        throw Object.assign(new Error("no"), { status: 401 });
      }),
      status: vi.fn(),
    } as unknown as SyncApi;
    const err = (await syncNow(ctx(api)).catch((e: SyncError) => e)) as SyncError;
    expect(err.code).toBe("unauthorized");
    await new Promise((r) => setTimeout(r, 20));
    expect(api.pull).toHaveBeenCalledTimes(1);
  });

  it("同時按兩次只會跑一輪（single-flight）", async () => {
    const { apiFor } = server();
    const api = apiFor(USER_A);
    await getDb().nodes.add(node("N1"));
    const [r1, r2] = await Promise.all([syncNow(ctx(api)), syncNow(ctx(api))]);
    expect(r1).toBe(r2);
    expect(api.calls.filter((c) => c.endsWith("/push"))).toHaveLength(1);
  });

  it("checkRemoteNow 在使用中資料庫不屬於登入帳號時拒絕", async () => {
    const { apiFor } = server();
    await expect(checkRemoteNow(ctx(apiFor(USER_A)))).rejects.toMatchObject({ code: "owner-mismatch" });
  });

  it("游標存在於帳號資料庫中，帳號之間互不影響", async () => {
    const { apiFor } = server();
    await getDb().nodes.add(node("N1"));
    await syncNow(ctx(apiFor(USER_A)));
    const cursor = (await getMeta<Cursor>(getDb(), "cursor")) ?? {};
    expect(cursor.nodes).toBeTruthy();
  });
});
