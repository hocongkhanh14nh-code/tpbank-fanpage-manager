#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
# A pinned prebuilt browser bundle; no install hooks or external runtime CDN.
npm pack --ignore-scripts --silent @supabase/supabase-js@2.120.0
tar -xzf supabase-supabase-js-2.120.0.tgz package/dist/umd/supabase.js
mkdir -p "$root/customer-service-v1/hub-assets"
cp package/dist/umd/supabase.js "$root/customer-service-v1/hub-assets/supabase-2.120.0.js"
test -s "$root/customer-service-v1/hub-assets/supabase-2.120.0.js"
