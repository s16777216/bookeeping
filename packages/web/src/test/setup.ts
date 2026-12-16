import "fake-indexeddb/auto";
import { beforeEach } from "vitest";
import { db } from "@/db";

// 每個測試前清空資料表，確保測試之間互不影響
beforeEach(async () => {
  await db.transaction("rw", db.nodes, db.edges, db.tags, async () => {
    await db.nodes.clear();
    await db.edges.clear();
    await db.tags.clear();
  });
});
