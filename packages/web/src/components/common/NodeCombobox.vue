<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Plus, Search } from "lucide-vue-next";
import type { FinanceNode } from "@/types/finance";
import BaseInput from "@/components/common/BaseInput.vue";
import NodeIcon from "@/components/common/NodeIcon.vue";

/**
 * 節點搜尋框（combobox）：打字篩選節點，找不到就直接新增。
 * 觸控裝置點第一下只展開清單（欄位不聚焦），再點一下才聚焦並叫出鍵盤。
 * 快速新增的節點歸屬由使用端決定（「從」是我的帳戶、「到」是外部對象），
 * 之後可在節點管理頁修改。
 */
const props = defineProps<{
  modelValue: string;
  nodes: FinanceNode[];
  /** 無障礙標籤：「從」或「到」 */
  label: string;
  /** 下拉對齊方向：右側欄位用 right，避免下拉超出畫面右緣 */
  align?: "left" | "right";
  onCreateNode: (name: string) => Promise<FinanceNode>;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", id: string): void;
}>();

const query = ref("");
const inputRef = ref<InstanceType<typeof BaseInput> | null>(null);
const rootRef = ref<HTMLElement | null>(null);
const open = ref(false);
const highlighted = ref(0);
const creating = ref(false);
const createError = ref("");
/** 是否已打字；未打字時欄位裡是已選節點名稱，不能拿來篩選 */
const typed = ref(false);
/** 最近一次按下的裝置類型；mousedown 沒有這個資訊，要靠前一個 pointerdown 記下 */
let lastPointerType = "mouse";

const selectedNode = computed(
  () => props.nodes.find((node) => node.id === props.modelValue) ?? null,
);

function syncQuery() {
  query.value = selectedNode.value?.name ?? "";
  typed.value = false;
}
watch(
  () => [props.modelValue, props.nodes],
  syncQuery,
  { immediate: true },
);

const trimmedQuery = computed(() => query.value.trim());
const filtered = computed(() => {
  const q = typed.value ? trimmedQuery.value.toLowerCase() : "";
  if (!q) return props.nodes;
  return props.nodes.filter((node) =>
    node.name.toLowerCase().includes(q),
  );
});
const hasExactMatch = computed(() =>
  props.nodes.some(
    (node) =>
      node.name.trim().toLowerCase() === trimmedQuery.value.toLowerCase(),
  ),
);
const showCreateRow = computed(
  () => trimmedQuery.value.length > 0 && !hasExactMatch.value,
);
/** 下拉列總數（節點列 + 新增列） */
const rowCount = computed(
  () => filtered.value.length + (showCreateRow.value ? 1 : 0),
);

function selectNode(node: FinanceNode) {
  emit("update:modelValue", node.id);
  query.value = node.name;
  typed.value = false;
  open.value = false;
  createError.value = "";
  dismissKeyboard();
}

/** 選好節點後收起螢幕鍵盤，下次點欄位又從只看清單開始 */
function dismissKeyboard() {
  inputRef.value?.blur();
}

function onPointerdown(event: PointerEvent) {
  lastPointerType = event.pointerType;
}

/**
 * 觸控裝置：清單還沒展開時，第一下只展開清單、不讓欄位聚焦（不會跳鍵盤）。
 * 清單已展開再點，走瀏覽器原本的聚焦流程，鍵盤才會在 iOS 上可靠地跳出來。
 * 滑鼠／實體鍵盤不受影響，點一下就聚焦。
 */
function onMousedown(event: MouseEvent) {
  if (lastPointerType === "mouse" || open.value) return;
  event.preventDefault();
  openList();
}

function openList() {
  open.value = true;
  // 停在目前選中的節點，直接按 Enter 不會換掉
  highlighted.value = Math.max(
    filtered.value.findIndex((node) => node.id === props.modelValue),
    0,
  );
}

/** 清單展開但欄位沒聚焦時不會有 blur，點到元件外面要自己收起來 */
function onDocumentPointerdown(event: PointerEvent) {
  if (!open.value) return;
  const root = rootRef.value;
  if (!root || root.contains(event.target as Node)) return;
  if (document.activeElement && root.contains(document.activeElement)) return;
  open.value = false;
  syncQuery();
}
onMounted(() => document.addEventListener("pointerdown", onDocumentPointerdown, true));
onBeforeUnmount(() => document.removeEventListener("pointerdown", onDocumentPointerdown, true));

async function createAndSelect() {
  const name = trimmedQuery.value;
  if (!name || creating.value) return;
  creating.value = true;
  createError.value = "";
  try {
    const node = await props.onCreateNode(name);
    emit("update:modelValue", node.id);
    query.value = node.name;
    typed.value = false;
    open.value = false;
    dismissKeyboard();
  } catch {
    createError.value = "新增失敗，請再試一次";
  } finally {
    creating.value = false;
  }
}

