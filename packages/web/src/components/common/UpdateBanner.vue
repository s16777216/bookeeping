<script setup lang="ts">
import { RefreshCw, X } from "lucide-vue-next";
import { useAppUpdate } from "@/composables/useAppUpdate";

const { needRefresh, applyUpdate, dismiss } = useAppUpdate();
</script>

<template>
  <div v-if="needRefresh" class="update-banner" role="status">
    <RefreshCw :size="16" class="update-icon" />
    <span class="update-text">有新版本可用</span>
    <button class="update-action" type="button" @click="applyUpdate">立即更新</button>
    <button class="update-close" type="button" aria-label="稍後再說" @click="dismiss">
      <X :size="16" />
    </button>
  </div>
</template>

<style scoped>
.update-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 20px;
  background-color: var(--accent-income-bg);
  color: var(--accent-income);
  border-bottom: 1px solid var(--border-light);
  font-size: 13px;
}

.update-icon {
  flex-shrink: 0;
}

.update-text {
  flex: 1;
}

.update-action {
  padding: 4px 12px;
  border: 1px solid var(--accent-income);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--accent-income);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.update-close {
  display: flex;
  padding: 4px;
  border: none;
  background: transparent;
  color: var(--accent-income);
  cursor: pointer;
}
</style>
