import {
  COLLECTIONS,
  type CollectionName,
  type Cursor,
  type CursorPos,
  type EdgeRecord,
  type NodeRecord,
  type PushResponse,
  type PushResult,
  type Row,
  type SyncStore,
  type TagRecord,
  type WireRecords,
} from "./types.js";
import { SAFE_ID, parseEdge, parseNode, parseTag } from "./validate.js";

/** 單次上傳每種資料最多筆數 */
export const MAX_PUSH_PER_COLLECTION = 200;
/** 下載單頁筆數（PocketBase 單頁上限為 1000） */
export const DEFAULT_PULL_LIMIT = 500;
export const MAX_PULL_LIMIT = 1000;
/** 裝置時鐘超前伺服器超過這個時間，以伺服器時間取代 */
const MAX_FUTURE_MS = 5 * 60 * 1000;

export interface SyncDeps {
  store: SyncStore;
  now: () => number;
}

type Parsers = { [K in CollectionName]: (raw: unknown) => WireRecords[K] | null };
const PARSERS: Parsers = { nodes: parseNode, edges: parseEdge, tags: parseTag };

// ───────── 前端資料 ⇄ PocketBase 資料列 ─────────

function toBody(
  collection: CollectionName,
  userId: string,
  rec: NodeRecord | EdgeRecord | TagRecord,
  updatedAt: number,
): Record<string, unknown> {
  const base = { user: userId, client_id: rec.id, updated_at: updatedAt, is_deleted: rec.is_deleted };
  if (collection === "nodes") {
    const n = rec as NodeRecord;
    return {
      ...base,
      name: n.name,
      owner: n.owner,
      currency: n.currency ?? "",
      icon: n.icon ?? "",
      color: n.color ?? "",
    };
  }
  if (collection === "tags") {
    const t = rec as TagRecord;
    return { ...base, name: t.name, normalized_name: t.normalized_name };
  }
  const e = rec as EdgeRecord;
  return {
    ...base,
    from_node_id: e.from_node_id,
    to_node_id: e.to_node_id,
    amount: e.amount,
    created_at: e.created_at,
    // PocketBase 的 number 沒有 null，以 0 代表尚未執行
    executed_at: e.executed_at ?? 0,
    tag_ids: e.tag_ids ?? [],
    memo: e.memo ?? "",
    receipt_no: e.receipt_no ?? "",
    items: e.items ?? [],
  };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : 0);
const orUndef = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

export function fromRow<C extends CollectionName>(collection: C, row: Row): WireRecords[C];
export function fromRow(collection: CollectionName, row: Row): NodeRecord | EdgeRecord | TagRecord {
  const base = { id: row.client_id, updated_at: row.updated_at, is_deleted: row.is_deleted === true };
  if (collection === "nodes") {
    return {
      ...base,
      name: str(row.name),
      owner: row.owner === "external" ? "external" : "me",
      currency: orUndef(row.currency),
      icon: orUndef(row.icon),
      color: orUndef(row.color),
    };
  }
  if (collection === "tags") {
    return { ...base, name: str(row.name), normalized_name: str(row.normalized_name) };
  }
  return {
    ...base,
    from_node_id: str(row.from_node_id),
    to_node_id: str(row.to_node_id),
    amount: num(row.amount),
    created_at: num(row.created_at),
    executed_at: num(row.executed_at) > 0 ? num(row.executed_at) : null,
    tag_ids: Array.isArray(row.tag_ids) ? (row.tag_ids as string[]) : [],
    memo: orUndef(row.memo),
    receipt_no: orUndef(row.receipt_no),
    items: Array.isArray(row.items) && row.items.length > 0 ? (row.items as EdgeRecord["items"]) : undefined,
  };
}

// ───────── push ─────────

export type PushOutcome =
  | { ok: true; response: PushResponse }
  | { ok: false; error: string };

export async function push(userId: string, body: unknown, deps: SyncDeps): Promise<PushOutcome> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Body must be an object" };
  }
  const input = body as Record<string, unknown>;
  const lists = {} as Record<CollectionName, unknown[]>;
  for (const name of COLLECTIONS) {
    const list = input[name] ?? [];
    if (!Array.isArray(list)) return { ok: false, error: `${name} must be an array` };
    if (list.length > MAX_PUSH_PER_COLLECTION) {
      return { ok: false, error: `${name} exceeds ${MAX_PUSH_PER_COLLECTION} records` };
    }
    lists[name] = list;
  }

  const response = { nodes: [], edges: [], tags: [] } as PushResponse;
  for (const name of COLLECTIONS) {
    response[name] = await pushCollection(name, userId, lists[name], deps);
  }
  return { ok: true, response };
}

