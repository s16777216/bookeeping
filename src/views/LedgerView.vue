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
import { useDaySwipe } from "@/composables/useDaySwipe";

const props = defineProps<{
  edges: FinanceEdge[];
  nodeMap: Map<string, FinanceNode>;
  tagMap: Map<string, FinanceTag>;
}>();

const emit = defineEmits<{
  (e: "openEntry", date?: Date): void;
  (e: "editEdge", edge: FinanceEdge): void;
}>();

const today = startOfDay(new Date());
const selectedDate = ref<Date>(today);
const isCalendarOpen = ref(false);

// 給 App 的底部「＋」讀取目前所選日期
defineExpose({ selectedDate });

const executedEdges = computed(() =>
  props.edges.filter((edge) => edge.executed_at),
);

function edgesOn(date: Date): FinanceEdge[] {
  return executedEdges.value.filter((edge) =>
    isSameDay(new Date(edge.executed_at as number), date),
  );
}

const transactionDays = computed(() => {
  const days = new Set<string>();
  for (const edge of executedEdges.value) {
    days.add(toDayKey(new Date(edge.executed_at as number)));
  }
  return days;
});

function shiftDay(n: number): void {
  selectedDate.value = startOfDay(addDays(selectedDate.value, n));
}

// 列表左右滑切換日期：左滑隔天、右滑前一天，內容跟著手指移動
const {
  trackRef,
  trackStyle,
  isMoving,
  slide,
  finish,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  onTouchCancel,
} = useDaySwipe(shiftDay);

/** 平常只有當天；滑動中加上左右兩側的前後一天 */
const panels = computed(() =>
  (isMoving.value ? [-1, 0, 1] : [0]).map((position) => {
    const date = addDays(selectedDate.value, position);
    return {
      key: toDayKey(date),
      position,
      date,
      edges: edgesOn(date),
    };
  }),
);

function goToday(): void {
  finish();
  selectedDate.value = today;
  isCalendarOpen.value = false;
}

function pickDate(date: Date): void {
  finish();
  selectedDate.value = startOfDay(date);
  isCalendarOpen.value = false;
}
</script>

<template>
  <div class="ledger-view animate-fade-in">
    <!-- 日期切換列：箭頭逐日切，點日期開月曆選日 -->
    <DateSwitcher
      :selected-date="selectedDate"
      @prev="slide(-1)"
      @next="slide(1)"
      @open-calendar="isCalendarOpen = true"
    />

    <!-- 當天收據清單，左右滑可切天 -->
    <div
      class="feed-swipe-area"
      @touchstart.passive="onTouchStart"
      @touchmove.passive="onTouchMove"
      @touchend="onTouchEnd"
      @touchcancel="onTouchCancel"
    >
      <div ref="trackRef" class="feed-track" :style="trackStyle">
        <div
          v-for="panel in panels"
          :key="panel.key"
          class="feed-panel"
          :class="{ prev: panel.position < 0, next: panel.position > 0 }"
          :inert="panel.position !== 0 || undefined"
        >
          <ReceiptFeed
            :edges="panel.edges"
            :node-map="nodeMap"
            :tag-map="tagMap"
            :on-select-edge="(edge) => emit('editEdge', edge)"
            :on-open-entry="() => emit('openEntry', panel.date)"
          />
        </div>
      </div>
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
  overflow-x: clip;
}
.feed-track {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.feed-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.feed-panel.prev,
.feed-panel.next {
  position: absolute;
  top: 0;
  width: 100%;
}
.feed-panel.prev {
  right: 100%;
}
.feed-panel.next {
  left: 100%;
}
</style>
