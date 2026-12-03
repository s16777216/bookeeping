<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "lucide-vue-next";
import { formatDay } from "@/utils/date";

const props = defineProps<{
  selectedDate: Date;
}>();

const emit = defineEmits<{
  (e: "prev"): void;
  (e: "next"): void;
  (e: "openCalendar"): void;
}>();
</script>

<template>
  <div class="date-switcher">
    <button
      class="arrow-btn"
      aria-label="前一天"
      @click="emit('prev')"
    >
      <ChevronLeft :size="20" />
    </button>

    <button class="date-btn" @click="emit('openCalendar')">
      <span class="date-text">{{ formatDay(props.selectedDate) }}</span>
    </button>

    <button
      class="arrow-btn"
      aria-label="後一天"
      @click="emit('next')"
    >
      <ChevronRight :size="20" />
    </button>
  </div>
</template>

<style scoped>
.date-switcher {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px 4px;
}
.arrow-btn {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-surface);
  color: var(--text-primary);
  cursor: pointer;
}
.arrow-btn:disabled {
  opacity: 0.3;
  cursor: default;
}
.date-btn {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 4px;
  border: 1px dashed var(--border-dashed);
  border-radius: 10px;
  background: var(--bg-surface);
  color: var(--text-primary);
  cursor: pointer;
}
.date-text {
  font-size: 17px;
  font-weight: 700;
  font-family: "JetBrains Mono", monospace;
}
</style>
