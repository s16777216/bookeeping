import { describe, expect, it } from "vitest";
import { useGraphEngine } from "@/composables/useGraphEngine";

/** 建立一組常用節點：我的錢包、我的銀行、外部商家、外部雇主 */
async function setup() {
  const engine = useGraphEngine();
  const wallet = await engine.createNode({ name: "錢包", owner: "me" });
  const bank = await engine.createNode({ name: "銀行", owner: "me" });
  const shop = await engine.createNode({ name: "商家", owner: "external" });
  const employer = await engine.createNode({ name: "雇主", owner: "external" });
  return { engine, wallet, bank, shop, employer };
}

describe("餘額與收支統計", () => {
  it("已執行的支出：來源減少、對象增加，計入總支出與總資產", async () => {
    const { engine, wallet, shop } = await setup();
    await engine.createEdge({ from_node_id: wallet.id, to_node_id: shop.id, amount: 100 });

    expect(engine.getNodeBalance(wallet.id)).toBe(-100);
    expect(engine.getNodeBalance(shop.id)).toBe(100);
    expect(engine.summaryMetrics.value).toMatchObject({
      totalExpense: 100,
      totalIncome: 0,
      totalAssets: -100,
    });
  });

  it("已執行的收入：計入總收入與總資產", async () => {
    const { engine, wallet, employer } = await setup();
    await engine.createEdge({ from_node_id: employer.id, to_node_id: wallet.id, amount: 5000 });

    expect(engine.getNodeBalance(wallet.id)).toBe(5000);
    expect(engine.summaryMetrics.value).toMatchObject({
      totalIncome: 5000,
      totalExpense: 0,
      totalAssets: 5000,
    });
  });

  it("我的帳戶之間轉帳：不計入收支，總資產不變", async () => {
    const { engine, wallet, bank, employer } = await setup();
    await engine.createEdge({ from_node_id: employer.id, to_node_id: bank.id, amount: 1000 });
    await engine.createEdge({ from_node_id: bank.id, to_node_id: wallet.id, amount: 300 });

    expect(engine.getNodeBalance(bank.id)).toBe(700);
    expect(engine.getNodeBalance(wallet.id)).toBe(300);
    expect(engine.summaryMetrics.value).toMatchObject({
      totalIncome: 1000,
      totalExpense: 0,
      totalAssets: 1000,
    });
  });

  it("金額一律取絕對值", async () => {
    const { engine, wallet, shop } = await setup();
    const edge = await engine.createEdge({ from_node_id: wallet.id, to_node_id: shop.id, amount: -250 });

    expect(edge.amount).toBe(250);
    expect(engine.getNodeBalance(wallet.id)).toBe(-250);
  });

  it("軟刪除的收據不計入餘額，也不出現在列表", async () => {
    const { engine, wallet, shop } = await setup();
    const edge = await engine.createEdge({ from_node_id: wallet.id, to_node_id: shop.id, amount: 100 });
    await engine.softDeleteEdge(edge.id);

    expect(engine.getNodeBalance(wallet.id)).toBe(0);
    expect(engine.edges.value).toHaveLength(0);
    expect(engine.summaryMetrics.value.totalExpense).toBe(0);
  });
});

describe("待執行款項（應收／應付）", () => {
  it("未執行的收入是應收，不影響餘額", async () => {
    const { engine, wallet, employer } = await setup();
    await engine.createEdge({
      from_node_id: employer.id,
      to_node_id: wallet.id,
      amount: 800,
      executed_at: null,
    });

    expect(engine.getNodeBalance(wallet.id)).toBe(0);
    expect(engine.pendingReceivables.value).toEqual([
      expect.objectContaining({ amount: 800, node: expect.objectContaining({ id: employer.id }) }),
    ]);
    expect(engine.summaryMetrics.value).toMatchObject({ totalReceivables: 800, totalPayables: 0 });
  });

  it("未執行的支出是應付", async () => {
    const { engine, wallet, shop } = await setup();
    await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 300,
      executed_at: null,
    });

    expect(engine.pendingPayables.value).toEqual([
      expect.objectContaining({ amount: 300, node: expect.objectContaining({ id: shop.id }) }),
    ]);
    expect(engine.summaryMetrics.value).toMatchObject({ totalReceivables: 0, totalPayables: 300 });
  });

  it("同一對象的應收與應付互相抵銷，只留淨額", async () => {
    const { engine, wallet, shop } = await setup();
    await engine.createEdge({ from_node_id: shop.id, to_node_id: wallet.id, amount: 500, executed_at: null });
    await engine.createEdge({ from_node_id: wallet.id, to_node_id: shop.id, amount: 200, executed_at: null });

    expect(engine.pendingReceivables.value).toHaveLength(1);
    expect(engine.pendingReceivables.value[0].amount).toBe(300);
    expect(engine.pendingPayables.value).toHaveLength(0);
  });

  it("完全抵銷後該對象不再出現", async () => {
    const { engine, wallet, shop } = await setup();
    await engine.createEdge({ from_node_id: shop.id, to_node_id: wallet.id, amount: 200, executed_at: null });
    await engine.createEdge({ from_node_id: wallet.id, to_node_id: shop.id, amount: 200, executed_at: null });

    expect(engine.pendingReceivables.value).toHaveLength(0);
    expect(engine.pendingPayables.value).toHaveLength(0);
  });

  it("完成後從待執行轉入餘額，復原後回到待執行", async () => {
    const { engine, wallet, employer } = await setup();
    const edge = await engine.createEdge({
      from_node_id: employer.id,
      to_node_id: wallet.id,
      amount: 800,
      executed_at: null,
    });

    await engine.completeEdge(edge.id);
    expect(engine.getNodeBalance(wallet.id)).toBe(800);
    expect(engine.pendingReceivables.value).toHaveLength(0);
    expect(engine.summaryMetrics.value.totalIncome).toBe(800);

    await engine.undoCompleteEdge(edge.id);
    expect(engine.getNodeBalance(wallet.id)).toBe(0);
    expect(engine.pendingReceivables.value).toHaveLength(1);
  });

  it("列表排序：待執行排在前面，已執行依時間由新到舊", async () => {
    const { engine, wallet, shop } = await setup();
    const old = await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 1,
      executed_at: 1_000,
    });
    const recent = await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 2,
      executed_at: 2_000,
    });
    const pending = await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 3,
      executed_at: null,
    });

    expect(engine.edges.value.map((edge) => edge.id)).toEqual([pending.id, recent.id, old.id]);
  });
});

