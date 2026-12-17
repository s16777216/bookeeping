import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { VitePWA } from "vite-plugin-pwa";
import { createAppleSplashScreens } from "@vite-pwa/assets-generator/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
    base: "/",
    define: {
      // 帳號面板顯示的版本，用建置時間就不需要部署環境額外傳參數
      __BUILD_TIME__: JSON.stringify(Date.now()),
      __GIT_SHA__: JSON.stringify(process.env.GIT_SHA || "dev"),
    },
    server: {
      // 開發時把後端 API 轉到本機 PocketBase（docker compose 或 pocketbase serve）
      proxy: {
        "/api": process.env.API_PROXY_TARGET ?? "http://localhost:8090",
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    plugins: [
      vue(),
      VitePWA({
        // prompt：新版不自動套用，由 UpdateBanner 讓使用者決定何時重新載入
        registerType: "prompt",
        includeAssets: [
          "favicon.ico",
          "icon.png",
          "apple-touch-icon.png",
          "pwa-192x192.png",
          "pwa-512x512.png",
        ],
        manifest: {
          name: "Bookeeping 收據記帳",
          short_name: "Bookeeping",
          description: "以圖論為核心的 Local-first 極簡收據風格記帳應用",
          theme_color: "#f2f0e0",
          background_color: "#f2f0e0",
          display: "standalone",
          orientation: "portrait",
          start_url: "/",
          scope: "/",
          id: "/",
          icons: [
            {
              src: "pwa-192x192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "icon.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable any",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,ico,png,svg}"],
          // OAuth redirect 與後端 API 不可被 SPA navigation fallback 攔截
          navigateFallbackDenylist: [/^\/api\//, /^\/_\//],
        },
        pwaAssets: {
          preset: {
            // 空陣列：不生成或覆蓋任何 App Icons，保留原始滿版高解析圖示
            transparent: { sizes: [] },
            maskable: { sizes: [] },
            apple: { sizes: [] },
            // 僅負責生成 Apple iOS 開屏畫面（Splash Screens）
            appleSplashScreens: createAppleSplashScreens(
              {
                padding: 0.3,
                resizeOptions: {
                  background: "#f2f0e0",
                  fit: "contain",
                },
                linkMediaOptions: {
                  basePath: "/",
                  xhtml: false,
                },
              },
              [
                "iPhone 13 mini",
                "iPhone 13",
                "iPhone 13 Pro Max",
                "iPhone 14 Pro",
                "iPhone 14 Pro Max",
                "iPhone 11",
                "iPhone 11 Pro Max",
                'iPhone SE 4.7"',
              ],
            ),
          },
          image: "public/icon.png",
        },
      }),
    ],
});
