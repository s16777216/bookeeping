import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 與 vite.config.ts 分開：測試設定不影響 dev server 與 production build
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // 以記憶體版 IndexedDB 取代瀏覽器環境，讓 Dexie 可在 Node 執行
    setupFiles: ["./src/test/setup.ts"],
  },
});
