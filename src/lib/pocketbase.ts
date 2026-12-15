import PocketBase from "pocketbase";

/** 與前端同網域（Nginx 代理 /api），開發時由 Vite proxy 轉到 PocketBase */
export const pb = new PocketBase("/");
