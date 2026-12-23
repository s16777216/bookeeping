import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { PocketBaseStore } from "./sync/pocketbase-store.js";

const secret = process.env.INTERNAL_SECRET;
if (!secret) {
  console.error("INTERNAL_SECRET is required");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3000);
/** 建置映像時寫入的 HEAD SHA；本機執行沒有這個檔案 */
function readVersion(): string {
  try {
    return readFileSync(new URL("./version.txt", import.meta.url), "utf8").trim() || "dev";
  } catch {
    return "dev";
  }
}

/** 同步需要以 Superuser 身分存取 PocketBase；缺少設定時只停用同步，其他路由照常 */
function createSyncStore(): PocketBaseStore | undefined {
  const url = process.env.POCKETBASE_URL;
  const email = process.env.PB_SUPERUSER_EMAIL;
  const password = process.env.PB_SUPERUSER_PASSWORD;
  if (!url || !email || !password) {
    console.warn("POCKETBASE_URL / PB_SUPERUSER_EMAIL / PB_SUPERUSER_PASSWORD not set: sync is disabled");
    return undefined;
  }
  return new PocketBaseStore({ url, email, password });
}

serve({ fetch: createApp(secret, readVersion(), { syncStore: createSyncStore() }).fetch, port }, (info) => {
  console.log(`hono listening on :${info.port}`);
});
