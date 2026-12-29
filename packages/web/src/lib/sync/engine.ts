import type { Table } from "dexie";
import type { FinanceDatabase } from "@/db";
import { getMeta, setMeta } from "@/db/sync-meta";
import type { FinanceEdge, FinanceNode, FinanceTag } from "@/types/finance";
import {
  KINDS,
  type Cursor,
  type Kind,
  type PullResponse,
  type PushRequest,
  type SyncApi,
} from "./types";

/** 單次上傳每種資料最多筆數（與伺服器上限一致） */
const BATCH = 200;
/** 因標籤去重而產生的新變更，最多再補傳幾輪 */
const MAX_PUSH_ROUNDS = 3;
const PULL_LIMIT = 500;

type AnyRow = FinanceNode | FinanceEdge | FinanceTag;

function tableOf(db: FinanceDatabase, kind: Kind): Table<AnyRow, string> {
  return db[kind] as unknown as Table<AnyRow, string>;
}

function withoutDirty<T extends AnyRow>(row: T): T {
  const copy = { ...row };
  delete copy.dirty;
  return copy;
}

// ───────── 上傳 ─────────

export interface PushSummary {
  accepted: number;
  /** 伺服器版本較新，本機的修改被略過（之後下載會取得伺服器版本） */
  stale: number;
  /** 伺服器拒收的資料（格式不合）；已解除待上傳標記 */
  invalid: number;
  /** 與雲端已有的標籤重複，已合併到雲端的標籤 */
  duplicateTags: number;
}

/** 只在該筆自上傳以來沒有再被修改時才清除 dirty，避免吞掉上傳期間的新修改 */
async function clearDirty(db: FinanceDatabase, kind: Kind, row: AnyRow): Promise<void> {
  await tableOf(db, kind)
    .where("id")
    .equals(row.id)
    .and((current) => current.updated_at === row.updated_at)
    .modify({ dirty: 0 });
}

/** 雲端已有同名標籤：收據改引用雲端的標籤，本機重複的標籤直接移除（從未上傳過） */
async function mergeDuplicateTag(db: FinanceDatabase, tag: FinanceTag, canonical: string): Promise<void> {
  await db.transaction("rw", [db.edges, db.tags], async () => {
    await repointEdges(db, tag.id, canonical, true);
    await db.tags.delete(tag.id);
  });
}

async function repointEdges(
  db: FinanceDatabase,
  fromTagId: string,
  toTagId: string,
  markDirty: boolean,
): Promise<void> {
  await db.edges
    .filter((edge) => edge.tag_ids?.includes(fromTagId) ?? false)
    .modify((edge) => {
      edge.tag_ids = [...new Set((edge.tag_ids ?? []).map((id) => (id === fromTagId ? toTagId : id)))];
      edge.updated_at = Date.now();
      if (markDirty) edge.dirty = 1;
    });
}

export async function pushDirty(db: FinanceDatabase, api: SyncApi): Promise<PushSummary> {
  const summary: PushSummary = { accepted: 0, stale: 0, invalid: 0, duplicateTags: 0 };

  for (let round = 0; round < MAX_PUSH_ROUNDS; round++) {
    const dirty = {} as Record<Kind, AnyRow[]>;
    for (const kind of KINDS) dirty[kind] = await tableOf(db, kind).where("dirty").equals(1).toArray();
    const longest = Math.max(...KINDS.map((kind) => dirty[kind].length));
    if (longest === 0) break;

    for (let offset = 0; offset < longest; offset += BATCH) {
      const chunk = {} as Record<Kind, AnyRow[]>;
      for (const kind of KINDS) chunk[kind] = dirty[kind].slice(offset, offset + BATCH);
      const request = {
        nodes: chunk.nodes.map(withoutDirty),
        edges: chunk.edges.map(withoutDirty),
        tags: chunk.tags.map(withoutDirty),
      } as PushRequest;
      const response = await api.push(request);

      for (const kind of KINDS) {
        const results = response[kind] ?? [];
        for (let i = 0; i < chunk[kind].length; i++) {
          const row = chunk[kind][i];
          const result = results[i];
          if (!result) continue;
          if (result.status === "duplicate_tag" && result.canonical) {
            await mergeDuplicateTag(db, row as FinanceTag, result.canonical);
            summary.duplicateTags++;
            continue;
          }
          await clearDirty(db, kind, row);
          if (result.status === "accepted") summary.accepted++;
          else if (result.status === "stale") summary.stale++;
          else summary.invalid++;
        }
      }
    }
  }
  return summary;
}

