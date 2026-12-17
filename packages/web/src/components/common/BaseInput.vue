<script setup lang="ts">
import { ref } from "vue";

/**
 * 文字類輸入框（text / number / date）的共用外觀。
 * type、placeholder、事件監聽等屬性會直接落在原生 input 上。
 */
withDefaults(
  defineProps<{
    /** sm：標籤列這類緊湊位置 */
    size?: "md" | "sm";
    /** ghost：聚焦才顯框（清單列內）；bare：永遠無框（外層容器已有框） */
    variant?: "outlined" | "ghost" | "bare";
  }>(),
  { size: "md", variant: "outlined" },
);

const model = defineModel<string | number>();
const inputRef = ref<HTMLInputElement | null>(null);

defineExpose({
  focus: () => inputRef.value?.focus(),
  select: () => inputRef.value?.select(),
  blur: () => inputRef.value?.blur(),
});
</script>

<template>
  <input
    ref="inputRef"
    v-model="model"
    class="base-input"
    :class="[size, variant]"
  />
</template>

<style scoped>
.base-input {
  box-sizing: border-box;
  padding: 9px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-container);
  color: var(--text-primary);
  font-size: 14px;
  outline: none;
}
.base-input:focus {
  border-color: var(--text-primary);
}
.base-input.sm {
  padding: 4px 8px;
  font-size: 12px;
}
.base-input.ghost {
  padding: 5px 8px;
  font-size: 13px;
  border-color: transparent;
  background: transparent;
}
.base-input.ghost:focus {
  border-color: var(--border-light);
  background: var(--bg-container);
}
.base-input.bare {
  padding: 2px 0;
  font-size: 12px;
  border: none;
  background: transparent;
}
</style>
