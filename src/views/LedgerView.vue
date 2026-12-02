<script setup lang="ts">
import { computed, ref } from "vue";
import { Search } from "lucide-vue-next";
import type {
  FinanceEdge,
  FinanceNode,
  FinanceTag,
} from "@/types/finance";
import DateSwitcher from "@/components/ledger/DateSwitcher.vue";
import CalendarPopup from "@/components/ledger/CalendarPopup.vue";
import ReceiptFeed from "@/components/ledger/ReceiptFeed.vue";
import { addDays, isSameDay, startOfDay, toDayKey } from "@/utils/date";

const props = defineProps<{
  edges: FinanceEdge[];
  nodeMap: Map<string, FinanceNode>;
  tagMap: Map<string, FinanceTag>;
}>();

const emit = defineEmits<{
  (e: "openEntry", node?: FinanceNode): void;
  (e: "editEdge", edge: FinanceEdge): void;
}>();

const today = startOfDay(new Date());
const selectedDate = ref<Date>(today);
const isCalendarOpen = ref(false);
const searchQuery = ref("");

const isToday = computed(() => isSameDay(selectedDate.value, today));
const searching = computed(() => searchQuery.value.trim().length > 0);

const executedEdges = computed(() =>
  props.edges.filter((edge) => edge.executed_at),
);

const dayEdges = computed(() =>
  executedEdges.value.filter((edge) => {
    const d = new Date(edge.executed_at as number);
    return isSameDay(d, selectedDate.value);
  }),
);

const searchEdges = computed(() => {
  const q = searchQuery.value.trim().toLocaleLowerCase();
  if (!q) return [];
  return executedEdges.value.filter((edge) => {
    const from = props.nodeMap.get(edge.from_node_id)?.name ?? "";
    const to = props.nodeMap.get(edge.to_node_id)?.name ?? "";
    const tags = (edge.tag_ids || [])
      .map((id) => props.tagMap.get(id)?.name ?? "")
      .join(" ");
    const haystack = `${edge.memo ?? ""} ${from} ${to} ${tags}`.toLocaleLowerCase();
    return haystack.includes(q);
  });
});

const visibleEdges = computed(() =>
  searching.value ? searchEdges.value : dayEdges.value,
);

const transactionDays = computed(() => {
  const days = new Set<string>();
  for (const edge of executedEdges.value) {
    days.add(toDayKey(new Date(edge.executed_at as number)));
  }
  return days;
});

function shiftDay(n: number): void {
  const next = addDays(selectedDate.value, n);
  if (startOfDay(next).getTime() > today.getTime()) return;
  selectedDate.value = startOfDay(next);
}

function goToday(): void {
  selectedDate.value = today;
  isCalendarOpen.value = false;
}

function pickDate(date: Date): void {
  selectedDate.value = startOfDay(date);
  isCalendarOpen.value = false;
}

// 列表左右滑切換日期：左滑隔天、右滑前一天，超過 50px 才算
let touchStartX: number | null = null;
let touchStartY: number | null = null;

function onTouchStart(e: TouchEvent): void {
  const t = e.touches[0];
  touchStartX = t.clientX;
  touchStartY = t.clientY;
}

function onTouchEnd(e: TouchEvent): void {
  if (touchStartX === null || touchStartY === null) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStartX;
  const dy = t.clientY - touchStartY;
  touchStartX = null;
  touchStartY = null;
  if (searching.value) return;
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  shiftDay(dx < 0 ? 1 : -1);
}
</script>

<template>
  <div class="ledger-view animate-fade-in">
    <!-- 日期切換列：箭頭逐日切，點日期開月曆選日 -->
    <DateSwitcher
      :selected-date="selectedDate"
      :is-today="isToday"
      @prev="shiftDay(-1)"
      @next="shiftDay(1)"
      @today="goToday"
      @open-calendar="isCalendarOpen = true"
    />

    <!-- 搜尋：有輸入時跳出當天限制，改搜全部日期 -->
    <div class="search-row">
      <Search :size="15" class="search-icon" />
      <input
        v-model="searchQuery"
        type="search"
        placeholder="搜尋備註、節點、標籤…"
        aria-label="搜尋收據"
      />
      <button v-if="searching" class="search-clear" @click="searchQuery = ''">✕</button>
    </div>

    <!-- 當天（或搜尋結果）收據清單，左右滑可切天 -->
    <div
      class="feed-swipe-area"
      @touchstart="onTouchStart"
      @touchend="onTouchEnd"
    >
      <ReceiptFeed
        :edges="visibleEdges"
        :node-map="nodeMap"
        :tag-map="tagMap"
        :searching="searching"
        :search-query="searchQuery.trim()"
        :on-select-edge="(edge) => emit('editEdge', edge)"
        :on-open-entry="() => emit('openEntry')"
      />
    </div>

    <CalendarPopup
      :open="isCalendarOpen"
      :selected-date="selectedDate"
      :transaction-days="transactionDays"
      @select="pickDate"
      @close="isCalendarOpen = false"
      @today="goToday"
    />
  </div>
</template>

<style scoped>
.ledger-view {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.search-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 16px 0;
  padding: 8px 12px;
  border: 1px solid var(--border-light);
  border-radius: 999px;
  background: var(--bg-surface);
}
.search-icon {
  color: var(--text-secondary);
  flex-shrink: 0;
}
.search-row input {
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  font-size: 13px;
  color: var(--text-primary);
  min-width: 0;
}
.search-clear {
  border: 0;
  background: none;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: 12px;
  padding: 2px 4px;
}
.feed-swipe-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  touch-action: pan-y;
}
</style>