async function pushCollection<C extends CollectionName>(
  collection: C,
  userId: string,
  rawList: unknown[],
  deps: SyncDeps,
): Promise<PushResult[]> {
  const { store, now } = deps;
  const parse = PARSERS[collection] as (raw: unknown) => WireRecords[C] | null;
  const parsed = rawList.map((raw) => ({ raw, rec: parse(raw) }));

  const ids = parsed.flatMap((p) => (p.rec ? [p.rec.id] : []));
  const existing = new Map<string, Row>();
  if (ids.length > 0) {
    for (const row of await store.findByClientIds(collection, userId, [...new Set(ids)])) {
      existing.set(row.client_id, row);
    }
  }

  // 標籤需要檢查 normalized_name 是否與其他未刪除標籤重複，只在需要時才讀取
  let activeTags: Row[] | null = null;
  const needsTagCheck = collection === "tags" && parsed.some((p) => p.rec && !p.rec.is_deleted);
  if (needsTagCheck) activeTags = await store.listActiveTags(userId);

  const results: PushResult[] = [];
  for (const { raw, rec } of parsed) {
    if (!rec) {
      const rawId = typeof raw === "object" && raw !== null ? (raw as { id?: unknown }).id : undefined;
      results.push({ id: typeof rawId === "string" && SAFE_ID.test(rawId) ? rawId : null, status: "invalid" });
      continue;
    }

    const at = now();
    const updatedAt = rec.updated_at > at + MAX_FUTURE_MS ? at : rec.updated_at;
    const current = existing.get(rec.id);
    if (current && current.updated_at >= updatedAt) {
      results.push({ id: rec.id, status: "stale" });
      continue;
    }

    if (collection === "tags" && activeTags && !rec.is_deleted) {
      const normalized = (rec as TagRecord).normalized_name;
      const dup = activeTags.find((t) => t.normalized_name === normalized && t.client_id !== rec.id);
      if (dup) {
        results.push({ id: rec.id, status: "duplicate_tag", canonical: dup.client_id });
        continue;
      }
    }

    const body = toBody(collection, userId, rec, updatedAt);
    const saved = current
      ? await store.update(collection, current.id, body)
      : await store.create(collection, body);
    existing.set(rec.id, saved);

    if (activeTags) {
      activeTags = activeTags.filter((t) => t.client_id !== rec.id);
      if (!rec.is_deleted) activeTags.push(saved);
    }
    results.push({ id: rec.id, status: "accepted" });
  }
  return results;
}

// ───────── pull ─────────

export interface PullResponse {
  nodes: NodeRecord[];
  edges: EdgeRecord[];
  tags: TagRecord[];
  cursor: Cursor;
  hasMore: boolean;
}

export function clampLimit(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return DEFAULT_PULL_LIMIT;
  if (!/^\d{1,5}$/.test(raw)) return null;
  const n = Number(raw);
  if (n < 1) return null;
  return Math.min(n, MAX_PULL_LIMIT);
}

export async function pull(
  userId: string,
  cursor: Cursor,
  limit: number,
  deps: SyncDeps,
): Promise<PullResponse> {
  const next: Cursor = { ...cursor };
  let hasMore = false;
  const out = { nodes: [], edges: [], tags: [] } as unknown as Pick<PullResponse, CollectionName>;

  for (const name of COLLECTIONS) {
    const rows = await deps.store.listChanges(name, userId, cursor[name] ?? null, limit);
    (out[name] as unknown[]) = rows.map((row) => fromRow(name, row));
    const last = rows[rows.length - 1];
    if (last) next[name] = { u: last.updated, id: last.id } satisfies CursorPos;
    if (rows.length === limit) hasMore = true;
  }
  return { ...out, cursor: next, hasMore };
}

// ───────── status ─────────

export interface StatusResponse {
  nodes: number;
  edges: number;
  tags: number;
  total: number;
}

export async function status(userId: string, cursor: Cursor, deps: SyncDeps): Promise<StatusResponse> {
  const counts = { nodes: 0, edges: 0, tags: 0 };
  for (const name of COLLECTIONS) {
    counts[name] = await deps.store.countChanges(name, userId, cursor[name] ?? null);
  }
  return { ...counts, total: counts.nodes + counts.edges + counts.tags };
}
