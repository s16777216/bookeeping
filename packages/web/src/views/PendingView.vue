<script setup lang="ts">
import { computed } from "vue";
import type { FinanceEdge, FinanceNode, FinanceTag } from "@/types/finance";
import ReceiptCard from "@/components/ledger/ReceiptCard.vue";

const props = defineProps<{
  edges: FinanceEdge[];
  nodeMap: Map<string, FinanceNode>;
  tagMap: Map<string, FinanceTag>;
  onSelectEdge: (edge: FinanceEdge) => void;
  onCompleteEdge: (edge: FinanceEdge) => void;
}>();

const pending = computed(() => props.edges.filter((edge) => !edge.executed_at));

const receivables = computed(() =>
  pending.value.filter(
    (edge) => props.nodeMap.get(edge.from_node_id)?.owner === "external",
  ),
);
const payables = computed(() =>
  pending.value.filter(
    (edge) => props.nodeMap.get(edge.to_node_id)?.owner === "external",
  ),
);
const others = computed(() =>
  pending.value.filter(
    (edge) =>
      props.nodeMap.get(edge.from_node_id)?.owner !== "external" &&
      props.nodeMap.get(edge.to_node_id)?.owner !== "external",
  ),
);
</script>

<template>
  <div class="pending-view animate-fade-in">
    <div class="pending-header">
      <h2>待執行</h2>
      <span class="count">{{ pending.length }} 筆</span>
    </div>

    <section v-if="receivables.length">
      <h3>待收款</h3>
      <ReceiptCard
        v-for="edge in receivables"
        :key="edge.id"
        :edge="edge"
        :node-map="nodeMap"
        :tag-map="tagMap"
        :on-complete="() => props.onCompleteEdge(edge)"
        @select="props.onSelectEdge"
      />
    </section>

    <section v-if="payables.length">
      <h3>待付款</h3>
      <ReceiptCard
        v-for="edge in payables"
        :key="edge.id"
        :edge="edge"
        :node-map="nodeMap"
        :tag-map="tagMap"
        :on-complete="() => props.onCompleteEdge(edge)"
        @select="props.onSelectEdge"
      />
    </section>

    <section v-if="others.length">
      <h3>待執行</h3>
      <ReceiptCard
        v-for="edge in others"
        :key="edge.id"
        :edge="edge"
        :node-map="nodeMap"
        :tag-map="tagMap"
        :on-complete="() => props.onCompleteEdge(edge)"
        @select="props.onSelectEdge"
      />
    </section>

    <div v-if="!pending.length" class="empty">
      <p>沒有待執行的項目。</p>
    </div>
  </div>
</template>

<style scoped>
.pending-view {
  flex: 1;
  padding: 16px 20px 30px;
}
.pending-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 4px;
}
.pending-header h2 {
  font-size: 16px;
  margin: 0;
}
.count {
  font-size: 11px;
  color: var(--text-secondary);
}
h3 {
  font-size: 11px;
  color: var(--text-secondary);
  margin: 18px 0 8px;
}
.empty {
  text-align: center;
  padding: 48px 0;
  color: var(--text-secondary);
  font-size: 13px;
}
</style>
