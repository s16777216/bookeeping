<script setup lang="ts">
import { computed, ref, onMounted, watch } from "vue";
import { useGraphEngine } from "@/composables/useGraphEngine";
import { sortByRecentUse } from "@/lib/nodeOrder";
import type { FinanceEdge, FinanceNode, ReceiptItem } from "@/types/finance";

import HeaderBar from "@/components/common/HeaderBar.vue";
import UpdateBanner from "@/components/common/UpdateBanner.vue";
import LedgerView from "@/views/LedgerView.vue";
import GraphView from "@/views/GraphView.vue";
import NodesView from "@/views/NodesView.vue";
import PendingView from "@/views/PendingView.vue";
import ReceiptFormSheet from "@/components/sheets/ReceiptFormSheet.vue";
import SettingsView from "@/views/SettingsView.vue";
import { useAuth } from "@/composables/useAuth";
import WelcomeView from "@/views/WelcomeView.vue";
import { markWelcomeSeen, shouldShowWelcome } from "@/lib/welcome";
import BottomNavBar from "@/components/common/BottomNavBar.vue";

const {
  nodes,
  edges,
  nodeMap,
  tagMap,
  summaryMetrics,
  pendingReceivables,
  pendingPayables,
  tags,
  init,
  getNodeBalance,
  createNode,
  updateNode,
  archiveNode,
  createEdge,
  updateEdge,
  completeEdge,
  softDeleteEdge,
  createTag,
  renameTag,
  archiveTag,
} = useGraphEngine();

const { init: initAuth, redirectResult, isLoggedIn } = useAuth();

const showWelcome = ref(
  shouldShowWelcome(window.localStorage, {
    loggedIn: isLoggedIn.value,
    returnedFromLogin: redirectResult.value !== null,
  }),
);

function dismissWelcome() {
  markWelcomeSeen(window.localStorage);
  showWelcome.value = false;
}

// 在歡迎畫面登入成功（彈窗流程）後直接進入 app
watch(isLoggedIn, (loggedIn) => {
  if (loggedIn && showWelcome.value) dismissWelcome();
});

const currentTab = ref<"ledger" | "graph" | "nodes" | "pending" | "settings">("ledger");
const isReceiptFormOpen = ref<boolean>(false);
const initialFromNode = ref<FinanceNode | null>(null);
const selectedEdge = ref<FinanceEdge | null>(null);
/** 新增模式時表單執行日期的預設值（由收據頁所選那天帶入，未指定為今天） */
const entryDefaultDate = ref<Date | null>(null);

/** 記帳表單「從」「到」各自依最近使用排序 */
const fromNodes = computed(() => sortByRecentUse(nodes.value, edges.value, "from_node_id"));
const toNodes = computed(() => sortByRecentUse(nodes.value, edges.value, "to_node_id"));

const pendingCount = computed(() => edges.value.filter((e) => !e.executed_at).length);

async function handleCompleteEdge(edge: FinanceEdge) {
  await completeEdge(edge.id);
}

onMounted(async () => {
  // 從 Google 整頁跳轉回來：切到設定分頁顯示登入結果
  if (redirectResult.value) currentTab.value = "settings";
  await init();
  // 登入為選用功能：不等待、失敗也不影響記帳
  void initAuth();
});

function handleOpenEntry(node?: FinanceNode, date?: Date) {
  selectedEdge.value = null;
  initialFromNode.value = node || null;
  entryDefaultDate.value = date ?? null;
  isReceiptFormOpen.value = true;
}

const ledgerRef = ref<InstanceType<typeof LedgerView> | null>(null);

/** 底部「＋」：在收據頁帶入所選那天，其他分頁為今天 */
function handleNavOpenEntry() {
  handleOpenEntry(undefined, ledgerRef.value?.selectedDate);
}

function handleEditEdge(edge: FinanceEdge) {
  selectedEdge.value = edge;
  initialFromNode.value = null;
  isReceiptFormOpen.value = true;
}