function onFocus() {
  openList();
  // 全選現有名稱，打字即取代（不會接到舊名字後面）
  inputRef.value?.select();
}

function onInput() {
  typed.value = true;
  open.value = true;
  highlighted.value = 0;
}

function onBlur() {
  // 用 mousedown.prevent 攔截選項點擊，所以走到這裡就是真的離開：
  // 關閉下拉、把未送出的輸入還原成已選節點名稱
  open.value = false;
  syncQuery();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    open.value = true;
    highlighted.value = Math.min(highlighted.value + 1, rowCount.value - 1);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    highlighted.value = Math.max(highlighted.value - 1, 0);
  } else if (event.key === "Enter") {
    event.preventDefault();
    if (!open.value) return;
    if (
      showCreateRow.value &&
      highlighted.value === filtered.value.length
    ) {
      void createAndSelect();
    } else if (filtered.value[highlighted.value]) {
      selectNode(filtered.value[highlighted.value]);
    }
  } else if (event.key === "Escape") {
    // 只關下拉，不要讓事件冒泡到 BaseSheet 把整個表單關掉
    event.stopPropagation();
    open.value = false;
    syncQuery();
  }
}
</script>

<template>
  <div ref="rootRef" class="node-combobox" :class="{ 'has-icon': selectedNode || typed }">
    <!-- 打字中改顯示搜尋圖示：此時欄位內容不是已選節點 -->
    <span v-if="selectedNode || typed" class="field-icon" aria-hidden="true">
      <Search v-if="typed" :size="16" />
      <NodeIcon v-else :name="selectedNode?.icon" :color="selectedNode?.color" :size="16" />
    </span>
    <BaseInput
      ref="inputRef"
      v-model="query"
      type="text"
      role="combobox"
      :aria-expanded="open"
      aria-autocomplete="list"
      :aria-label="label"
      :placeholder="label === '從' ? '從哪個帳戶' : '到哪個對象'"
      autocomplete="off"
      @pointerdown="onPointerdown"
      @mousedown="onMousedown"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown="onKeydown"
    />
    <div v-if="open" class="combo-list" :class="align ?? 'left'" role="listbox">
      <button
        v-for="(node, index) in filtered"
        :key="node.id"
        type="button"
        class="combo-option"
        :class="{ highlighted: highlighted === index }"
        role="option"
        :aria-selected="node.id === modelValue"
        @mousedown.prevent="selectNode(node)"
        @mouseenter="highlighted = index"
      >
        <NodeIcon :name="node.icon" :color="node.color" :size="16" />
        <span class="option-name">{{ node.name }}</span>
      </button>
      <button
        v-if="showCreateRow"
        type="button"
        class="combo-option create-row"
        :class="{ highlighted: highlighted === filtered.length }"
        role="option"
        :disabled="creating"
        @mousedown.prevent="createAndSelect"
        @mouseenter="highlighted = filtered.length"
      >
        <Plus :size="14" />
        {{ creating ? "新增中…" : `新增「${trimmedQuery}」` }}
      </button>
      <p v-if="filtered.length === 0 && !showCreateRow" class="combo-empty">
        沒有符合的節點
      </p>
      <p v-if="createError" class="combo-error">{{ createError }}</p>
    </div>
  </div>
</template>

<style scoped>
.node-combobox {
  position: relative;
  flex: 1;
  min-width: 0;
}

.node-combobox input {
  width: 100%;
  box-sizing: border-box;
  text-overflow: ellipsis;
}

.node-combobox.has-icon input {
  padding-left: 30px;
}

.field-icon {
  position: absolute;
  top: 50%;
  left: 9px;
  transform: translateY(-50%);
  display: flex;
  /* 點圖示等同點輸入框 */
  pointer-events: none;
  color: var(--text-secondary);
}

.option-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.combo-list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 50;
  width: max-content;
  min-width: 100%;
  max-width: min(300px, calc(100vw - 40px));
  max-height: 200px;
  overflow-y: auto;
  background: var(--bg-container);
  border: 1px solid var(--border-light);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  padding: 4px;
}

.combo-list.right {
  left: auto;
  right: 0;
}

.combo-option {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-primary);
  font-size: 14px;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.combo-option.highlighted {
  background: var(--bg-surface);
}

.create-row {
  color: var(--text-primary);
  font-weight: 600;
  border-top: 1px dashed var(--border-light);
  border-radius: 0 0 6px 6px;
}

.combo-empty,
.combo-error {
  padding: 9px 10px;
  font-size: 13px;
  color: var(--text-secondary);
}

.combo-error {
  color: var(--accent-expense);
}
</style>
