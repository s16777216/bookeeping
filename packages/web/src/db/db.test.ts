import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import {
  FinanceDatabase,
  GUEST_DB_NAME,
  dbNameForUser,
  getActiveDbName,
  getDb,
  onDbSwitch,
  ownerOfDbName,
  switchDb,
} from "@/db";
import { seedInitialData } from "@/db/seeds";
import { claimGuestDb, countDirty, getClaimedBy, getMeta, isSeedOnly } from "@/db/sync-meta";
import type { FinanceNode } from "@/types/finance";

const node = (id: string, extra: Partial<FinanceNode> = {}): FinanceNode => ({
  id,
  name: id,
  owner: "me",
  updated_at: 1000,
  is_deleted: false,
  ...extra,
});

afterEach(async () => {
  await switchDb(GUEST_DB_NAME);
  await Dexie.delete(dbNameForUser("userA"));
  await Dexie.delete(dbNameForUser("userB"));
});

describe("dirty 標記", () => {
  it("本機新增與修改設 dirty = 1", async () => {
    const db = getDb();
    await db.nodes.add(node("N1"));
    expect((await db.nodes.get("N1"))?.dirty).toBe(1);
    await db.nodes.where("id").equals("N1").modify({ dirty: 0 });
    expect((await db.nodes.get("N1"))?.dirty).toBe(0);
    await db.nodes.update("N1", { name: "改" });
    expect((await db.nodes.get("N1"))?.dirty).toBe(1);
    expect(await countDirty(db)).toBe(1);
  });

  it("三張表都會標記，bulkAdd 也一樣", async () => {
    const db = getDb();
    await db.tags.bulkAdd([
      { id: "T1", name: "a", normalized_name: "a", updated_at: 1, is_deleted: false },
      { id: "T2", name: "b", normalized_name: "b", updated_at: 1, is_deleted: false },
    ]);
    await db.edges.add({
      id: "E1", from_node_id: "a", to_node_id: "b", amount: 1, created_at: 1,
      executed_at: null, updated_at: 1, is_deleted: false,
    });
    expect(await countDirty(db)).toBe(3);
  });

  it("明確寫入 dirty（例如上傳成功後清除）不會被 hook 改回 1", async () => {
    const db = getDb();
    await db.nodes.add(node("N1"));
    await db.nodes.update("N1", { dirty: 0 });
    expect((await db.nodes.get("N1"))?.dirty).toBe(0);
    expect(await countDirty(db)).toBe(0);
  });

  it("applyRemote 內的寫入不標記 dirty，也不影響同時進行的本機寫入", async () => {
    const db = getDb();
    await db.applyRemote(async () => {
      await db.nodes.add(node("R1", { dirty: 0 }));
      await db.nodes.put(node("R1", { name: "遠端", dirty: 0 }));
      await db.nodes.update("R1", { name: "遠端2" });
    });
    expect((await db.nodes.get("R1"))?.dirty).toBe(0);
    await db.nodes.add(node("L1"));
    expect((await db.nodes.get("L1"))?.dirty).toBe(1);
    expect(await countDirty(db)).toBe(1);
  });
});

describe("v2 → v3 升級", () => {
  it("既有資料升級後視為待上傳，並新增 sync_meta", async () => {
    const name = dbNameForUser("userA");
    const old = new Dexie(name);
    old.version(2).stores({
      nodes: "id, owner, updated_at, is_deleted",
      edges:
        "id, from_node_id, to_node_id, created_at, executed_at, updated_at, is_deleted, [from_node_id+is_deleted], [to_node_id+is_deleted]",
      tags: "id, &normalized_name, is_deleted, updated_at",
    });
    await old.open();
    await old.table("nodes").add(node("N1"));
    await old.table("tags").add({ id: "T1", name: "a", normalized_name: "a", updated_at: 1, is_deleted: false });
    old.close();

    const upgraded = new FinanceDatabase(name);
    await upgraded.open();
    expect((await upgraded.nodes.get("N1"))?.dirty).toBe(1);
    expect(await countDirty(upgraded)).toBe(2);
    await upgraded.sync_meta.put({ key: "cursor", value: {} });
    expect(await getMeta(upgraded, "cursor")).toEqual({});
    upgraded.close();
  });
});

describe("資料庫切換", () => {
  it("名稱與擁有者互相對應", () => {
    expect(dbNameForUser("abc")).toBe("LedgerGraphDatabase:abc");
    expect(ownerOfDbName("LedgerGraphDatabase:abc")).toBe("abc");
    expect(ownerOfDbName(GUEST_DB_NAME)).toBeNull();
  });

  it("切換後 getDb 指向新資料庫、資料互相獨立，並記在 localStorage", async () => {
    await getDb().nodes.add(node("GUEST"));
    let notified = 0;
    const off = onDbSwitch(() => notified++);

    await switchDb(dbNameForUser("userA"));
    expect(getActiveDbName()).toBe(dbNameForUser("userA"));
    expect(localStorage.getItem("activeDb")).toBe(dbNameForUser("userA"));
    expect(await getDb().nodes.count()).toBe(0);
    await getDb().nodes.add(node("A1"));
    expect(notified).toBe(1);

    await switchDb(GUEST_DB_NAME);
    expect((await getDb().nodes.toArray()).map((n) => n.id)).toEqual(["GUEST"]);
    off();
    await switchDb(dbNameForUser("userA"));
    expect(notified).toBe(2);
  });

  it("沒有 activeDb 時使用訪客資料庫", () => {
    localStorage.removeItem("activeDb");
    expect(getDb().name).toBe(GUEST_DB_NAME);
  });
});

describe("種子與認領", () => {
  it("只有種子時 isSeedOnly 為 true；使用者新增或修改後為 false", async () => {
    const db = getDb();
    await seedInitialData();
    expect(await isSeedOnly(db)).toBe(true);
    const first = (await db.nodes.toArray())[0];
    await db.nodes.update(first.id, { name: "改名", updated_at: Date.now() + 10 });
    expect(await isSeedOnly(db)).toBe(false);
  });

  it("使用者新增紀錄後 isSeedOnly 為 false", async () => {
    const db = getDb();
    await seedInitialData();
    await db.nodes.add(node("MINE", { updated_at: Date.now() + 10 }));
    expect(await isSeedOnly(db)).toBe(false);
  });

  it("沒有種子紀錄時 isSeedOnly 為 false", async () => {
    expect(await isSeedOnly(getDb())).toBe(false);
  });

  it("認領會清空資料表、記下 claimedBy、移除 seedAt", async () => {
    const db = getDb();
    await seedInitialData();
    expect(await db.nodes.count()).toBeGreaterThan(0);
    await claimGuestDb(db, "userA");
    expect(await db.nodes.count()).toBe(0);
    expect(await db.edges.count()).toBe(0);
    expect(await db.tags.count()).toBe(0);
    expect(await getClaimedBy(db)).toBe("userA");
    expect(await getMeta(db, "seedAt")).toBeUndefined();
  });
});
