import {
  StoreError,
  type CollectionName,
  type CursorPos,
  type Row,
  type SyncStore,
} from "./types.js";
import { SAFE_ID, isPbDate, isPbId } from "./validate.js";

export interface PocketBaseConfig {
  url: string;
  email: string;
  password: string;
  fetch?: typeof fetch;
  now?: () => number;
}

/** 一次查詢最多帶入的 client_id 數量，避免 filter 過長 */
const CHUNK = 50;
/** token 到期前多久就重新登入（毫秒） */
const REFRESH_MARGIN_MS = 60 * 1000;

/** PocketBase 的 filter 沒有參數綁定，所以所有放進 filter 的值都必須先驗證為安全字元 */
function assertUserId(id: string): void {
  if (!isPbId(id)) throw new StoreError("Invalid user id");
}

function positionFilter(after: CursorPos | null): string {
  if (!after) return "";
  if (!isPbDate(after.u) || !isPbId(after.id)) throw new StoreError("Invalid cursor");
  // (updated, id) 複合游標：嚴格大於上一筆，不重複也不漏同毫秒的紀錄
  return ` && (updated > "${after.u}" || (updated = "${after.u}" && id > "${after.id}"))`;
}

function jwtExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      exp?: unknown;
    };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export class PocketBaseStore implements SyncStore {
  private token: string | null = null;
  private tokenExpiresAt = 0;
  private readonly http: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly config: PocketBaseConfig) {
    this.http = config.fetch ?? fetch;
    this.now = config.now ?? Date.now;
  }

  // ───────── 認證：快取 Superuser token，到期或被拒絕（401／403）時重新登入 ─────────

  private async login(): Promise<string> {
    const res = await this.http(`${this.config.url}/api/collections/_superusers/auth-with-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identity: this.config.email, password: this.config.password }),
    });
    if (!res.ok) throw new StoreError(`Superuser login failed (${res.status})`);
    const data = (await res.json()) as { token?: unknown };
    if (typeof data.token !== "string") throw new StoreError("Superuser login returned no token");
    this.token = data.token;
    this.tokenExpiresAt = jwtExpiry(data.token) ?? this.now() + 60 * 60 * 1000;
    return data.token;
  }

  private async getToken(): Promise<string> {
    if (this.token && this.now() < this.tokenExpiresAt - REFRESH_MARGIN_MS) return this.token;
    return this.login();
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const send = async (token: string) =>
      this.http(`${this.config.url}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: token, "Content-Type": "application/json" },
      });
    let res = await send(await this.getToken());
    // token 失效時 PocketBase 把請求視為未登入：因為同步用的 collection 規則皆為 null（僅 Superuser），
    // 回應是 403 而不是 401（實測 v0.40.6），所以兩者都視為要重新登入，且只重試一次
    if (res.status === 401 || res.status === 403) {
      this.token = null;
      res = await send(await this.login());
    }
    if (!res.ok) throw new StoreError(`PocketBase request failed (${res.status})`);
    return res;
  }

  // ───────── 讀寫 ─────────

  private async list(
    collection: CollectionName,
    filter: string,
    opts: { perPage: number; sort?: string; withTotal?: boolean },
  ): Promise<{ items: Row[]; totalItems: number }> {
    const params = new URLSearchParams({ filter, perPage: String(opts.perPage), page: "1" });
    if (opts.sort) params.set("sort", opts.sort);
    if (!opts.withTotal) params.set("skipTotal", "1");
    const res = await this.request(`/api/collections/${collection}/records?${params}`);
    const data = (await res.json()) as { items?: Row[]; totalItems?: number };
    return { items: data.items ?? [], totalItems: data.totalItems ?? -1 };
  }

  async findByClientIds(collection: CollectionName, userId: string, clientIds: string[]): Promise<Row[]> {
    assertUserId(userId);
    const rows: Row[] = [];
    for (let i = 0; i < clientIds.length; i += CHUNK) {
      const chunk = clientIds.slice(i, i + CHUNK);
      if (chunk.some((id) => !SAFE_ID.test(id))) throw new StoreError("Invalid client id");
      const any = chunk.map((id) => `client_id="${id}"`).join(" || ");
      const { items } = await this.list(collection, `user="${userId}" && (${any})`, { perPage: CHUNK });
      rows.push(...items);
    }
    return rows;
  }

  async create(collection: CollectionName, body: Record<string, unknown>): Promise<Row> {
    const res = await this.request(`/api/collections/${collection}/records`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return (await res.json()) as Row;
  }

  async update(collection: CollectionName, id: string, body: Record<string, unknown>): Promise<Row> {
    if (!isPbId(id)) throw new StoreError("Invalid record id");
    const res = await this.request(`/api/collections/${collection}/records/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return (await res.json()) as Row;
  }

  async listActiveTags(userId: string): Promise<Row[]> {
    assertUserId(userId);
    const { items } = await this.list("tags", `user="${userId}" && is_deleted=false`, { perPage: 1000 });
    return items;
  }

  async listChanges(
    collection: CollectionName,
    userId: string,
    after: CursorPos | null,
    limit: number,
  ): Promise<Row[]> {
    assertUserId(userId);
    const { items } = await this.list(collection, `user="${userId}"${positionFilter(after)}`, {
      perPage: limit,
      sort: "updated,id",
    });
    return items;
  }

  async countChanges(collection: CollectionName, userId: string, after: CursorPos | null): Promise<number> {
    assertUserId(userId);
    const { totalItems } = await this.list(collection, `user="${userId}"${positionFilter(after)}`, {
      perPage: 1,
      withTotal: true,
    });
    return totalItems;
  }
}
