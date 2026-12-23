import type { FinanceDatabase } from "@/db";

export async function getMeta<T>(db: FinanceDatabase, key: string): Promise<T | undefined> {
  return (await db.sync_meta.get(key))?.value as T | undefined;
}

export async function setMeta(db: FinanceDatabase, key: string, value: unknown): Promise<void> {
  await db.sync_meta.put({ key, value });
}

/** 待上傳筆數（dirty = 1） */
export async function countDirty(db: FinanceDatabase): Promise<number> {
  const counts = await Promise.all(
    [db.nodes, db.edges, db.tags].map((table) => table.where("dirty").equals(1).count()),
  );
  return counts.reduce((a, b) => a + b, 0);
}

/**
 * 訪客資料庫是否「只有種子資料」：種子寫入時記下 seedAt，
 * 之後使用者新增或修改任何紀錄，其 updated_at 都不會再等於 seedAt。
 */
export async function isSeedOnly(db: FinanceDatabase): Promise<boolean> {
  const seedAt = await getMeta<number>(db, "seedAt");
  if (seedAt === undefined) return false;
  const changed = await Promise.all(
    [db.nodes, db.edges, db.tags].map((table) =>
      table.filter((row) => row.updated_at !== seedAt).count(),
    ),
  );
  return changed.every((n) => n === 0);
}

/** 訪客資料已合併進某帳號：標記認領者並清空資料表，之後不會再被其他帳號認領 */
export async function claimGuestDb(db: FinanceDatabase, userId: string): Promise<void> {
  await db.applyRemote(async () => {
    await db.edges.clear();
    await db.nodes.clear();
    await db.tags.clear();
    await db.sync_meta.delete("seedAt");
    await db.sync_meta.put({ key: "claimedBy", value: userId });
  });
}

export async function getClaimedBy(db: FinanceDatabase): Promise<string | undefined> {
  return getMeta<string>(db, "claimedBy");
}
