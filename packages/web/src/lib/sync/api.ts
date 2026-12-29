import { pb } from "@/lib/pocketbase";
import type { SyncApi } from "./types";

const BASE = "/api/custom/sync";

/** 正式環境：經同源的 PocketBase 轉接層呼叫 Hono，登入 token 由 SDK 自動帶上 */
export const pbSyncApi: SyncApi = {
  push: (body) => pb.send(`${BASE}/push`, { method: "POST", body }),
  pull: (cursor, limit = 500) =>
    pb.send(`${BASE}/pull`, { query: { cursor: JSON.stringify(cursor), limit } }),
  status: (cursor) => pb.send(`${BASE}/status`, { query: { cursor: JSON.stringify(cursor) } }),
};
