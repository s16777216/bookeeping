import type { FinanceDatabase } from "@/db";

/**
 * 把訪客資料庫的內容併入帳號資料庫，全部標為待上傳（由之後的 push 送出）。
 * 以 id 寫入，重複執行（例如中途失敗後重試）是冪等的。
 *
 * 標籤依 normalized_name 去重，以帳號資料庫（雲端已有）的標籤為準：
 * 訪客的同名標籤不匯入，收據改引用既有標籤。
 */
export async function importGuestData(guest: FinanceDatabase, target: FinanceDatabase): Promise<void> {
  const [nodes, edges, tags] = await Promise.all([
    guest.nodes.toArray(),
    guest.edges.toArray(),
    guest.tags.toArray(),
  ]);

  await target.transaction("rw", [target.nodes, target.edges, target.tags], async () => {
    const alias = new Map<string, string>();
    const importedTags = [];
    for (const tag of tags) {
      const other = await target.tags.where("normalized_name").equals(tag.normalized_name).first();
      if (!other || other.id === tag.id) {
        importedTags.push({ ...tag, dirty: 1 as const });
      } else if (tag.is_deleted) {
        continue;
      } else if (other.is_deleted) {
        // 雲端同名但已刪除：讓位給訪客正在使用的標籤
        await target.tags.delete(other.id);
        importedTags.push({ ...tag, dirty: 1 as const });
      } else {
        alias.set(tag.id, other.id);
      }
    }
    await target.tags.bulkPut(importedTags);
    await target.nodes.bulkPut(nodes.map((node) => ({ ...node, dirty: 1 as const })));
    await target.edges.bulkPut(
      edges.map((edge) => ({
        ...edge,
        tag_ids: edge.tag_ids?.map((id) => alias.get(id) ?? id),
        dirty: 1 as const,
      })),
    );
  });
}
