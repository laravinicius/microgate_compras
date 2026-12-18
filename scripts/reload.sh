#!/usr/bin/env bash
set -euo pipefail

deploy_env="${1:-}"
case "$deploy_env" in
  hml|prd) ;;
  *) echo 'Uso: npm run reload:hml ou npm run reload:prd' >&2; exit 1 ;;
esac

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
npm --prefix "$project_dir/frontend" run build
pm2 startOrReload "$project_dir/backend/ecosystem.config.cjs" --only compras-backend --env "$deploy_env" --update-env
pm2 save
