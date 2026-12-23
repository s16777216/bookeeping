import type { FinanceEdge, FinanceNode, FinanceTag } from "@/types/finance";

export const KINDS = ["nodes", "edges", "tags"] as const;
export type Kind = (typeof KINDS)[number];

/** 與 packages/server 的 /internal/sync/* 對應（經 PocketBase 轉接為 /api/custom/sync/*） */
export type PushStatus = "accepted" | "stale" | "duplicate_tag" | "invalid";

export interface PushResult {
  id: string | null;
  status: PushStatus;
  /** duplicate_tag 時，伺服器上已存在的正規標籤 id */
  canonical?: string;
}

export type PushResponse = Record<Kind, PushResult[]>;

export interface PushRequest {
  nodes: FinanceNode[];
  edges: FinanceEdge[];
  tags: FinanceTag[];
}

/** 伺服器給的不透明游標：必須原樣送回，不可重新格式化 */
export interface CursorPos {
  u: string;
  id: string;
}
export type Cursor = Partial<Record<Kind, CursorPos>>;

export interface PullResponse {
  nodes: FinanceNode[];
  edges: FinanceEdge[];
  tags: FinanceTag[];
  cursor: Cursor;
  hasMore: boolean;
}

export interface StatusResponse {
  nodes: number;
  edges: number;
  tags: number;
  total: number;
}

export interface SyncApi {
  push(body: PushRequest): Promise<PushResponse>;
  pull(cursor: Cursor, limit?: number): Promise<PullResponse>;
  status(cursor: Cursor): Promise<StatusResponse>;
}

export type SyncErrorCode =
  | "not-logged-in"
  | "offline"
  | "unauthorized"
  | "network"
  | "server"
  | "owner-mismatch";

export class SyncError extends Error {
  constructor(
    readonly code: SyncErrorCode,
    message: string,
    /** 原始錯誤，只供除錯，不顯示給使用者（lib 目標為 ES2020，沒有內建 cause） */
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "SyncError";
  }
}

const MESSAGES: Record<SyncErrorCode, string> = {
  "not-logged-in": "請先登入後再同步",
  offline: "目前離線，無法同步",
  unauthorized: "登入已失效，請重新登入",
  network: "無法連線到伺服器，請稍後再試",
  server: "伺服器發生錯誤，請稍後再試",
  "owner-mismatch": "目前的資料不屬於登入中的帳號，請先同步",
};

export function syncError(code: SyncErrorCode, cause?: unknown): SyncError {
  return new SyncError(code, MESSAGES[code], cause);
}

/** 把 PocketBase SDK／fetch 的錯誤轉成使用者看得懂的 SyncError */
export function toSyncError(err: unknown): SyncError {
  if (err instanceof SyncError) return err;
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 401 || status === 403) return syncError("unauthorized", err);
  if (status === 0) return syncError("network", err);
  // 沒有 HTTP 狀態碼的多半是程式或資料問題，不應誤報成網路問題
  return syncError("server", err);
}
