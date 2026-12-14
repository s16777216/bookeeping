import { computed, nextTick, onUnmounted, ref } from "vue";

const DURATION = 250;
/** 移動超過這個距離才判定是左右滑還是上下捲 */
const AXIS_SLOP = 10;
/** 放開時超過這個距離就換日 */
const COMMIT_DISTANCE = 50;
/** 快速輕掃（px/ms）即使距離較短也換日 */
const FLICK_VELOCITY = 0.5;
const FLICK_DISTANCE = 20;

/**
 * 跟手拖曳換日：內容跟著手指水平移動，放開後滑到前後一天或彈回。
 * 呼叫端在 isMoving 時把前後兩天渲染在目前畫面兩側。
 */
export function useDaySwipe(onShift: (days: number) => void) {
  const trackRef = ref<HTMLElement | null>(null);
  const offset = ref(0);
  const isDragging = ref(false);
  const isSettling = ref(false);
  const isMoving = computed(() => isDragging.value || isSettling.value);

  const trackStyle = computed(() =>
    isMoving.value
      ? {
          transform: `translateX(${offset.value}px)`,
          transition:
            isSettling.value && !prefersReducedMotion()
              ? `transform ${DURATION}ms ease-out`
              : "none",
          // 動畫中觸控落在外層容器：若落在即將移除的卡片上，後續事件會收不到
          pointerEvents: isSettling.value ? ("none" as const) : undefined,
        }
      : undefined,
  );

  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastTime = 0;
  let velocity = 0;
  let axis: "pending" | "x" | "none" = "none";
  let timer: number | undefined;
  let pendingShift = 0;

  function prefersReducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  /** 立刻結束進行中的滑動（連續操作時不漏掉任何一次換日） */
  function finish(): void {
    window.clearTimeout(timer);
    const days = pendingShift;
    pendingShift = 0;
    isDragging.value = false;
    isSettling.value = false;
    offset.value = 0;
    if (days) onShift(days);
  }

  /** 滑到定位：1 隔天、-1 前一天、0 彈回原位 */
  function settle(days: -1 | 0 | 1): void {
    const width = trackRef.value?.offsetWidth ?? 0;
    pendingShift = days;
    isSettling.value = true;
    isDragging.value = false;
    offset.value = -days * width;
    timer = window.setTimeout(finish, prefersReducedMotion() ? 0 : DURATION);
  }

  /** 箭頭按鈕用：跟滑動一樣的換日動畫 */
  async function slide(days: -1 | 1): Promise<void> {
    finish();
    isSettling.value = true;
    await nextTick();
    // 先讓前後兩天以原位排版完成，transition 才有起點
    void trackRef.value?.offsetWidth;
    settle(days);
  }

  function onTouchStart(e: TouchEvent): void {
    if (e.touches.length > 1) return;
    finish();
    const t = e.touches[0];
    startX = lastX = t.clientX;
    startY = t.clientY;
    lastTime = e.timeStamp;
    velocity = 0;
    axis = "pending";
  }

  function onTouchMove(e: TouchEvent): void {
    if (axis === "none") return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if (axis === "pending") {
      if (Math.abs(dx) < AXIS_SLOP && Math.abs(dy) < AXIS_SLOP) return;
      axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? "x" : "none";
      if (axis === "none") return;
      isDragging.value = true;
    }
    const elapsed = e.timeStamp - lastTime;
    if (elapsed > 0) velocity = (t.clientX - lastX) / elapsed;
    lastX = t.clientX;
    lastTime = e.timeStamp;
    offset.value = dx;
  }

  function onTouchEnd(e: TouchEvent): void {
    const wasHorizontal = axis === "x";
    axis = "none";
    if (!wasHorizontal) return;
    const dx = offset.value;
    // 手指停住一陣子才放開，不算輕掃
    const speed = e.timeStamp - lastTime > 100 ? 0 : velocity;
    const direction = Math.sign(dx);
    const flicked =
      Math.abs(dx) > FLICK_DISTANCE && speed * direction > FLICK_VELOCITY;
    const pulledBack = speed * direction < -FLICK_VELOCITY;
    const commit =
      flicked || (Math.abs(dx) > COMMIT_DISTANCE && !pulledBack);
    settle(commit ? (dx < 0 ? 1 : -1) : 0);
  }

  function onTouchCancel(): void {
    const wasHorizontal = axis === "x";
    axis = "none";
    if (wasHorizontal) settle(0);
  }

  onUnmounted(() => window.clearTimeout(timer));

  return {
    trackRef,
    trackStyle,
    isMoving,
    slide,
    finish,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
  };
}
