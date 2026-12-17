<script setup lang="ts">
import { ref, watch } from "vue";
import { useAuth } from "@/composables/useAuth";
import BaseSheet from "@/components/sheets/BaseSheet.vue";

const props = defineProps<{ isOpen: boolean }>();
defineEmits<{ (e: "close"): void }>();

const {
  user,
  isLoggedIn,
  googleAvailable,
  busy,
  error,
  loginWithGoogle,
  logout,
  refreshAuthMethods,
} = useAuth();

/** 後端版本；離線或後端沒回應時為空字串，不顯示 */
const serverVersion = ref("");

async function loadServerVersion() {
  try {
    const res = await fetch("/api/custom/health", { signal: AbortSignal.timeout(5000) });
    const body: unknown = res.ok ? await res.json() : null;
    serverVersion.value = (body as { version?: string } | null)?.version ?? "";
  } catch {
    serverVersion.value = "";
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) void loadServerVersion();
  },
);

// 開啟時若尚未確認（啟動時離線或暫時失敗）就重試一次
watch(
  () => props.isOpen,
  (open) => {
    if (open && googleAvailable.value !== true) void refreshAuthMethods();
  },
);

const version = __GIT_SHA__;
const builtAt = new Date(__BUILD_TIME__).toLocaleString("zh-TW", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
</script>

<template>
  <BaseSheet :is-open="isOpen" title="帳號" size="auto" @close="$emit('close')">
    <div class="account-body">
      <template v-if="isLoggedIn && user">
        <div class="account-info">
          <div class="account-name">{{ user.name || user.email }}</div>
          <div v-if="user.name" class="account-email font-mono">{{ user.email }}</div>
        </div>
        <button class="btn danger-outline" type="button" @click="logout">登出</button>
      </template>

      <template v-else>
        <p class="account-hint">
          登入為選用功能，未登入時所有記帳功能照常使用，資料只儲存在這台裝置。
        </p>
        <button
          class="btn primary"
          type="button"
          :disabled="busy || googleAvailable !== true"
          @click="loginWithGoogle"
        >
          {{ busy ? "登入中…" : "使用 Google 登入" }}
        </button>
        <p v-if="googleAvailable !== true" class="account-note">目前無法登入</p>
        <p v-if="error" class="account-error">{{ error }}</p>
      </template>

      <div class="app-version font-mono">
        <p>版本 {{ version }} · {{ builtAt }}</p>
        <p v-if="serverVersion">後端 {{ serverVersion }}</p>
      </div>
    </div>
  </BaseSheet>
</template>

<style scoped>
.account-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 20px 24px;
}

.account-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.account-email {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 2px;
}

.account-hint,
.account-note {
  margin: 0;
  font-size: 13px;
  color: var(--text-secondary);
}

.app-version {
  margin: 0;
  text-align: center;
  font-size: 11px;
  color: var(--text-muted);
}

.account-error {
  margin: 0;
  font-size: 13px;
  color: var(--accent-expense);
}

.btn {
  padding: 12px 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-light);
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.btn:active {
  transform: scale(0.98);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--text-primary);
  border-color: var(--text-primary);
  color: var(--bg-surface);
}

.btn.danger-outline {
  background: transparent;
  border-color: var(--accent-expense);
  color: var(--accent-expense);
}
</style>
