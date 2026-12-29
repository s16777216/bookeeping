/// <reference path="../pb_data/types.d.ts" />

// 同步用的三個 collection。所有 API rule 為 null（僅 Superuser），
// 瀏覽器不能直接讀寫，只能經過 Hono 的 /internal/sync/*（由它以 Superuser 身分存取）。
//
// 欄位與前端型別（packages/web/src/types/finance.ts）一一對應，另加：
// - user：資料擁有者
// - client_id：前端產生的 ULID（PocketBase 的 id 規則與 ULID 不相容，故另存）
// - created / updated：伺服器端 autodate，updated 作為增量下載的游標
//
// 注意：PocketBase 的 number 欄位沒有 null，空值會存成 0。
// 因此 edges.executed_at 以 0 代表「尚未執行」（由 Hono 對映為 null）。
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId("users");

    const common = () => [
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "client_id", type: "text", required: true },
      { name: "updated_at", type: "number" },
      { name: "is_deleted", type: "bool" },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];

    const make = (name, fields) =>
      new Collection({
        type: "base",
        name,
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [...common(), ...fields],
        indexes: [
          `CREATE UNIQUE INDEX idx_${name}_user_client_id ON ${name} (user, client_id)`,
          `CREATE INDEX idx_${name}_user_updated ON ${name} (user, updated)`,
        ],
      });

    app.save(
      make("nodes", [
        { name: "name", type: "text" },
        { name: "owner", type: "select", values: ["me", "external"], maxSelect: 1 },
        { name: "currency", type: "text" },
        { name: "icon", type: "text" },
        { name: "color", type: "text" },
      ]),
    );

    app.save(
      make("tags", [
        { name: "name", type: "text" },
        { name: "normalized_name", type: "text" },
      ]),
    );

    app.save(
      make("edges", [
        { name: "from_node_id", type: "text" },
        { name: "to_node_id", type: "text" },
        { name: "amount", type: "number" },
        { name: "created_at", type: "number" },
        { name: "executed_at", type: "number" },
        { name: "tag_ids", type: "json", maxSize: 1000000 },
        { name: "memo", type: "text", max: 2000 },
        { name: "receipt_no", type: "text" },
        { name: "items", type: "json", maxSize: 1000000 },
      ]),
    );
  },
  (app) => {
    for (const name of ["edges", "tags", "nodes"]) {
      app.delete(app.findCollectionByNameOrId(name));
    }
  },
);
