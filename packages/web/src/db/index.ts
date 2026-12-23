import Dexie, { type Table, type Transaction } from "dexie";
import type {
  FinanceNode,
  FinanceEdge,
  FinanceTag,
  LegacyNodeType,
  NodeOwner,
} from "@/types/finance";

type LegacyNode = Partial<FinanceNode> & { id: string; type?: LegacyNodeType };
type LegacyEdge = Partial<FinanceEdge> & { id: string; timestamp?: number };

function ownerFromLegacyType(type?: LegacyNodeType): NodeOwner {
  return type === "income" || type === "expense" ? "external" : "me";
}

export interface SyncMetaRow {
  key: string;
  value: unknown;
}

/** 訪客（未登入）資料庫沿用既有名稱；登入帳號使用 `LedgerGraphDatabase:<userId>` */
export const GUEST_DB_NAME = "LedgerGraphDatabase";
const ACTIVE_DB_KEY = "activeDb";

export const dbNameForUser = (userId: string): string => `${GUEST_DB_NAME}:${userId}`;
/** 資料庫擁有者的帳號 id；訪客資料庫回傳 null */
export const ownerOfDbName = (name: string): string | null =>
  name.startsWith(`${GUEST_DB_NAME}:`) ? name.slice(GUEST_DB_NAME.length + 1) : null;

/** 套用遠端資料的 transaction：其中的寫入不標記 dirty */
const remoteTransactions = new WeakSet<object>();

export class FinanceDatabase extends Dexie {
  nodes!: Table<FinanceNode, string>;
  edges!: Table<FinanceEdge, string>;
  tags!: Table<FinanceTag, string>;
  sync_meta!: Table<SyncMetaRow, string>;

  constructor(name = GUEST_DB_NAME) {
    super(name);
    this.version(1).stores({
      nodes: "id, type, updated_at, is_deleted",
      edges:
        "id, from_node_id, to_node_id, timestamp, updated_at, is_deleted, [from_node_id+is_deleted], [to_node_id+is_deleted]",
    });
    this.version(2)
      .stores({
        nodes: "id, owner, updated_at, is_deleted",
        edges:
          "id, from_node_id, to_node_id, created_at, executed_at, updated_at, is_deleted, [from_node_id+is_deleted], [to_node_id+is_deleted]",
        tags: "id, &normalized_name, is_deleted, updated_at",
      })
      .upgrade(async (transaction) => {
        const now = Date.now();
        await transaction
          .table("nodes")
          .toCollection()
          .modify((node: LegacyNode) => {
            node.owner ||= ownerFromLegacyType(node.type);
            delete node.type;
          });
        await transaction
          .table("edges")
          .toCollection()
          .modify((edge: LegacyEdge) => {
            const timestamp = edge.timestamp || now;
            edge.created_at ||= timestamp;
            if (edge.executed_at === undefined) edge.executed_at = timestamp;
            delete edge.timestamp;
          });
      });
    this.version(3)
      .stores({
        nodes: "id, owner, updated_at, is_deleted, dirty",
        edges:
          "id, from_node_id, to_node_id, created_at, executed_at, updated_at, is_deleted, dirty, [from_node_id+is_deleted], [to_node_id+is_deleted]",
        tags: "id, &normalized_name, is_deleted, updated_at, dirty",
        sync_meta: "key",
      })
      .upgrade(async (transaction) => {
        // 升級前的資料從未同步過，一律視為待上傳
        for (const table of ["nodes", "edges", "tags"]) {
          await transaction
            .table(table)
            .toCollection()
            .modify((row: { dirty?: number }) => {
              row.dirty = 1;
            });
        }
      });

    for (const table of [this.nodes, this.edges, this.tags] as Table<
      { dirty?: 0 | 1 },
      string
    >[]) {
      table.hook("creating", (_key, obj, transaction) => {
        if (!remoteTransactions.has(transaction)) obj.dirty = 1;
      });
      table.hook("updating", (mods, _key, _obj, transaction) => {
        if (remoteTransactions.has(transaction) || "dirty" in mods) return undefined;
        return { dirty: 1 };
      });
    }
  }

  /**
   * 在「套用遠端資料」的 transaction 中執行：期間的寫入不會標記 dirty，
   * 呼叫端要自行以 `dirty: 0` 寫入。
   */
  applyRemote<T>(scope: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.transaction(
      "rw",
      [this.nodes, this.edges, this.tags, this.sync_meta],
      (transaction) => {
        remoteTransactions.add(transaction);
        return scope(transaction);
      },
    );
  }
}

// ───────── 使用中的資料庫 ─────────

let current: FinanceDatabase | null = null;
const listeners = new Set<() => void>();

export function getActiveDbName(): string {
  try {
    return localStorage.getItem(ACTIVE_DB_KEY) || GUEST_DB_NAME;
  } catch {
    return GUEST_DB_NAME;
  }
}

/** 目前使用中的資料庫；啟動時依 localStorage 的 activeDb 開啟，不依賴登入狀態 */
export function getDb(): FinanceDatabase {
  const name = getActiveDbName();
  if (!current || current.name !== name) current = new FinanceDatabase(name);
  return current;
}

/** 開啟（必要時建立）指定資料庫但不切換，供同步先下載資料用 */
export function openDb(name: string): FinanceDatabase {
  return name === getActiveDbName() ? getDb() : new FinanceDatabase(name);
}

/** 切換使用中的資料庫：關閉舊連線、記錄新名稱，並通知畫面重新載入 */
export async function switchDb(name: string): Promise<FinanceDatabase> {
  const next = openDb(name);
  await next.open();
  if (current && current !== next) current.close();
  current = next;
  try {
    localStorage.setItem(ACTIVE_DB_KEY, name);
  } catch {
    /* localStorage 不可用時只在本次工作階段內切換 */
  }
  for (const listener of [...listeners]) listener();
  return next;
}

export function onDbSwitch(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
