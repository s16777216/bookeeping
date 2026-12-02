<script setup lang="ts">
import { computed, ref } from "vue";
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

const isToday = computed(() => isSameDay(selectedDate.value, today));

const executedEdges = computed(() =>
  props.edges.filter((edge) => edge.executed_at),
);

const dayEdges = computed(() =>
  executedEdges.value.filter((edge) => {
    const d = new Date(edge.executed_at as number);
    return isSameDay(d, selectedDate.value);
  }),
);

const visibleEdges = computed(() => dayEdges.value);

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

    <!-- 當天收據清單，左右滑可切天 -->
    <div
      class="feed-swipe-area"
      @touchstart="onTouchStart"
      @touchend="onTouchEnd"
    >
      <ReceiptFeed
        :edges="visibleEdges"
        :node-map="nodeMap"
        :tag-map="tagMap"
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
.feed-swipe-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  touch-action: pan-y;
}
</style>
