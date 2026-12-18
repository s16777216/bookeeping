<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useAuth } from "@/composables/useAuth";
import { useAppUpdate } from "@/composables/useAppUpdate";
import type { UpdateCheckResult } from "@/lib/updateCheck";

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
const { checkNow, applyUpdate } = useAppUpdate();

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

onMounted(() => {
  void loadServerVersion();
  // 啟動時離線或暫時失敗就重試一次
  if (googleAvailable.value !== true) void refreshAuthMethods();
});

const version = __GIT_SHA__;
const builtAt = new Date(__BUILD_TIME__).toLocaleString("zh-TW", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// 檢查更新
const checking = ref(false);
const updating = ref(false);
const checkResult = ref<UpdateCheckResult | null>(null);

const checkMessage = computed(() => {
  switch (checkResult.value) {
    case "available":
      return "有新版本可以更新";
    case "latest":
      return "已是最新版本";
    case "offline":
      return "目前離線，無法檢查";
    case "unsupported":
      return "這個環境不支援檢查更新";
    case "error":
      return "檢查失敗，請稍後再試";
    default:
      return "";
  }
});

async function check() {
  checking.value = true;
  checkResult.value = null;
  try {
    checkResult.value = await checkNow();
  } finally {
    checking.value = false;
  }
}

async function update() {
  updating.value = true;
  await applyUpdate();
}
</script>

<template>
  <div class="settings-view">
    <header class="settings-bar">
      <h1>設定</h1>
    </header>

    <div class="settings-body">
      <section class="settings-section">
        <h2>帳號</h2>
        <template v-if="isLoggedIn && user">
          <div class="account-name">{{ user.name || user.email }}</div>
          <div v-if="user.name" class="account-email font-mono">{{ user.email }}</div>
          <button class="btn danger-outline" type="button" @click="logout">登出</button>
        </template>

        <template v-else>
          <p class="note">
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
          <p v-if="googleAvailable !== true" class="note">目前無法登入</p>
          <p v-if="error" class="error">{{ error }}</p>
        </template>
      </section>

      <section class="settings-section">
        <h2>關於</h2>
        <div class="version font-mono">
          <p>版本 {{ version }} · {{ builtAt }}</p>
          <p v-if="serverVersion">後端 {{ serverVersion }}</p>
        </div>
        <button class="btn" type="button" :disabled="checking || updating" @click="check">
          {{ checking ? "檢查中…" : "檢查更新" }}
        </button>
        <p v-if="checkMessage" class="note" role="status">{{ checkMessage }}</p>
        <button
          v-if="checkResult === 'available'"
          class="btn primary"
          type="button"
          :disabled="updating"
          @click="update"
        >
          {{ updating ? "更新中…" : "立即更新" }}
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-view {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}

.settings-bar {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  padding: calc(14px + env(safe-area-inset-top, 0px)) 20px 12px;
  border-bottom: 1px solid var(--border-light);
}

.settings-bar h1 {
  font-size: 16px;
  font-weight: 700;
}

.settings-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* 底部導覽是 fixed，留白讓最後一項不被蓋住 */
  padding: 16px 20px calc(60px + max(16px, env(safe-area-inset-bottom, 16px)) + 16px);
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.settings-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
}

.settings-section h2 {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--text-secondary);
}

.account-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.account-email {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: -8px;
}

.note {
  font-size: 13px;
  color: var(--text-secondary);
}

.error {
  font-size: 13px;
  color: var(--accent-expense);
}

.version {
  font-size: 12px;
  color: var(--text-secondary);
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
