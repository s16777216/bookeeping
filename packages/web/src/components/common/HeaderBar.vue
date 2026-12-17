<script setup lang="ts">
import { UserRound } from "lucide-vue-next";
import { useAuth } from "@/composables/useAuth";

defineEmits<{ (e: "open-account"): void }>();
const { isLoggedIn } = useAuth();
</script>

<template>
  <header class="header-bar">
    <div class="brand-row">
      <img src="/icon.png" alt="Bookeeping Logo" class="brand-logo" />
      <span class="logo-text">BOOKEEPING</span>
    </div>
    <div class="header-right">
      <button
        class="account-btn"
        :class="{ active: isLoggedIn }"
        type="button"
        aria-label="帳號"
        @click="$emit('open-account')"
      >
        <UserRound :size="18" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.header-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 20px 10px;
  flex-shrink: 0;
  background-color: var(--bg-color);
  border-bottom: 1px solid var(--border-light);
}

.brand-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-logo {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-sm, 6px);
  object-fit: cover;
}

.logo-text {
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--text-primary);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.account-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-light);
  background: var(--bg-container);
  color: var(--text-secondary);
  cursor: pointer;
}

.account-btn.active {
  color: var(--accent-income);
  border-color: var(--accent-income);
  background: var(--accent-income-bg);
}

.account-btn:active {
  transform: scale(0.94);
}

.sync-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-container);
  padding: 4px 10px;
  border-radius: var(--radius-full);
  font-size: 11px;
  font-weight: 500;
  color: var(--accent-income);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--accent-income);
  box-shadow: 0 0 6px rgba(45, 90, 39, 0.4);
}

.reset-btn {
  background: none;
  border: 1px solid var(--border-light);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-size: 11px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.2s ease;
}

.reset-btn:hover {
  background-color: var(--bg-surface);
  color: var(--text-primary);
}

.reset-btn:active {
  transform: scale(0.96);
}
</style>