describe("節點", () => {
  it("建立節點會去除名稱空白並帶入預設值", async () => {
    const engine = useGraphEngine();
    const mine = await engine.createNode({ name: "  錢包  ", owner: "me" });
    const other = await engine.createNode({ name: "商家", owner: "external" });

    expect(mine.name).toBe("錢包");
    expect(mine.icon).toBe("landmark");
    expect(other.icon).toBe("tag");
    expect(mine.currency).toBe("TWD");
  });

  it("封存節點後不再出現在清單，且依擁有者分組", async () => {
    const { engine, wallet, shop } = await setup();
    expect(engine.myNodes.value.map((n) => n.id)).toContain(wallet.id);
    expect(engine.externalNodes.value.map((n) => n.id)).toContain(shop.id);

    await engine.archiveNode(wallet.id);
    expect(engine.nodes.value.map((n) => n.id)).not.toContain(wallet.id);
    expect(engine.myNodes.value.map((n) => n.id)).not.toContain(wallet.id);
  });
});

describe("收據明細", () => {
  it("空的明細不儲存，有內容則保留", async () => {
    const { engine, wallet, shop } = await setup();
    const none = await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 10,
      items: [],
    });
    const some = await engine.createEdge({
      from_node_id: wallet.id,
      to_node_id: shop.id,
      amount: 10,
      items: [{ id: "i1", name: "咖啡", amount: 10 }],
    });

    expect(none.items).toBeUndefined();
    expect(some.items).toHaveLength(1);
  });
});

describe("標籤", () => {
  it("建立標籤會去除空白，空白名稱會被拒絕", async () => {
    const engine = useGraphEngine();
    const tag = await engine.createTag("  餐飲 ");

    expect(tag.name).toBe("餐飲");
    await expect(engine.createTag("   ")).rejects.toThrow("標籤名稱不可為空白");
  });

  it("同名（不分大小寫）不重複建立", async () => {
    const engine = useGraphEngine();
    const first = await engine.createTag("Coffee");
    const second = await engine.createTag("coffee");

    expect(second.id).toBe(first.id);
    expect(engine.tags.value).toHaveLength(1);
  });

  it("重新建立已封存的同名標籤會復原它", async () => {
    const engine = useGraphEngine();
    const tag = await engine.createTag("交通");
    await engine.archiveTag(tag.id);
    expect(engine.tags.value).toHaveLength(0);

    const revived = await engine.createTag("交通");
    expect(revived.id).toBe(tag.id);
    expect(engine.tags.value).toHaveLength(1);
  });

  it("改名成既有標籤的名稱會失敗，改成自己的名稱（僅大小寫不同）則可以", async () => {
    const engine = useGraphEngine();
    const a = await engine.createTag("Alpha");
    await engine.createTag("Beta");

    await expect(engine.renameTag(a.id, "beta")).rejects.toThrow("已有同名標籤");
    await engine.renameTag(a.id, "ALPHA");
    expect(engine.tags.value.find((tag) => tag.id === a.id)?.name).toBe("ALPHA");
  });
});

describe("初始化", () => {
  it("init 會寫入預設資料，重複呼叫不會重複建立", async () => {
    const engine = useGraphEngine();
    await engine.init();
    const count = engine.nodes.value.length;
    expect(count).toBeGreaterThan(0);

    await engine.init();
    expect(engine.nodes.value).toHaveLength(count);
  });
});
