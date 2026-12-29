import {
  dbNameForUser,
  getActiveDbName,
  getDb,
  openDb,
  ownerOfDbName,
  switchDb,
  type FinanceDatabase,
} from "@/db";
import { claimGuestDb, getClaimedBy, isSeedOnly } from "@/db/sync-meta";
import { checkRemote, pullAll, syncDb, type RemoteAhead, type SyncSummary } from "./engine";
import { importGuestData } from "./merge";
import { syncError, toSyncError, type SyncApi } from "./types";

export { pbSyncApi } from "./api";
export { SyncError } from "./types";
export type { SyncApi, SyncErrorCode } from "./types";
export type { RemoteAhead, SyncSummary } from "./engine";

export interface SyncContext {
  /** 目前登入的帳號 id；未登入為 null */
  userId: string | null;
  online: boolean;
  api: SyncApi;
}

export interface SyncResult extends SyncSummary {
  /** 這次同步切換了使用中的資料庫（改用該帳號的資料庫） */
  switched: boolean;
  /** 這次把訪客資料庫的內容併入帳號資料庫 */
  merged: boolean;
}

async function countAll(db: FinanceDatabase): Promise<number> {
  return (await db.nodes.count()) + (await db.edges.count()) + (await db.tags.count());
}

/**
 * 切換到登入帳號的資料庫。順序：先把雲端資料完整下載到帳號資料庫，
 * （訪客資料庫則併入並認領），成功後才切換；任何一步失敗都維持原本使用的資料庫。
 */
async function moveToAccountDb(userId: string, api: SyncApi): Promise<{ merged: boolean }> {
  const owner = ownerOfDbName(getActiveDbName());
  const targetName = dbNameForUser(userId);
  const target = openDb(targetName);
  let merged = false;
  try {
    await pullAll(target, api);
    if (owner === null) {
      const guest = getDb();
      if (!(await getClaimedBy(guest))) {
        const cloudHasData = (await countAll(target)) > 0;
        // 雲端已有資料而訪客只有預設種子：捨棄種子，避免每台裝置都多一組預設節點
        if (!(cloudHasData && (await isSeedOnly(guest)))) {
          await importGuestData(guest, target);
          merged = true;
        }
        await claimGuestDb(guest, userId);
      }
    }
  } finally {
    target.close();
  }
  await switchDb(targetName);
  return { merged };
}

async function runSync(ctx: SyncContext): Promise<SyncResult> {
  if (!ctx.userId) throw syncError("not-logged-in");
  if (!ctx.online) throw syncError("offline");
  try {
    let switched = false;
    let merged = false;
    // 只會把使用中資料庫送到「它的擁有者」的帳號：不一致時一律先切換
    if (ownerOfDbName(getActiveDbName()) !== ctx.userId) {
      ({ merged } = await moveToAccountDb(ctx.userId, ctx.api));
      switched = true;
    }
    const summary = await syncDb(getDb(), ctx.api);
    return { ...summary, switched, merged };
  } catch (err) {
    throw toSyncError(err);
  }
}

let inflight: Promise<SyncResult> | null = null;

/** 手動同步入口：同時只會有一輪，重複呼叫共用同一個結果；失敗不自動重試 */
export function syncNow(ctx: SyncContext): Promise<SyncResult> {
  if (!inflight) {
    inflight = runSync(ctx).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

export function isSyncing(): boolean {
  return inflight !== null;
}

/** 手動「檢查遠端」：只在使用中資料庫屬於登入帳號時有意義 */
export async function checkRemoteNow(ctx: SyncContext): Promise<RemoteAhead> {
  if (!ctx.userId) throw syncError("not-logged-in");
  if (!ctx.online) throw syncError("offline");
  if (ownerOfDbName(getActiveDbName()) !== ctx.userId) throw syncError("owner-mismatch");
  try {
    return await checkRemote(getDb(), ctx.api);
  } catch (err) {
    throw toSyncError(err);
  }
}
