import { computed, ref } from "vue";
import { liveQuery } from "dexie";
import { getActiveDbName, getDb, onDbSwitch, ownerOfDbName, type FinanceDatabase } from "@/db";
import { countDirty, getMeta } from "@/db/sync-meta";
import { useAuth } from "@/composables/useAuth";
import {
  SyncError,
  checkRemoteNow,
  pbSyncApi,
  syncNow,
  type RemoteAhead,
  type SyncContext,
  type SyncResult,
} from "@/lib/sync";

/** 小點是否要用提醒色：已登入且有待上傳或遠端領先的變更 */
export function needsAttention(loggedIn: boolean, pending: number, remoteAhead: number | null): boolean {
  return loggedIn && (pending > 0 || (remoteAhead ?? 0) > 0);
}

interface LocalStatus {
  pending: number;
  lastSyncedAt: number | null;
  remoteAhead: RemoteAhead | null;
}

async function readStatus(db: FinanceDatabase): Promise<LocalStatus> {
  return {
    pending: await countDirty(db),
    lastSyncedAt: (await getMeta<number>(db, "lastSyncedAt")) ?? null,
    remoteAhead: (await getMeta<RemoteAhead>(db, "remoteAhead")) ?? null,
  };
}

// 模組層級共用狀態：設定頁與底部導覽讀同一份
const pending = ref(0);
const lastSyncedAt = ref<number | null>(null);
const remoteAhead = ref<RemoteAhead | null>(null);
/** 使用中資料庫的擁有者帳號 id；訪客資料庫為 null */
const dbOwner = ref<string | null>(ownerOfDbName(getActiveDbName()));
const syncing = ref(false);
const checking = ref(false);
const error = ref("");
const message = ref("");
const online = ref(typeof navigator === "undefined" ? true : navigator.onLine);

let started = false;
let subscription: { unsubscribe(): void } | null = null;

/** 待上傳筆數等狀態隨資料庫變動即時更新（只讀本機，不需連線）；切換資料庫時重新訂閱 */
function subscribe() {
  subscription?.unsubscribe();
  dbOwner.value = ownerOfDbName(getActiveDbName());
  subscription = liveQuery(() => readStatus(getDb())).subscribe({
    next: (status) => {
      pending.value = status.pending;
      lastSyncedAt.value = status.lastSyncedAt;
      remoteAhead.value = status.remoteAhead;
    },
    error: (err) => console.error("[sync] 讀取同步狀態失敗", err),
  });
}

function start() {
  if (started) return;
  started = true;
  subscribe();
  onDbSwitch(subscribe);
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => (online.value = true));
    window.addEventListener("offline", () => (online.value = false));
  }
}

function describe(result: SyncResult): string {
  const parts = [`上傳 ${result.accepted} 筆`, `下載 ${result.pulled} 筆`];
  let text = `同步完成：${parts.join("、")}`;
  if (result.merged) text += "。已把這台裝置原有的資料併入此帳號";
  else if (result.switched) text += "。已切換到此帳號的資料";
  if (result.stale > 0) text += `。有 ${result.stale} 筆在其他裝置有較新的版本，已採用較新的`;
  if (result.invalid > 0) text += `。有 ${result.invalid} 筆格式不符，無法上傳`;
  return text;
}

export function useSync() {
  start();
  const { user, isLoggedIn } = useAuth();

  const context = (): SyncContext => ({
    userId: user.value?.id ?? null,
    online: online.value,
    api: pbSyncApi,
  });

  /** 設定頁的「立即同步」：唯一會上傳與下載的入口 */
  async function sync() {
    if (syncing.value) return;
    syncing.value = true;
    error.value = "";
    message.value = "";
    try {
      message.value = describe(await syncNow(context()));
    } catch (err) {
      error.value = err instanceof SyncError ? err.message : "同步失敗，請稍後再試";
      console.error("[sync] 同步失敗", err);
    } finally {
      syncing.value = false;
    }
  }

  /** 「檢查遠端」：只讀，不下載也不修改資料表 */
  async function check() {
    if (checking.value) return;
    checking.value = true;
    error.value = "";
    message.value = "";
    try {
      await checkRemoteNow(context());
    } catch (err) {
      error.value = err instanceof SyncError ? err.message : "檢查失敗，請稍後再試";
      console.error("[sync] 檢查遠端失敗", err);
    } finally {
      checking.value = false;
    }
  }

  /** 使用中的資料庫是否屬於目前登入的帳號（否則要先同步才會切換） */
  const ownsActiveDb = computed(() => user.value !== null && dbOwner.value === user.value.id);

  return {
    pending,
    lastSyncedAt,
    remoteAhead,
    dbOwner,
    ownsActiveDb,
    syncing,
    checking,
    online,
    error,
    message,
    attention: computed(() => needsAttention(isLoggedIn.value, pending.value, remoteAhead.value?.total ?? null)),
    sync,
    check,
  };
}
