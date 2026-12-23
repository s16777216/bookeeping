import "fake-indexeddb/auto";
import { beforeEach, vi } from "vitest";
import { getDb } from "@/db";

// 測試環境為 node，沒有 localStorage：以記憶體版取代（activeDb 等設定會用到）
if (typeof localStorage === "undefined") {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
}

// 每個測試前清空資料表，確保測試之間互不影響
beforeEach(async () => {
  const db = getDb();
  await db.transaction("rw", db.nodes, db.edges, db.tags, db.sync_meta, async () => {
    await db.nodes.clear();
    await db.edges.clear();
    await db.tags.clear();
    await db.sync_meta.clear();
  });
});
