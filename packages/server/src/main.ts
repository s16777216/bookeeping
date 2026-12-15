import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const secret = process.env.INTERNAL_SECRET;
if (!secret) {
  console.error("INTERNAL_SECRET is required");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: createApp(secret).fetch, port }, (info) => {
  console.log(`hono listening on :${info.port}`);
});
