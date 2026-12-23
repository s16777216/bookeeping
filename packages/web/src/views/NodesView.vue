<script setup lang="ts">
import { computed, ref } from "vue";
import { WalletCards, Plus, Pencil } from "lucide-vue-next";
import type { FinanceNode, NodeOwner } from "@/types/finance";
import NodeFormSheet from "@/components/sheets/NodeFormSheet.vue";
import NodeIcon from "@/components/common/NodeIcon.vue";

const props = defineProps<{
  nodes: FinanceNode[];
  onCreateNode: (payload: {
    name: string;
    owner: NodeOwner;
    icon?: string;
    color?: string;
  }) => Promise<FinanceNode>;
  onUpdateNode: (
    id: string,
    updates: Partial<Omit<FinanceNode, "id" | "updated_at">>,
  ) => Promise<void>;
  onArchiveNode: (id: string) => Promise<void>;
}>();

const selectedNode = ref<FinanceNode | null>(null);
const isSheetOpen = ref(false);
/** 目前顯示的節點分類 */
const activeTab = ref<NodeOwner>("me");

const mine = computed(() => props.nodes.filter((node) => node.owner === "me"));
const external = computed(() =>
  props.nodes.filter((node) => node.owner === "external"),
);

const tabs = computed(() => [
  { key: "me" as NodeOwner, title: "我的帳戶", items: mine.value },
  { key: "external" as NodeOwner, title: "外部對象", items: external.value },
]);
const activeGroup = computed(
  () => tabs.value.find((tab) => tab.key === activeTab.value)!,
);

function openCreate() {
  selectedNode.value = null;
  isSheetOpen.value = true;
}

function openEdit(node: FinanceNode) {
  selectedNode.value = node;
  isSheetOpen.value = true;
}
</script>

<template>
  <div class="nodes-view-container animate-fade-in">
    <div class="view-header">
      <div>
        <div class="view-title">
          <WalletCards :size="18" />
          <span>節點管理</span>
        </div>
        <div class="view-subtitle">點擊任一節點卡片即可進行編輯或刪除</div>
      </div>
      <button class="add-btn" @click="openCreate">
        <Plus :size="14" />
        <span>新增</span>
      </button>
    </div>

    <!-- 我的帳戶 / 外部對象切換 -->
    <div class="tabs" role="tablist" aria-label="節點分類">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === tab.key }"
        role="tab"
        :aria-selected="activeTab === tab.key"
        @click="activeTab = tab.key"
      >
        {{ tab.title }}（{{ tab.items.length }}）
      </button>
    </div>

    <section class="group">
      <div v-if="activeGroup.items.length" class="grid">
        <article
          v-for="node in activeGroup.items"
          :key="node.id"
          class="node-card"
          @click="openEdit(node)"
        >
          <span class="node-icon">
            <NodeIcon :name="node.icon" :color="node.color" :size="20" />
          </span>
          <div class="grow">
            <strong>{{ node.name }}</strong>
            <small>{{ node.owner === "me" ? "我的帳戶" : "外部對象" }}</small>
          </div>
          <span class="edit-hint">
            <Pencil :size="13" />
          </span>
        </article>
      </div>
      <p v-else class="empty">尚無{{ activeGroup.title }}</p>
    </section>

    <!-- 節點通用表單抽屜（支援新增與編輯） -->
    <NodeFormSheet
      :is-open="isSheetOpen"
      :node="selectedNode"
      :default-owner="activeTab"
      :on-create="props.onCreateNode"
      :on-update="props.onUpdateNode"
      :on-archive="props.onArchiveNode"
      @close="isSheetOpen = false"
    />
  </div>
</template>

<style scoped>
.nodes-view-container {
  padding: 16px 20px 30px;
}
.view-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.view-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}
.view-subtitle,
small,
.empty {
  font-size: 11px;
  color: var(--text-secondary);
}
.add-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: 8px;
  padding: 8px 12px;
  background: var(--text-primary);
  color: #fff;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  transition: opacity 0.15s ease;
}
.add-btn:active {
  opacity: 0.8;
}
.group {
  margin-top: 20px;
}
.tabs {
  display: flex;
  gap: 4px;
  margin-top: 16px;
  padding: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-light);
  border-radius: 10px;
}
.tab-btn {
  flex: 1;
  padding: 8px 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.tab-btn.active {
  background: var(--bg-container);
  color: var(--text-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}
.group h3 {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 8px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.node-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.node-card:hover {
  border-color: var(--text-primary);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
}
.node-icon {
  font-size: 24px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-container);
  border-radius: 8px;
}
.grow {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.grow strong {
  font-size: 14px;
  color: var(--text-primary);
}
.edit-hint {
  font-size: 14px;
  color: var(--text-secondary);
  opacity: 0.5;
}
.node-card:hover .edit-hint {
  opacity: 1;
}
.empty {
  padding: 20px;
  text-align: center;
  background: var(--bg-surface);
  border: 1px dashed var(--border-light);
  border-radius: 12px;
}
</style>
