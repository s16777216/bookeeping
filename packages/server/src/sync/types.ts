/** 同步用 collection 名稱（與 pb_migrations 一致） */
export const COLLECTIONS = ["nodes", "edges", "tags"] as const;
export type CollectionName = (typeof COLLECTIONS)[number];

/** 與前端 packages/web/src/types/finance.ts 對應；id 為前端產生的 ULID（伺服器存為 client_id） */
export interface NodeRecord {
  id: string;
  name: string;
  owner: "me" | "external";
  currency?: string;
  icon?: string;
  color?: string;
  updated_at: number;
  is_deleted: boolean;
}

export interface TagRecord {
  id: string;
  name: string;
  normalized_name: string;
  updated_at: number;
  is_deleted: boolean;
}

export interface ReceiptItem {
  id: string;
  name: string;
  amount: number;
  quantity?: number;
}

export interface EdgeRecord {
  id: string;
  from_node_id: string;
  to_node_id: string;
  amount: number;
  created_at: number;
  executed_at: number | null;
  tag_ids?: string[];
  memo?: string;
  receipt_no?: string;
  items?: ReceiptItem[];
  updated_at: number;
  is_deleted: boolean;
}

export interface WireRecords {
  nodes: NodeRecord;
  edges: EdgeRecord;
  tags: TagRecord;
}

/** PocketBase 一筆資料列（只列同步需要的共通欄位） */
export interface Row {
  id: string;
  client_id: string;
  /** 伺服器端時間，作為增量下載的游標；必須原樣使用，不可重新格式化 */
  updated: string;
  updated_at: number;
  is_deleted: boolean;
  [key: string]: unknown;
}

/** 游標位置：(updated, id)。以兩者複合排序，不會重複也不會漏掉同毫秒的紀錄 */
export interface CursorPos {
  u: string;
  id: string;
}

export type Cursor = Partial<Record<CollectionName, CursorPos>>;

/** 資料存取介面；正式環境為 PocketBase，測試用記憶體實作 */
export interface SyncStore {
  findByClientIds(collection: CollectionName, userId: string, clientIds: string[]): Promise<Row[]>;
  create(collection: CollectionName, body: Record<string, unknown>): Promise<Row>;
  update(collection: CollectionName, id: string, body: Record<string, unknown>): Promise<Row>;
  /** 該使用者所有未刪除的標籤（用來檢查 normalized_name 是否重複） */
  listActiveTags(userId: string): Promise<Row[]>;
  /** 游標之後的變更，依 (updated, id) 排序；after 為 null 表示從頭 */
  listChanges(
    collection: CollectionName,
    userId: string,
    after: CursorPos | null,
    limit: number,
  ): Promise<Row[]>;
  countChanges(collection: CollectionName, userId: string, after: CursorPos | null): Promise<number>;
}

export type PushStatus = "accepted" | "stale" | "duplicate_tag" | "invalid";

export interface PushResult {
  id: string | null;
  status: PushStatus;
  /** duplicate_tag 時，伺服器上已存在的正規標籤 id */
  canonical?: string;
}

export type PushResponse = Record<CollectionName, PushResult[]>;

export class StoreError extends Error {}
