<script setup lang="ts">
import { useAuth } from "@/composables/useAuth";

defineEmits<{ (e: "skip"): void }>();

const { googleAvailable, busy, error, loginWithGoogle } = useAuth();
</script>

<template>
  <main class="welcome">
    <div class="welcome-hero">
      <img src="/icon.png" alt="" class="welcome-logo" />
      <h1>Bookeeping</h1>
    </div>

    <div class="welcome-actions">
      <button
        class="btn primary"
        type="button"
        :disabled="busy || googleAvailable !== true"
        @click="loginWithGoogle"
      >
        {{ busy ? "登入中…" : "使用 Google 登入" }}
      </button>
      <p v-if="error" class="welcome-error" role="alert">{{ error }}</p>
      <p v-else-if="googleAvailable !== true" class="welcome-note">目前無法登入</p>

      <button class="skip" type="button" @click="$emit('skip')">先不登入，直接使用</button>
    </div>
  </main>
</template>

<style scoped>
.welcome {
  position: fixed;
  inset: 0;
  /* 要蓋過底部導覽（500） */
  z-index: 700;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: center;
  /* 與啟動畫面、更新中畫面同一個底色，開啟時看起來是接續的 */
  background: rgb(243, 240, 225);
  padding: calc(48px + env(safe-area-inset-top, 0px)) 28px
    calc(32px + env(safe-area-inset-bottom, 0px));
}

.welcome-hero {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
}

.welcome-logo {
  width: 140px;
  height: 140px;
  margin-bottom: 12px;
}

.welcome h1 {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--text-primary);
}

.welcome-actions {
  width: 100%;
  max-width: 340px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 12px;
  text-align: center;
}

.btn.primary {
  padding: 14px 16px;
  border: 1px solid var(--text-primary);
  border-radius: var(--radius-md);
  background: var(--text-primary);
  color: var(--bg-surface);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.btn.primary:active {
  transform: scale(0.98);
}

.btn.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.skip {
  padding: 12px;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.welcome-note {
  font-size: 12px;
  color: var(--text-secondary);
}

.welcome-error {
  font-size: 13px;
  color: var(--accent-expense);
}
</style>
