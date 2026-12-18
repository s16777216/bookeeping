import { describe, expect, it } from "vitest";
import type { FinanceEdge, FinanceNode } from "@/types/finance";
import { sortByRecentUse } from "./nodeOrder";

const nodes = ["a", "b", "c", "d"].map((id) => ({ id }) as FinanceNode);
const edge = (from: string, to: string, created_at: number) =>
  ({ from_node_id: from, to_node_id: to, created_at }) as FinanceEdge;
const ids = (list: FinanceNode[]) => list.map((n) => n.id);

describe("sortByRecentUse", () => {
  const edges = [edge("a", "b", 1), edge("c", "a", 2), edge("a", "d", 3)];

  it("起點欄位只看當起點的紀錄", () => {
    expect(ids(sortByRecentUse(nodes, edges, "from_node_id"))).toEqual(["a", "c", "b", "d"]);
  });

  it("終點欄位只看當終點的紀錄", () => {
    expect(ids(sortByRecentUse(nodes, edges, "to_node_id"))).toEqual(["d", "a", "b", "c"]);
  });

  it("同一節點取最新一次，與紀錄順序無關", () => {
    const unordered = [edge("d", "a", 9), edge("b", "a", 5), edge("d", "a", 1)];
    expect(ids(sortByRecentUse(nodes, unordered, "from_node_id"))).toEqual(["d", "b", "a", "c"]);
  });

  it("沒有任何紀錄時維持原順序，且不改動原陣列", () => {
    const sorted = sortByRecentUse(nodes, [], "from_node_id");
    expect(ids(sorted)).toEqual(["a", "b", "c", "d"]);
    expect(sorted).not.toBe(nodes);
  });
});