async function handleReceiptSubmit(payload: {
  id?: string;
  from_node_id: string;
  to_node_id: string;
  amount: number;
  memo: string;
  executed_at: number | null;
  tag_ids: string[];
  items?: ReceiptItem[];
}) {
  if (payload.id) {
    await updateEdge(payload.id, {
      from_node_id: payload.from_node_id,
      to_node_id: payload.to_node_id,
      amount: payload.amount,
      memo: payload.memo,
      executed_at: payload.executed_at,
      tag_ids: payload.tag_ids,
      items: payload.items,
    });
  } else {
    await createEdge(payload);
  }
}

async function handleReceiptDelete(id: string) {
  await softDeleteEdge(id);
}
</script>

<template>
  <div class="app-container">
    <WelcomeView v-if="showWelcome" @skip="dismissWelcome" />
    <!-- 頂部狀態列 -->
    <!-- 設定頁有自己的頂欄，不顯示 header -->
    <HeaderBar v-if="currentTab !== 'settings'" />
    <UpdateBanner />

    <!-- 1. 收據帳本分頁 (Ledger Tab) -->
    <main v-if="currentTab === 'ledger'" class="tab-content">
      <LedgerView
        ref="ledgerRef"
        :edges="edges"
        :node-map="nodeMap"
        :tag-map="tagMap"
        @open-entry="(date) => handleOpenEntry(undefined, date)"
        @edit-edge="handleEditEdge"
      />
    </main>

    <!-- 1b. 待執行分頁 (Pending Tab) -->
    <main v-else-if="currentTab === 'pending'" class="tab-content">
      <PendingView
        :edges="edges"
        :node-map="nodeMap"
        :tag-map="tagMap"
        :on-select-edge="handleEditEdge"
        :on-complete-edge="handleCompleteEdge"
      />
    </main>

    <!-- 2. 圖論分析分頁 (Graph Tab) -->
    <main v-else-if="currentTab === 'graph'" class="tab-content">
      <GraphView
        :nodes="nodes"
        :metrics="summaryMetrics"
        :get-node-balance="getNodeBalance"
        :receivables="pendingReceivables"
        :payables="pendingPayables"
      />
    </main>

    <!-- 3. 帳戶與分類管理 (Nodes Tab) -->
    <main v-else-if="currentTab === 'nodes'" class="tab-content">
      <NodesView
        :nodes="nodes"
        :on-create-node="createNode"
        :on-update-node="updateNode"
        :on-archive-node="archiveNode"
      />
    </main>

    <!-- 4. 設定 (Settings Tab) -->
    <SettingsView v-else-if="currentTab === 'settings'" />

    <!-- 通用收據表單抽屜（支援建立與編輯） -->
    <ReceiptFormSheet
      :is-open="isReceiptFormOpen"
      :from-nodes="fromNodes"
      :to-nodes="toNodes"
      :tags="tags"
      :initial-from-node="initialFromNode"
      :initial-edge="selectedEdge"
      :default-date="entryDefaultDate"
      :on-create-node="(name, owner) => createNode({ name, owner })"
      :on-create-tag="createTag"
      :on-rename-tag="renameTag"
      :on-archive-tag="archiveTag"
      @close="isReceiptFormOpen = false"
      @submit="handleReceiptSubmit"
      @delete="handleReceiptDelete"
    />

    <!-- 底部導航與懸浮記帳按鈕 -->
    <BottomNavBar
      :current-tab="currentTab"
      :pending-count="pendingCount"
      @change-tab="(tab) => (currentTab = tab)"
      @open-entry="handleNavOpenEntry"
    />
  </div>
</template>

<style scoped>
.tab-content {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* 底部導覽是 fixed，留白讓最後一筆不被蓋住 */
  padding-bottom: calc(60px + max(16px, env(safe-area-inset-bottom, 16px)) + 16px);
  display: flex;
  flex-direction: column;
}
</style>
