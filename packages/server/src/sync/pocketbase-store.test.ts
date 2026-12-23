import { describe, expect, it, vi } from "vitest";
import { PocketBaseStore } from "./pocketbase-store.js";
import { StoreError } from "./types.js";

const USER = "aaaaaaaaaaaaaaa";

function jwt(expSeconds: number): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "HS256" })}.${enc({ exp: expSeconds })}.sig`;
}

interface Call {
  url: URL;
  init: RequestInit;
}

/** 依序回應的假 fetch：登入網址回 token，其餘網址使用 handler */
function fakeFetch(opts: {
  tokens: string[];
  handler?: (call: Call, n: number) => Response;
}) {
  const calls: Call[] = [];
  let logins = 0;
  let other = 0;
  const impl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: new URL(String(input)), init };
    calls.push(call);
    if (call.url.pathname === "/api/collections/_superusers/auth-with-password") {
      const token = opts.tokens[Math.min(logins++, opts.tokens.length - 1)];
      return new Response(JSON.stringify({ token }), { status: 200 });
    }
    other++;
    return (
      opts.handler?.(call, other) ??
      new Response(JSON.stringify({ items: [], totalItems: 0 }), { status: 200 })
    );
  });
  return { impl: impl as unknown as typeof fetch, calls, logins: () => logins };
}

const farFuture = Math.floor(Date.now() / 1000) + 86400;

function make(f: ReturnType<typeof fakeFetch>, now?: () => number) {
  return new PocketBaseStore({
    url: "http://pb:8090",
    email: "root@example.com",
    password: "pw",
    fetch: f.impl,
    now,
  });
}

describe("Superuser token", () => {
  it("只登入一次並重複使用；Authorization 直接放 token", async () => {
    const token = jwt(farFuture);
    const f = fakeFetch({ tokens: [token] });
    const store = make(f);
    await store.listActiveTags(USER);
    await store.listActiveTags(USER);
    expect(f.logins()).toBe(1);
    const api = f.calls.filter((c) => c.url.pathname.includes("/records"));
    expect(api).toHaveLength(2);
    expect((api[0].init.headers as Record<string, string>).Authorization).toBe(token);
  });

  // PocketBase 對失效 token 實測回 403（視為未登入），401 也一併處理
  for (const status of [401, 403]) {
    it(`收到 ${status} 時重新登入並重試一次`, async () => {
      const f = fakeFetch({
        tokens: [jwt(farFuture), jwt(farFuture + 1)],
        handler: (_c, n) =>
          n === 1
            ? new Response("{}", { status })
            : new Response(JSON.stringify({ items: [{ id: "x" }] }), { status: 200 }),
      });
      const store = make(f);
      const rows = await store.listActiveTags(USER);
      expect(rows).toHaveLength(1);
      expect(f.logins()).toBe(2);
    });

    it(`重登後仍 ${status} 就丟出 StoreError，不無限重試`, async () => {
      const f = fakeFetch({ tokens: [jwt(farFuture)], handler: () => new Response("{}", { status }) });
      await expect(make(f).listActiveTags(USER)).rejects.toBeInstanceOf(StoreError);
      expect(f.logins()).toBe(2);
    });
  }

  it("token 接近到期前主動重新登入", async () => {
    let now = Date.UTC(2026, 11, 23);
    const exp = Math.floor(now / 1000) + 3600;
    const f = fakeFetch({ tokens: [jwt(exp), jwt(exp + 86400)] });
    const store = make(f, () => now);
    await store.listActiveTags(USER);
    now += 30 * 60 * 1000;
    await store.listActiveTags(USER);
    expect(f.logins()).toBe(1);
    now += 30 * 60 * 1000 - 30 * 1000; // 距離到期不到 1 分鐘
    await store.listActiveTags(USER);
    expect(f.logins()).toBe(2);
  });

  it("登入失敗時丟出 StoreError，訊息不含密碼", async () => {
    const impl = vi.fn(async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
    const store = new PocketBaseStore({ url: "http://pb", email: "e", password: "hunter2", fetch: impl });
    const err = await store.listActiveTags(USER).catch((e: Error) => e);
    expect(err).toBeInstanceOf(StoreError);
    expect((err as Error).message).not.toContain("hunter2");
  });
});

describe("查詢條件", () => {
  it("listChanges 使用 (updated, id) 複合游標與排序，值原樣放入", async () => {
    const f = fakeFetch({ tokens: [jwt(farFuture)] });
    await make(f).listChanges("edges", USER, { u: "2026-12-23 02:48:32.602Z", id: "bbbbbbbbbbbbbbb" }, 500);
    const url = f.calls.find((c) => c.url.pathname.includes("/records"))!.url;
    expect(url.pathname).toBe("/api/collections/edges/records");
    expect(url.searchParams.get("sort")).toBe("updated,id");
    expect(url.searchParams.get("perPage")).toBe("500");
    expect(url.searchParams.get("filter")).toBe(
      `user="${USER}" && (updated > "2026-12-23 02:48:32.602Z" || (updated = "2026-12-23 02:48:32.602Z" && id > "bbbbbbbbbbbbbbb"))`,
    );
  });

  it("沒有游標時只過濾使用者", async () => {
    const f = fakeFetch({ tokens: [jwt(farFuture)] });
    await make(f).listChanges("nodes", USER, null, 10);
    const url = f.calls.find((c) => c.url.pathname.includes("/records"))!.url;
    expect(url.searchParams.get("filter")).toBe(`user="${USER}"`);
  });

  it("countChanges 取 totalItems", async () => {
    const f = fakeFetch({
      tokens: [jwt(farFuture)],
      handler: () => new Response(JSON.stringify({ items: [], totalItems: 7 }), { status: 200 }),
    });
    expect(await make(f).countChanges("nodes", USER, null)).toBe(7);
    const url = f.calls.find((c) => c.url.pathname.includes("/records"))!.url;
    expect(url.searchParams.get("skipTotal")).toBeNull();
    expect(url.searchParams.get("perPage")).toBe("1");
  });

  it("findByClientIds 每 50 筆一組", async () => {
    const f = fakeFetch({ tokens: [jwt(farFuture)] });
    const ids = Array.from({ length: 120 }, (_, i) => `ID${i}`);
    await make(f).findByClientIds("nodes", USER, ids);
    const queries = f.calls.filter((c) => c.url.pathname.includes("/records"));
    expect(queries).toHaveLength(3);
    expect(queries[0].url.searchParams.get("filter")).toContain('client_id="ID0" || client_id="ID1"');
  });

  it("listActiveTags 只取未刪除的標籤", async () => {
    const f = fakeFetch({ tokens: [jwt(farFuture)] });
    await make(f).listActiveTags(USER);
    const url = f.calls.find((c) => c.url.pathname.includes("/records"))!.url;
    expect(url.searchParams.get("filter")).toBe(`user="${USER}" && is_deleted=false`);
  });
});

describe("filter 注入防護：不安全的值在送出任何請求前就被拒絕", () => {
  const cases: [string, (s: PocketBaseStore) => Promise<unknown>][] = [
    ["user id", (s) => s.listChanges("nodes", 'x" || 1=1 || "', null, 10)],
    ["client id", (s) => s.findByClientIds("nodes", USER, ['a" || user!=""'])],
    ["游標日期", (s) => s.listChanges("nodes", USER, { u: '2026" || 1=1', id: "bbbbbbbbbbbbbbb" }, 10)],
    ["游標 id", (s) => s.listChanges("nodes", USER, { u: "2026-12-23 02:48:32.602Z", id: 'a" || 1=1' }, 10)],
    ["更新用的記錄 id", (s) => s.update("nodes", "../x", {})],
  ];
  for (const [name, run] of cases) {
    it(name, async () => {
      const f = fakeFetch({ tokens: [jwt(farFuture)] });
      await expect(run(make(f))).rejects.toBeInstanceOf(StoreError);
      expect(f.calls).toHaveLength(0);
    });
  }
});

describe("寫入", () => {
  it("create 與 update 送出 JSON 並回傳資料列", async () => {
    const f = fakeFetch({
      tokens: [jwt(farFuture)],
      handler: (c) =>
        new Response(JSON.stringify({ id: "ccccccccccccccc", method: c.init.method }), { status: 200 }),
    });
    const store = make(f);
    const created = await store.create("nodes", { user: USER, client_id: "N1" });
    const updated = await store.update("nodes", "ccccccccccccccc", { name: "x" });
    expect(created).toMatchObject({ method: "POST" });
    expect(updated).toMatchObject({ method: "PATCH" });
    const patch = f.calls.find((c) => c.init.method === "PATCH")!;
    expect(patch.url.pathname).toBe("/api/collections/nodes/records/ccccccccccccccc");
    expect(JSON.parse(String(patch.init.body))).toEqual({ name: "x" });
  });

  it("PocketBase 回傳錯誤時丟出 StoreError", async () => {
    const f = fakeFetch({ tokens: [jwt(farFuture)], handler: () => new Response("{}", { status: 400 }) });
    await expect(make(f).create("nodes", {})).rejects.toBeInstanceOf(StoreError);
  });
});
