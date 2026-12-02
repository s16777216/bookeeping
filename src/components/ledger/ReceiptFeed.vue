<script setup lang="ts">
import type { FinanceEdge, FinanceNode, FinanceTag } from "@/types/finance";
import ReceiptCard from "@/components/ledger/ReceiptCard.vue";

const props = defineProps<{
  edges: FinanceEdge[];
  nodeMap: Map<string, FinanceNode>;
  tagMap: Map<string, FinanceTag>;
  searching: boolean;
  searchQuery: string;
  onSelectEdge: (edge: FinanceEdge) => void;
  onOpenEntry: () => void;
}>();
</script>

<template>
  <div class="receipt-feed-container">
    <div class="feed-header-row">
      <h3>{{ props.searching ? `搜尋結果（全部日期）` : "已執行交易" }}</h3>
      <span class="count">{{ props.edges.length }} 筆</span>
    </div>

    <ReceiptCard
      v-for="edge in props.edges"
      :key="edge.id"
      :edge="edge"
      :node-map="nodeMap"
      :tag-map="tagMap"
      @select="props.onSelectEdge"
    />

    <div v-if="!props.edges.length" class="empty">
      <p v-if="props.searching">沒有符合「{{ props.searchQuery }}」的交易。</p>
      <template v-else>
        <p>這天還沒有交易，記一筆吧。</p>
        <button class="empty-cta" @click="props.onOpenEntry">＋ 記一筆</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.receipt-feed-container {
  padding: 10px 20px 30px;
  flex: 1;
}
.feed-header-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin: 8px 0;
}
.feed-header-row h3 {
  font-size: 11px;
  color: var(--text-secondary);
  margin: 0;
}
.count {
  font-size: 11px;
  color: var(--text-secondary);
}
.empty {
  text-align: center;
  padding: 32px 0;
  color: var(--text-secondary);
  font-size: 13px;
}
.empty p {
  margin: 0 0 12px;
}
.empty-cta {
  border: 0;
  border-radius: 999px;
  padding: 10px 18px;
  background: var(--text-primary);
  color: #fff;
  font-size: 13px;
  cursor: pointer;
}
</style>
