#!/usr/bin/env bash
set -euo pipefail

if [[ "${CODESPACES:-}" != true ]]; then
  exit 1
fi
umask 077
qa_work="/tmp/command-center-qa-${CODESPACE_NAME}"
mkdir -p "$qa_work"
exec > >(tee -a "$qa_work/startup.log") 2>&1
trap 'printf "QA startup failed at line %s\n" "$LINENO" >&2' ERR

# Public workspace contains only checked-in QA code. Runtime data stays in this Codespace.
if [[ ! -d pwa-exact/.git ]]; then
  git clone --quiet --no-tags --branch pwa-command-qa https://github.com/hocongkhanh14nh-code/tpbank-fanpage-manager.git pwa-exact
fi
git -C pwa-exact checkout --quiet --detach a6679d595f75ae93050c39694283c4a84d4ac44c
if [[ ! -x "$qa_work/node_modules/.bin/supabase" || ! -x "$qa_work/node_modules/.bin/deno" || ! -f "$qa_work/node_modules/postgres/src/index.js" ]]; then
  npm install --no-audit --no-fund --prefix "$qa_work" supabase@2.39.2 deno@2.5.6 postgres@3.4.7
fi
export PATH="$qa_work/node_modules/.bin:$PATH"
export QA_POSTGRES_MODULE="$qa_work/node_modules/postgres/src/index.js"
export QA_STACK="$(mktemp -d "$qa_work/stack.XXXXXXXX")"
if ! command -v psql >/dev/null; then
  sudo apt-get update && sudo apt-get install -y postgresql-client
fi
if curl --silent --fail --max-time 2 http://127.0.0.1:3210/build-info.json >/dev/null; then
  exit 0
fi
root="$PWD"
cd "$QA_STACK"
supabase init --yes > "$QA_STACK/supabase-init.log" 2>&1
# The dedicated QA Docker daemon can persist containers across Codespace stops.
project_id="command-center-device-qa"
sed -i "s/^project_id = .*/project_id = \"$project_id\"/" supabase/config.toml
grep -Fx "project_id = \"$project_id\"" supabase/config.toml >/dev/null
supabase stop --project-id "$project_id" --no-backup >> "$QA_STACK/supabase-init.log" 2>&1
# CLI stop can leave a partially created Auth container after an interrupted start.
# Match only Supabase container names for this dedicated, disposable project.
mapfile -t stale_qa_containers < <(docker ps -a --format '{{.Names}}' | awk -v suffix="_$project_id" '
  /^supabase_/ && substr($0, length($0) - length(suffix) + 1) == suffix')
if (( ${#stale_qa_containers[@]} > 0 )); then
  docker rm -f "${stale_qa_containers[@]}" >> "$QA_STACK/supabase-init.log" 2>&1
fi
if [[ "$CODESPACE_NAME" == legendary-space-robot-p76q44v656j62r95q ]]; then
  supabase stop --project-id stack.0b6bTZpa --no-backup >> "$QA_STACK/supabase-init.log" 2>&1
fi
docker network inspect command-center-qa >/dev/null 2>&1 || docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 command-center-qa >/dev/null
# Match the registry used by the passing GitHub Actions job.
export SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io
printf "Starting the isolated Supabase stack in %s.\n" "$QA_STACK"
timeout 360s supabase start --network-id command-center-qa -x studio,imgproxy,mailpit,realtime,edge-runtime,logflare,vector,supavisor > "$QA_STACK/supabase-start.log" 2>&1
cd "$root"
# Github Codespaces can terminate orphaned lifecycle children when the hook exits.
cleanup_qa() {
  (cd "$QA_STACK" && supabase stop --no-backup) >> "$QA_STACK/qa-runtime.log" 2>&1 || true
}
trap cleanup_qa EXIT
echo "Running isolated Auth and Edge checks in $QA_STACK."
timeout 35m node pwa-qa-backend/hosted-runner.mjs > "$QA_STACK/qa-runtime.log" 2>&1
