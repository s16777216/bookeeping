<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ChevronLeft, ChevronRight, X } from "lucide-vue-next";
import { isSameDay, startOfDay, toDayKey } from "@/utils/date";

const props = defineProps<{
  open: boolean;
  selectedDate: Date;
  transactionDays: Set<string>;
}>();

const emit = defineEmits<{
  (e: "select", date: Date): void;
  (e: "close"): void;
  (e: "today"): void;
}>();

const today = startOfDay(new Date());
const cursor = ref(new Date(props.selectedDate.getFullYear(), props.selectedDate.getMonth(), 1));

watch(
  () => props.open,
  (open) => {
    if (open) {
      cursor.value = new Date(props.selectedDate.getFullYear(), props.selectedDate.getMonth(), 1);
    }
  },
);

const monthLabel = computed(
  () => `${cursor.value.getFullYear()} 年 ${cursor.value.getMonth() + 1} 月`,
);

const weekdays = ["一", "二", "三", "四", "五", "六", "日"];

const cells = computed(() => {
  const first = new Date(cursor.value);
  // 週一起始：週日 (0) 排在最後
  const leadBlanks = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const list: { date: Date | null }[] = [];
  for (let i = 0; i < leadBlanks; i++) list.push({ date: null });
  for (let d = 1; d <= daysInMonth; d++) {
    list.push({ date: new Date(first.getFullYear(), first.getMonth(), d) });
  }
  return list;
});

function prevMonth(): void {
  cursor.value = new Date(cursor.value.getFullYear(), cursor.value.getMonth() - 1, 1);
}

function nextMonth(): void {
  cursor.value = new Date(cursor.value.getFullYear(), cursor.value.getMonth() + 1, 1);
}

function pick(date: Date): void {
  emit("select", startOfDay(date));
}

function goToday(): void {
  emit("today");
}
</script>

<template>
  <!-- 掛到 body：收據頁的淡入動畫留有 transform，會讓 fixed 遮罩只蓋住頁面區域 -->
  <Teleport to="body">
  <Transition name="cal">
    <div v-if="props.open" class="cal-overlay" @click.self="emit('close')">
      <div class="cal-sheet" role="dialog" aria-label="選擇日期">
        <div class="cal-header">
          <b>{{ monthLabel }}</b>
          <div class="cal-nav">
            <button aria-label="上個月" @click="prevMonth"><ChevronLeft :size="18" /></button>
            <button aria-label="下個月" @click="nextMonth">
              <ChevronRight :size="18" />
            </button>
            <button class="cal-close" aria-label="關閉" @click="emit('close')"><X :size="18" /></button>
          </div>
        </div>

        <div class="cal-grid cal-weekdays">
          <span v-for="w in weekdays" :key="w">{{ w }}</span>
        </div>
        <div class="cal-grid">
          <button
            v-for="(cell, i) in cells"
            :key="i"
            class="cal-day"
            :class="{
              'is-blank': !cell.date,
              'is-today': cell.date && isSameDay(cell.date, today),
              'is-selected': cell.date && isSameDay(cell.date, props.selectedDate),
              'has-txn': cell.date && props.transactionDays.has(toDayKey(cell.date)),
            }"
            :disabled="!cell.date"
            @click="cell.date && pick(cell.date)"
          >
            <span v-if="cell.date">{{ cell.date.getDate() }}</span>
            <i v-if="cell.date && props.transactionDays.has(toDayKey(cell.date))" class="dot" />
          </button>
        </div>

        <button class="cal-today" @click="goToday">↩ 回到今天</button>
        <p class="cal-legend"><i class="dot" /> = 有交易的日子</p>
      </div>
    </div>
  </Transition>
  </Teleport>
</template>

<style scoped>
.cal-overlay {
  position: fixed;
  inset: 0;
  background: var(--scrim);
  z-index: 800;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.cal-sheet {
  width: 100%;
  max-width: 480px;
  background: var(--bg-surface);
  border-radius: 16px 16px 0 0;
  padding: 16px 20px calc(20px + env(safe-area-inset-bottom, 0px));
}
/* 開關動畫：背景淡入淡出，月曆從底部滑入滑出（與 BaseSheet 一致） */
.cal-enter-active,
.cal-leave-active {
  transition: opacity 0.25s ease-out;
}
.cal-enter-active .cal-sheet,
.cal-leave-active .cal-sheet {
  transition: transform 0.25s ease-out;
}
.cal-enter-from,
.cal-leave-to {
  opacity: 0;
}
.cal-enter-from .cal-sheet,
.cal-leave-to .cal-sheet {
  transform: translateY(100%);
}
@media (prefers-reduced-motion: reduce) {
  .cal-enter-active,
  .cal-leave-active,
  .cal-enter-active .cal-sheet,
  .cal-leave-active .cal-sheet {
    transition: none;
  }
}
.cal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.cal-header b {
  font-size: 16px;
}
.cal-nav {
  display: flex;
  gap: 6px;
}
.cal-nav button,
.cal-close {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-surface);
  color: var(--text-primary);
  cursor: pointer;
}
.cal-nav button:disabled {
  opacity: 0.3;
  cursor: default;
}
.cal-close {
  background: var(--text-primary);
  color: var(--text-on-accent);
}
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}
.cal-weekdays {
  margin-bottom: 6px;
}
.cal-weekdays span {
  text-align: center;
  font-size: 11px;
  color: var(--text-secondary);
}
.cal-day {
  position: relative;
  aspect-ratio: 1;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-surface);
  color: var(--text-primary);
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.cal-day.is-blank {
  visibility: hidden;
}
.cal-day.is-today {
  border-style: dashed;
}
.cal-day.is-selected {
  background: var(--text-primary);
  color: var(--text-on-accent);
  font-weight: 700;
}
.cal-day .dot {
  position: absolute;
  bottom: 5px;
  left: 50%;
  transform: translateX(-50%);
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-secondary);
}
.cal-day.is-selected .dot {
  background: var(--bg-surface);
}
.cal-today {
  width: 100%;
  margin-top: 14px;
  padding: 12px;
  border: 1px solid var(--border-light);
  border-radius: 999px;
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 14px;
  cursor: pointer;
}
.cal-legend {
  margin: 10px 0 0;
  font-size: 11px;
  color: var(--text-secondary);
  text-align: right;
}
.cal-legend .dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-secondary);
  margin-right: 2px;
}
</style>
