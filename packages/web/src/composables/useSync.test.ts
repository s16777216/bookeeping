import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUEST_DB_NAME, dbNameForUser, getDb, switchDb } from "@/db";
import { setMeta } from "@/db/sync-meta";
import { needsAttention, useSync } from "./useSync";

const node = (id: string) => ({
  id,
  name: id,
  owner: "me" as const,
  updated_at: 1,
  is_deleted: false,
});

/** liveQuery 是非同步通知，等到條件成立為止 */
async function until(check: () => boolean) {
  await vi.waitFor(() => expect(check()).toBe(true), { timeout: 2000 });
}

afterEach(async () => {
  await switchDb(GUEST_DB_NAME);
  await Dexie.delete(dbNameForUser("userA"));
});

describe("needsAttention", () => {
  it("已登入且有待上傳或遠端領先才提醒", () => {
    expect(needsAttention(true, 0, null)).toBe(false);
    expect(needsAttention(true, 0, 0)).toBe(false);
    expect(needsAttention(true, 2, null)).toBe(true);
    expect(needsAttention(true, 0, 3)).toBe(true);
  });

  it("未登入一律不提醒", () => {
    expect(needsAttention(false, 5, 5)).toBe(false);
  });
});

describe("useSync 狀態", () => {
  it("待上傳筆數隨本機寫入即時更新，同步標記清除後歸零", async () => {
    const { pending } = useSync();
    await until(() => pending.value === 0);

    await getDb().nodes.add(node("N1"));
    await until(() => pending.value === 1);

    await getDb().nodes.update("N1", { dirty: 0 });
    await until(() => pending.value === 0);
  });

  it("讀得到上次同步時間與遠端領先的檢查結果", async () => {
    const { lastSyncedAt, remoteAhead } = useSync();
    await setMeta(getDb(), "lastSyncedAt", 12345);
    await setMeta(getDb(), "remoteAhead", { total: 4, checkedAt: 99 });
    await until(() => lastSyncedAt.value === 12345 && remoteAhead.value?.total === 4);
  });

  it("切換資料庫後改讀新資料庫的狀態", async () => {
    const { pending, dbOwner } = useSync();
    await getDb().nodes.add(node("G1"));
    await until(() => pending.value === 1);

    await switchDb(dbNameForUser("userA"));
    await until(() => pending.value === 0 && dbOwner.value === "userA");
  });
});
