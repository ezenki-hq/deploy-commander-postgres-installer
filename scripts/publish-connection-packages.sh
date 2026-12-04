#!/usr/bin/env bash
set -euo pipefail

dry_run=false
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=true
elif [[ $# -gt 0 ]]; then
  printf 'Usage: %s [--dry-run]\n' "$0" >&2
  exit 2
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
workspace="$repo_root/packages"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

packages=(
  '@ezenki/deploy-commander-postgres-connection-core'
  '@ezenki/deploy-commander-postgres-connection-react'
  '@ezenki/deploy-commander-postgres-connection-vue'
  '@ezenki/deploy-commander-postgres-connection-svelte'
  '@ezenki/deploy-commander-postgres-connection-angular'
)
declare -A tarballs versions integrities publishable

cd "$workspace"
npm ci
npm run build --workspaces

for package_name in "${packages[@]}"; do
  printf 'Packing %s\n' "$package_name"
  pack_json="$(npm pack --json --pack-destination "$tmp_dir" --workspace "$package_name")"
  readarray -t pack_data < <(node -e 'const p=JSON.parse(require("node:fs").readFileSync(0,"utf8"))[0]; console.log(p.filename); console.log(p.version); console.log(p.integrity)' <<<"$pack_json")
  filename="${pack_data[0]:-}"
  version="${pack_data[1]:-}"
  integrity="${pack_data[2]:-}"
  if [[ -z "$filename" || -z "$version" || -z "$integrity" || ! -f "$tmp_dir/$filename" ]]; then
    printf 'npm pack returned incomplete artifact metadata for %s\n' "$package_name" >&2
    exit 1
  fi
  tarballs["$package_name"]="$tmp_dir/$filename"
  versions["$package_name"]="$version"
  integrities["$package_name"]="$integrity"
done

if [[ "$dry_run" == true ]]; then
  printf 'Dry run complete; packed artifacts:\n'
  for package_name in "${packages[@]}"; do printf '  %s %s %s\n' "$package_name" "${versions[$package_name]}" "${tarballs[$package_name]}"; done
  exit 0
fi

registry="$(npm config get registry)"
for package_name in "${packages[@]}"; do
  spec="${package_name}@${versions[$package_name]}"
  set +e
  view_result="$(npm view "$spec" dist.integrity --json --registry "$registry" 2>&1)"
  view_status=$?
  set -e
  if [[ $view_status -eq 0 ]]; then
    registry_integrity="$(printf '%s' "$view_result" | tr -d '"[:space:]')"
    if [[ -z "$registry_integrity" ]]; then
      printf 'Registry returned no integrity for %s\n' "$spec" >&2
      exit 1
    fi
    if [[ "$registry_integrity" != "${integrities[$package_name]}" ]]; then
      printf 'Version conflict for %s: registry integrity differs from the local artifact\n' "$spec" >&2
      exit 1
    fi
    publishable["$package_name"]=false
  elif printf '%s' "$view_result" | grep -Eqi 'E404|404 Not Found|No match found for version'; then
    publishable["$package_name"]=true
  else
    printf 'Registry lookup failed for %s: %s\n' "$spec" "$view_result" >&2
    exit 1
  fi
done

for package_name in "${packages[@]}"; do
  if [[ "${publishable[$package_name]}" == true ]]; then
    printf 'Publishing %s %s\n' "$package_name" "${versions[$package_name]}"
    npm publish "${tarballs[$package_name]}"
  else
    printf 'Already published with matching integrity: %s %s\n' "$package_name" "${versions[$package_name]}"
  fi
done
