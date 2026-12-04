<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { FinanceNode, NodeOwner } from "@/types/finance";
import BaseSheet from "@/components/sheets/BaseSheet.vue";
import NodeIcon from "@/components/common/NodeIcon.vue";
import IconPickerSheet from "@/components/sheets/IconPickerSheet.vue";

const props = defineProps<{
  isOpen: boolean;
  node: FinanceNode | null;
  /** 新增模式時「我的帳戶」的預設狀態（未指定時不勾） */
  defaultOwner?: NodeOwner;
  onCreate: (payload: {
    name: string;
    owner: NodeOwner;
    icon?: string;
    color?: string;
  }) => Promise<FinanceNode | void>;
  onUpdate: (
    id: string,
    updates: Partial<Omit<FinanceNode, "id" | "updated_at">>,
  ) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const name = ref("");
const icon = ref("landmark");
const color = ref("#111827");
/** 是否為我的帳戶（勾選 = 我的帳戶，不勾 = 外部對象） */
const isMine = ref(false);
const isPickerOpen = ref(false);
const error = ref("");
const isSubmitting = ref(false);

const isCreateMode = computed(() => !props.node);
const sheetTitle = computed(() =>
  isCreateMode.value ? "新增節點" : "編輯節點",
);

function close() {
  emit("close");
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      if (props.node) {
        name.value = props.node.name;
        icon.value = props.node.icon || "landmark";
        color.value = props.node.color || "#111827";
        isMine.value = props.node.owner === "me";
      } else {
        name.value = "";
        icon.value = "landmark";
        color.value = "#111827";
        isMine.value = (props.defaultOwner ?? "external") === "me";
      }
      error.value = "";
      isPickerOpen.value = false;
      isSubmitting.value = false;
    }
  },
);

async function handleSubmit() {
  const trimmedName = name.value.trim();
  if (!trimmedName) {
    error.value = "名稱不可為空白";
    return;
  }

  isSubmitting.value = true;
  error.value = "";

  try {
    if (isCreateMode.value) {
      await props.onCreate({
        name: trimmedName,
        owner: isMine.value ? "me" : "external",
        icon: icon.value,
        color: color.value,
      });
    } else if (props.node) {
      await props.onUpdate(props.node.id, {
        name: trimmedName,
        icon: icon.value,
        color: color.value,
        owner: isMine.value ? "me" : "external",
      });
    }
    close();
  } catch (err: any) {
    error.value = err?.message || (isCreateMode.value ? "新增失敗" : "更新失敗");
  } finally {
    isSubmitting.value = false;
  }
}

async function archive() {
  if (!props.node) return;
  if (confirm(`確定要刪除「${props.node.name}」嗎？`)) {
    try {
      await props.onArchive(props.node.id);
      close();
    } catch (err: any) {
      error.value = err?.message || "刪除失敗";
    }
  }
}
</script>

<template>
  <BaseSheet :is-open="isOpen" :title="sheetTitle" size="md" @close="close">
    <div class="node-form">
      <p v-if="error" class="error-msg">{{ error }}</p>

      <div class="field-group">
        <label>節點圖示與名稱</label>
        <div class="name-icon-row">
          <button
            type="button"
            class="icon-avatar-trigger"
            title="點擊更換圖示與代表色"
            @click="isPickerOpen = true"
          >
            <NodeIcon :name="icon" :color="color" :size="22" />
          </button>
          <input
            v-model="name"
            class="name-input"
            placeholder="例如：台新銀行、全聯、薪資"
            maxlength="30"
            autofocus
            @keyup.enter="handleSubmit"
          />
        </div>
      </div>

      <div class="field-group">
        <label class="checkbox-row">
          <input v-model="isMine" type="checkbox" />
          我的帳戶
        </label>
        <small class="hint">不勾選代表外部對象（商店、客戶），不計入我的總資產</small>
      </div>
    </div>

    <template #footer>
      <div v-if="isCreateMode" class="form-actions">
        <button
          class="btn primary block-btn"
          :disabled="isSubmitting"
          @click="handleSubmit"
        >
          {{ isSubmitting ? "建立中..." : "建立" }}
        </button>
      </div>
      <div v-else class="edit-actions">
        <button
          class="btn primary"
          :disabled="isSubmitting"
          @click="handleSubmit"
        >
          {{ isSubmitting ? "儲存中..." : "儲存" }}
        </button>
        <button class="btn danger-outline" @click="archive">刪除</button>
      </div>
    </template>

    <!-- 圖示挑選抽屜 -->
    <IconPickerSheet
      :is-open="isPickerOpen"
      :model-value="icon"
      :color="color"
      @update:model-value="icon = $event"
      @update:color="color = $event"
      @close="isPickerOpen = false"
    />
  </BaseSheet>
</template>

<style scoped>
.node-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.error-msg {
  color: #e53e3e;
  font-size: 12px;
  margin: 0;
  padding: 8px 12px;
  background: #fff5f5;
  border-radius: 8px;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-group label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary, #666);
}

.field-group input,
.field-group select {
  padding: 10px 12px;
  border: 1px solid var(--border-light, #ddd);
  border-radius: 10px;
  font-size: 14px;
  background: var(--bg-main, #fafafa);
  color: var(--text-primary, #111);
  outline: none;
}

.field-group label.checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary, #111);
  cursor: pointer;
}

.checkbox-row input[type="checkbox"] {
  width: 18px;
  height: 18px;
  padding: 0;
  accent-color: var(--text-primary, #111);
  cursor: pointer;
  flex-shrink: 0;
}

.field-group input:focus,
.field-group select:focus {
  border-color: var(--text-primary, #111);
}

.name-icon-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.name-icon-row .icon-avatar-trigger {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-surface-soft, #f8f9fa);
  border: 1px solid var(--border-light, #e9ecef);
  border-radius: 10px;
  color: var(--text-primary);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.name-icon-row .icon-avatar-trigger:hover {
  background-color: var(--border-light);
  transform: translateY(-1px);
}

.name-icon-row .icon-avatar-trigger:active {
  transform: scale(0.95);
}

.name-icon-row .name-input {
  flex: 1;
  height: 44px;
  box-sizing: border-box;
}

.hint {
  font-size: 11px;
  color: var(--text-secondary, #888);
}

.form-actions {
  display: flex;
  width: 100%;
}

.block-btn {
  width: 100%;
}

.edit-actions {
  display: flex;
  gap: 10px;
  width: 100%;
}

.btn {
  flex: 1;
  padding: 12px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: opacity 0.15s ease;
  text-align: center;
}

.btn:active {
  opacity: 0.8;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn.primary {
  background: var(--text-primary, #111);
  color: #fff;
}

.btn.danger-outline {
  background: transparent;
  color: #e53e3e;
  border: 1px solid #fed7d7;
}

.btn.danger-outline:hover {
  background: #fff5f5;
}
</style>
