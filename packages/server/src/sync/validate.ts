import type {
  Cursor,
  CursorPos,
  EdgeRecord,
  NodeRecord,
  ReceiptItem,
  TagRecord,
} from "./types.js";
import { COLLECTIONS } from "./types.js";

/**
 * PocketBase 會悄悄把錯誤型別轉成 0／空字串而不報錯，
 * 所以所有進入儲存層的資料都要先在這裡驗證型別與範圍。
 */

/** 前端 ULID／品項 id 等：只允許安全字元，同時避免在 PocketBase filter 中被當成語法 */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** PocketBase 預設記錄 id */
const PB_ID = /^[a-z0-9]{15}$/;
/** PocketBase 的日期字串，例如 2026-12-23 02:48:32.602Z（原樣使用，不轉換） */
const PB_DATE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?Z?$/;

const MAX_TEXT = 200;
const MAX_MEMO = 2000;
const MAX_TAGS_PER_EDGE = 100;
const MAX_ITEMS_PER_EDGE = 200;
const MAX_AMOUNT = 1e12;

type Raw = Record<string, unknown>;

function isObject(v: unknown): v is Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function text(v: unknown, max = MAX_TEXT): string | null {
  return typeof v === "string" && v.length <= max ? v : null;
}

function optionalText(v: unknown, max = MAX_TEXT): string | undefined | null {
  if (v === undefined || v === null) return undefined;
  return text(v, max);
}

function timestamp(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
}

function money(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= MAX_AMOUNT ? v : null;
}

function safeId(v: unknown): string | null {
  return typeof v === "string" && SAFE_ID.test(v) ? v : null;
}

export function parseNode(raw: unknown): NodeRecord | null {
  if (!isObject(raw)) return null;
  const id = safeId(raw.id);
  const name = text(raw.name);
  const updated_at = timestamp(raw.updated_at);
  const currency = optionalText(raw.currency, 16);
  const icon = optionalText(raw.icon, 64);
  const color = optionalText(raw.color, 32);
  if (!id || name === null || !updated_at) return null;
  if (raw.owner !== "me" && raw.owner !== "external") return null;
  if (typeof raw.is_deleted !== "boolean") return null;
  if (currency === null || icon === null || color === null) return null;
  return { id, name, owner: raw.owner, currency, icon, color, updated_at, is_deleted: raw.is_deleted };
}

export function parseTag(raw: unknown): TagRecord | null {
  if (!isObject(raw)) return null;
  const id = safeId(raw.id);
  const name = text(raw.name);
  const normalized_name = text(raw.normalized_name);
  const updated_at = timestamp(raw.updated_at);
  if (!id || name === null || normalized_name === null || !updated_at) return null;
  if (typeof raw.is_deleted !== "boolean") return null;
  return { id, name, normalized_name, updated_at, is_deleted: raw.is_deleted };
}

function parseItems(v: unknown): ReceiptItem[] | undefined | null {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.length > MAX_ITEMS_PER_EDGE) return null;
  const items: ReceiptItem[] = [];
  for (const entry of v) {
    if (!isObject(entry)) return null;
    const id = safeId(entry.id);
    const name = text(entry.name);
    const amount = money(entry.amount);
    if (!id || name === null || amount === null) return null;
    let quantity: number | undefined;
    if (entry.quantity !== undefined && entry.quantity !== null) {
      const q = money(entry.quantity);
      if (q === null) return null;
      quantity = q;
    }
    items.push({ id, name, amount, quantity });
  }
  return items;
}

function parseTagIds(v: unknown): string[] | undefined | null {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.length > MAX_TAGS_PER_EDGE) return null;
  const ids: string[] = [];
  for (const entry of v) {
    const id = safeId(entry);
    if (!id) return null;
    ids.push(id);
  }
  return ids;
}

export function parseEdge(raw: unknown): EdgeRecord | null {
  if (!isObject(raw)) return null;
  const id = safeId(raw.id);
  const from_node_id = safeId(raw.from_node_id);
  const to_node_id = safeId(raw.to_node_id);
  const amount = money(raw.amount);
  const created_at = timestamp(raw.created_at);
  const updated_at = timestamp(raw.updated_at);
  const memo = optionalText(raw.memo, MAX_MEMO);
  const receipt_no = optionalText(raw.receipt_no, 64);
  const tag_ids = parseTagIds(raw.tag_ids);
  const items = parseItems(raw.items);
  if (!id || !from_node_id || !to_node_id || amount === null || !created_at || !updated_at) return null;
  if (typeof raw.is_deleted !== "boolean") return null;
  if (memo === null || receipt_no === null || tag_ids === null || items === null) return null;
  let executed_at: number | null = null;
  if (raw.executed_at !== null && raw.executed_at !== undefined) {
    executed_at = timestamp(raw.executed_at);
    if (executed_at === null) return null;
  }
  return {
    id,
    from_node_id,
    to_node_id,
    amount,
    created_at,
    executed_at,
    tag_ids,
    memo,
    receipt_no,
    items,
    updated_at,
    is_deleted: raw.is_deleted,
  };
}

function parsePos(v: unknown): CursorPos | null {
  if (!isObject(v)) return null;
  if (typeof v.u !== "string" || !PB_DATE.test(v.u)) return null;
  if (typeof v.id !== "string" || !PB_ID.test(v.id)) return null;
  return { u: v.u, id: v.id };
}

/** 解析 `?cursor=<json>`；空值代表從頭。格式錯誤回傳 null（呼叫端回 400） */
export function parseCursor(raw: string | undefined): Cursor | null {
  if (raw === undefined || raw === "") return {};
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(json)) return null;
  const cursor: Cursor = {};
  for (const name of COLLECTIONS) {
    if (json[name] === undefined) continue;
    const pos = parsePos(json[name]);
    if (!pos) return null;
    cursor[name] = pos;
  }
  return cursor;
}

export function isPbId(v: string): boolean {
  return PB_ID.test(v);
}
export function isPbDate(v: string): boolean {
  return PB_DATE.test(v);
}
