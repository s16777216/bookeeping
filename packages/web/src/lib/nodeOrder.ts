import type { FinanceEdge, FinanceNode } from "@/types/finance";

/**
 * 依節點最近一次在該欄位（起點或終點）記帳的時間排序，最近的在前。
 * 沒在該欄位用過的節點排在後面，維持原本順序。
 */
export function sortByRecentUse(
  nodes: FinanceNode[],
  edges: FinanceEdge[],
  field: "from_node_id" | "to_node_id",
): FinanceNode[] {
  const lastUsed = new Map<string, number>();
  for (const edge of edges) {
    const id = edge[field];
    lastUsed.set(id, Math.max(lastUsed.get(id) ?? 0, edge.created_at));
  }
  return [...nodes].sort((a, b) => (lastUsed.get(b.id) ?? 0) - (lastUsed.get(a.id) ?? 0));
}
