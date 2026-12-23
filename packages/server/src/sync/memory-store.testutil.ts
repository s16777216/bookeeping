import {
  StoreError,
  type CollectionName,
  type CursorPos,
  type Row,
  type SyncStore,
} from "./types.js";

/**
 * 測試用的記憶體儲存層，行為對齊 PocketBase：
 * - (user, client_id) 唯一
 * - updated 由伺服器設定、格式為 `YYYY-MM-DD HH:mm:ss.SSSZ`
 * - 依 (updated, id) 排序
 * `sameMs` 讓所有寫入共用同一個 updated，用來測試同毫秒的邊界。
 */
export class MemoryStore implements SyncStore {
  private rows: Record<CollectionName, Row[]> = { nodes: [], edges: [], tags: [] };
  private counter = 0;
  readonly calls = { create: 0, update: 0 };

  constructor(private readonly opts: { sameMs?: boolean } = {}) {}

  private stamp(): string {
    const n = this.opts.sameMs ? 1 : ++this.counter;
    const d = new Date(Date.UTC(2026, 0, 1) + n * 1000 + 123);
    return d.toISOString().replace("T", " ");
  }

  private nextId(): string {
    return `r${String(++this.counter).padStart(14, "0")}`;
  }

  private owned(collection: CollectionName, userId: string): Row[] {
    return this.rows[collection].filter((r) => r.user === userId);
  }

  async findByClientIds(collection: CollectionName, userId: string, clientIds: string[]): Promise<Row[]> {
    return this.owned(collection, userId)
      .filter((r) => clientIds.includes(r.client_id))
      .map((r) => ({ ...r }));
  }

  async create(collection: CollectionName, body: Record<string, unknown>): Promise<Row> {
    this.calls.create++;
    const dup = this.rows[collection].some((r) => r.user === body.user && r.client_id === body.client_id);
    if (dup) throw new StoreError("validation_not_unique");
    const row = { ...body, id: this.nextId(), updated: this.stamp() } as Row;
    this.rows[collection].push(row);
    return { ...row };
  }

  async update(collection: CollectionName, id: string, body: Record<string, unknown>): Promise<Row> {
    this.calls.update++;
    const row = this.rows[collection].find((r) => r.id === id);
    if (!row) throw new StoreError("not found");
    Object.assign(row, body, { updated: this.stamp() });
    return { ...row };
  }

  async listActiveTags(userId: string): Promise<Row[]> {
    return this.owned("tags", userId)
      .filter((r) => !r.is_deleted)
      .map((r) => ({ ...r }));
  }

  private changes(collection: CollectionName, userId: string, after: CursorPos | null): Row[] {
    return this.owned(collection, userId)
      .filter((r) => !after || r.updated > after.u || (r.updated === after.u && r.id > after.id))
      .sort((a, b) => (a.updated === b.updated ? (a.id < b.id ? -1 : 1) : a.updated < b.updated ? -1 : 1));
  }

  async listChanges(
    collection: CollectionName,
    userId: string,
    after: CursorPos | null,
    limit: number,
  ): Promise<Row[]> {
    return this.changes(collection, userId, after)
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }

  async countChanges(collection: CollectionName, userId: string, after: CursorPos | null): Promise<number> {
    return this.changes(collection, userId, after).length;
  }

  /** 測試輔助：直接讀目前儲存的資料列 */
  dump(collection: CollectionName, userId: string): Row[] {
    return this.owned(collection, userId).map((r) => ({ ...r }));
  }
}
