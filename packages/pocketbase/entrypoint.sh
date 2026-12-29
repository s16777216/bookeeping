#!/bin/sh
set -eu

# 有提供帳密時建立／更新 superuser（管理後台不對外，僅供內網維運與日後 Hono 使用）
if [ -n "${PB_SUPERUSER_EMAIL:-}" ] && [ -n "${PB_SUPERUSER_PASSWORD:-}" ]; then
  pocketbase superuser upsert "${PB_SUPERUSER_EMAIL}" "${PB_SUPERUSER_PASSWORD}" --dir=/pb_data
fi

exec pocketbase serve --http=0.0.0.0:8090 --dir=/pb_data --hooksDir=/pb_hooks --migrationsDir=/pb_migrations