// ───────── 下載與套用 ─────────

const isNewer = (remote: { updated_at: number }, local?: { updated_at: number }) =>
  !local || remote.updated_at > local.updated_at;

/**
 * 同名（normalized_name）的標籤只能有一筆（本機有唯一索引）。
 * 回傳 true 表示遠端這筆應該寫入；false 表示略過。
 * 輸家會被移除，其收據改引用贏家；兩筆都未刪除時以較小的 ULID（較早建立）為贏家。
 */
async function resolveTagCollision(
  db: FinanceDatabase,
  remote: FinanceTag,
  alias: Map<string, string>,
): Promise<boolean> {
  const other = await db.tags.where("normalized_name").equals(remote.normalized_name).first();
  if (!other || other.id === remote.id) return true;

  const remoteWins =
    other.is_deleted !== remote.is_deleted ? !remote.is_deleted : remote.is_deleted ? false : remote.id < other.id;
  if (remoteWins) {
    await repointEdges(db, other.id, remote.id, true);
    await db.tags.delete(other.id);
    return true;
  }
  alias.set(remote.id, other.id);
  return false;
}

async function applyPage(db: FinanceDatabase, page: PullResponse): Promise<void> {
  const alias = new Map<string, string>();

  for (const remote of page.tags) {
    const local = await db.tags.get(remote.id);
    if (!isNewer(remote, local)) continue;
    if (!local && !(await resolveTagCollision(db, remote, alias))) continue;
    if (local) {
      // 改名後可能與其他標籤同名：同樣需要處理
      const other = await db.tags.where("normalized_name").equals(remote.normalized_name).first();
      if (other && other.id !== remote.id && !(await resolveTagCollision(db, remote, alias))) continue;
    }
    await db.tags.put({ ...remote, dirty: 0 });
  }

  for (const remote of page.nodes) {
    if (isNewer(remote, await db.nodes.get(remote.id))) await db.nodes.put({ ...remote, dirty: 0 });
  }

  for (const remote of page.edges) {
    if (!isNewer(remote, await db.edges.get(remote.id))) continue;
    const tagIds = remote.tag_ids?.map((id) => alias.get(id) ?? id);
    await db.edges.put({ ...remote, tag_ids: tagIds, dirty: 0 });
  }
}

/** 從上次游標開始下載到沒有更多為止；每一頁連同游標在同一個 transaction 內寫入 */
export async function pullAll(db: FinanceDatabase, api: SyncApi): Promise<number> {
  let cursor = (await getMeta<Cursor>(db, "cursor")) ?? {};
  let applied = 0;
  for (;;) {
    const page = await api.pull(cursor, PULL_LIMIT);
    await db.applyRemote(async () => {
      // 先發出一個資料庫請求：transaction 內第一個 await 若不是 Dexie 操作（例如空的一頁），會被當成閒置而提前提交
      await setMeta(db, "cursor", page.cursor);
      await applyPage(db, page);
    });
    applied += page.nodes.length + page.edges.length + page.tags.length;
    if (!page.hasMore) return applied;
    if (JSON.stringify(page.cursor) === JSON.stringify(cursor)) {
      throw new Error("同步游標沒有前進，已中止");
    }
    cursor = page.cursor;
  }
}

// ───────── 一輪同步與遠端檢查 ─────────

export interface SyncSummary extends PushSummary {
  pulled: number;
}

/** 先上傳再下載；成功後記錄時間並清除「遠端領先」的檢查結果 */
export async function syncDb(db: FinanceDatabase, api: SyncApi): Promise<SyncSummary> {
  const pushed = await pushDirty(db, api);
  const pulled = await pullAll(db, api);
  await setMeta(db, "lastSyncedAt", Date.now());
  await db.sync_meta.delete("remoteAhead");
  return { ...pushed, pulled };
}

export interface RemoteAhead {
  total: number;
  checkedAt: number;
}

/** 只讀檢查：遠端有多少筆變更尚未下載。不下載、不寫入資料表 */
export async function checkRemote(db: FinanceDatabase, api: SyncApi): Promise<RemoteAhead> {
  const cursor = (await getMeta<Cursor>(db, "cursor")) ?? {};
  const { total } = await api.status(cursor);
  const result = { total, checkedAt: Date.now() };
  await setMeta(db, "remoteAhead", result);
  return result;
}
