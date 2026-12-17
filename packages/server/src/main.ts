import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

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

serve({ fetch: createApp(secret, readVersion()).fetch, port }, (info) => {
  console.log(`hono listening on :${info.port}`);
});
