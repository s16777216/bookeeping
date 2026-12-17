<template>
  <div class="updating-screen" role="status">
    <img src="/icon.png" alt="" class="updating-logo" />
    <span class="updating-spinner" aria-hidden="true"></span>
    <p>更新中…</p>
  </div>
</template>

<style scoped>
.updating-screen {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  /* 與啟動畫面同一個底色，看起來是接續的 */
  background: rgb(243, 240, 225);
  color: var(--text-secondary);
  font-size: 14px;
}

.updating-logo {
  width: 120px;
  height: 120px;
}

.updating-spinner {
  width: 22px;
  height: 22px;
  border: 2px solid var(--border-dashed);
  border-top-color: var(--text-primary);
  border-radius: 50%;
  animation: updating-spin 0.8s linear infinite;
}

@keyframes updating-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
