// 由 proxy.pb.js 以 require 載入（檔名不是 *.pb.js，不會被當成 hook 自動執行）。
// PocketBase 的 handler 在獨立環境執行，無法存取外層變數，所以共用邏輯放在模組裡。
module.exports = {
  forward(e) {
    const method = e.request.method;
    const base = $os.getenv("HONO_URL") || "http://hono:3000";
    const subPath = e.request.pathValue("path");
    const query = e.request.url.rawQuery;

    const options = {
      url: base + "/internal/" + subPath + (query ? "?" + query : ""),
      method: method,
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": $os.getenv("INTERNAL_SECRET"),
        // 有登入即帶入 ID，未登入為空字串；是否需要登入由 Hono 依路由決定
        "X-User-Id": e.auth ? e.auth.id : "",
      },
      timeout: 15,
    };

    if (method !== "GET" && method !== "DELETE") {
      options.body = JSON.stringify(e.requestInfo().body);
    }

    let res;
    try {
      res = $http.send(options);
    } catch (err) {
      return e.json(502, { error: "Bad gateway" });
    }
    // Hono 的非 JSON 回應（例如未知路由的 404 文字）res.json 會是 null
    return e.json(res.statusCode, res.json === null ? { error: "Request failed" } : res.json);
  },
};
