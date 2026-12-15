/// <reference path="../pb_data/types.d.ts" />

// 統一轉接 /api/custom/* 到內網 Hono 的 /internal/*，日後在 Hono 新增路由不需修改此檔。
["GET", "POST", "PUT", "PATCH", "DELETE"].forEach((method) => {
  routerAdd(method, "/api/custom/{path...}", (e) => {
    return require(`${__hooks}/hono-proxy.js`).forward(e);
  });
});
