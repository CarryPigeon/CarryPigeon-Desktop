#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

FEATURES_DIR="src/features"
SEARCH_ROOTS=(
  "src/app"
  "src/features"
)
PUBLIC_ENTRY_CANDIDATES=(
  "api"
  "api-types"
  "routes"
  "styles"
  "components"
)

# 目录式公共入口：部分 feature（如 chat）把公共出口放在 `public/` 子目录而非 feature 根目录。
# 若不识别这类入口，这些 feature 的边界规则实际上从未被检查过（存在绕过）。
PUBLIC_DIR_CANDIDATE="public"

declare -a TARGET_FEATURES=()
declare -a FORBIDDEN_REPORTS=()

for feature_dir in "$FEATURES_DIR"/*; do
  [[ -d "$feature_dir" ]] || continue
  feature_name="$(basename "$feature_dir")"
  declare -a public_entries=()

  for candidate in "${PUBLIC_ENTRY_CANDIDATES[@]}"; do
    if [[ -f "$feature_dir/$candidate.ts" ]]; then
      public_entries+=("$candidate")
    fi
  done

  # 目录式公共入口：`public/` 目录下的每个 .ts 都是该 feature 的合法跨 feature 入口。
  if [[ -d "$feature_dir/$PUBLIC_DIR_CANDIDATE" ]]; then
    while IFS= read -r entry_file; do
      public_entries+=("$PUBLIC_DIR_CANDIDATE/$(basename "$entry_file" .ts)")
    done < <(find "$feature_dir/$PUBLIC_DIR_CANDIDATE" -maxdepth 1 -type f -name "*.ts" | sort)
  fi

  if [[ "${#public_entries[@]}" -eq 0 ]]; then
    continue
  fi

  TARGET_FEATURES+=("$feature_name")

  import_pattern="(from|import)[[:space:]]+[\"']@/features/$feature_name/"
  matches="$(
    grep -RInE "$import_pattern" "${SEARCH_ROOTS[@]}" \
      | grep -v "^src/features/$feature_name/" \
      || true
  )"

  [[ -n "$matches" ]] || continue

  allowed_suffix_pattern="$(printf '%s|' "${public_entries[@]}")"
  allowed_suffix_pattern="${allowed_suffix_pattern%|}"
  forbidden="$(
    printf '%s\n' "$matches" \
      | grep -vE "@/features/$feature_name/($allowed_suffix_pattern)([\"']|$)" \
      || true
  )"

  if [[ -n "$forbidden" ]]; then
    FORBIDDEN_REPORTS+=("feature=$feature_name allowed={${public_entries[*]}}")
    FORBIDDEN_REPORTS+=("$forbidden")
  fi
done

if [[ "${#FORBIDDEN_REPORTS[@]}" -gt 0 ]]; then
  echo "[check-feature-boundaries] ❌ found forbidden cross-feature imports into feature internals:"
  printf '%s\n' "${FORBIDDEN_REPORTS[@]}"
  exit 1
fi

echo "[check-feature-boundaries] ✅ feature boundaries look good"
echo "[check-feature-boundaries] checked public entries for: ${TARGET_FEATURES[*]}"
