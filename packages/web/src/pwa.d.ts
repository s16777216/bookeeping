/// <reference types="vite-plugin-pwa/client" />

/** 建置時間（ms），由 vite.config.ts 的 define 帶入 */
declare const __BUILD_TIME__: number;
/** HEAD 短 SHA，本機開發時是 dev */
declare const __GIT_SHA__: string;
