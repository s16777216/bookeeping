/// <reference path="../pb_data/types.d.ts" />

// 啟動時依環境變數同步 users collection 的 Google OAuth2 設定。
// 缺少 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 時關閉 OAuth2，前端會顯示「目前無法登入」。
onBootstrap((e) => {
  // 先完成 bootstrap（資料庫與內建 collection 就緒），再套用設定
  e.next();

  // 設定同步失敗只記錄，不可讓 PocketBase 啟動失敗而陷入重啟循環
  try {
    const clientId = $os.getenv("GOOGLE_CLIENT_ID");
    const clientSecret = $os.getenv("GOOGLE_CLIENT_SECRET");
    const enabled = !!clientId && !!clientSecret;

    const users = $app.findCollectionByNameOrId("users");
    users.passwordAuth.enabled = false;
    users.oauth2.enabled = enabled;
    users.oauth2.providers = enabled
      ? [{ name: "google", clientId: clientId, clientSecret: clientSecret }]
      : [];

    // 只允許透過 OAuth2 建立帳號，禁止匿名直接 POST /records 註冊；
    // 其餘規則僅限本人，不開放列舉他人。
    users.createRule = '@request.context = "oauth2"';
    users.listRule = "id = @request.auth.id";
    users.viewRule = "id = @request.auth.id";
    users.updateRule = "id = @request.auth.id";
    users.deleteRule = "id = @request.auth.id";

    $app.save(users);
  } catch (err) {
    console.log("[oauth.pb.js] 同步 users collection 設定失敗：" + err);
  }
});
