import type { Directive } from "vue";
import { hapticTrigger } from "ios-haptics";

/**
 * `v-haptic`：讓元素在 iOS Safari 被點擊時觸發系統輕觸回饋。
 * 原理是在元素上蓋一層透明 <label> 轉發點擊給隱藏的 switch（iOS 17.4+），
 * 只有真正的使用者點擊才有效，程式觸發的點擊不會震。
 * 非 iOS 平台為無動作；Android 由 lib/haptic.ts 的 navigator.vibrate 處理。
 */
export const vHaptic: Directive<HTMLElement> = {
  mounted(el) {
    hapticTrigger(el);
  },
};
