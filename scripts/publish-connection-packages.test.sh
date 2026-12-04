#!/usr/bin/env bash
set -euo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
cat >"$tmp/bin/npm" <<'FAKE_NPM'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >>"$FAKE_LOG"
case "$1" in
  ci) [[ "${FAKE_FAIL_CI:-}" != 1 ]] ;;
  run) [[ "${FAKE_FAIL_BUILD:-}" != 1 ]] ;;
  pack)
    package_name=''
    destination=''
    while (($#)); do
      case "$1" in
        --workspace) package_name="$2"; shift 2 ;;
        --pack-destination) destination="$2"; shift 2 ;;
        *) shift ;;
      esac
    done
    short="${package_name##*-}"
    filename="${package_name##*/}-0.1.0.tgz"
    touch "$destination/$filename"
    printf '[{"filename":"%s","version":"0.1.0","integrity":"local-digest"}]\n' "$filename"
    ;;
  config) printf 'https://registry.npmjs.org/\n' ;;
  view)
    case "${FAKE_REGISTRY_MODE:-missing}" in
      missing) printf 'npm error code E404\n' >&2; exit 1 ;;
      same) printf '"local-digest"\n' ;;
      conflict) printf '"different-digest"\n' ;;
      unexpected) printf 'npm error code E401\n' >&2; exit 1 ;;
    esac
    ;;
  publish)
    if [[ "${FAKE_FAIL_PUBLISH:-}" == "${2##*/}" ]]; then exit 1; fi
    ;;
  *) exit 90 ;;
esac
FAKE_NPM
chmod +x "$tmp/bin/npm"

run_script() {
  local log="$1"; shift
  : >"$log"
  PATH="$tmp/bin:$PATH" FAKE_LOG="$log" "$@"
}
assert_before() {
  local log="$1" first="$2" second="$3"
  local first_line second_line
  first_line="$(grep -nF "$first" "$log" | head -1 | cut -d: -f1)"
  second_line="$(grep -nF "$second" "$log" | head -1 | cut -d: -f1)"
  [[ -n "$first_line" && -n "$second_line" && "$first_line" -lt "$second_line" ]]
}

dry_log="$tmp/dry.log"
run_script "$dry_log" "$repo_root/scripts/publish-connection-packages.sh" --dry-run >/dev/null
assert_before "$dry_log" 'ci' 'run build'
assert_before "$dry_log" 'run build' 'pack --json'
! grep -Eq '(^| )view |(^| )publish ' "$dry_log"
[[ "$(grep -c 'pack --json' "$dry_log")" -eq 5 ]]

publish_log="$tmp/publish.log"
run_script "$publish_log" env FAKE_REGISTRY_MODE=missing "$repo_root/scripts/publish-connection-packages.sh" >/dev/null
assert_before "$publish_log" 'pack --json' 'view @ezenki/deploy-commander-postgres-connection-core@0.1.0'
assert_before "$publish_log" 'view @ezenki/deploy-commander-postgres-connection-angular@0.1.0' 'publish '
assert_before "$publish_log" 'deploy-commander-postgres-connection-core-0.1.0.tgz' 'deploy-commander-postgres-connection-react-0.1.0.tgz'
[[ "$(grep -c '^publish ' "$publish_log")" -eq 5 ]]

same_log="$tmp/same.log"
run_script "$same_log" env FAKE_REGISTRY_MODE=same "$repo_root/scripts/publish-connection-packages.sh" >/dev/null
! grep -q '^publish ' "$same_log"

conflict_log="$tmp/conflict.log"
if run_script "$conflict_log" env FAKE_REGISTRY_MODE=conflict "$repo_root/scripts/publish-connection-packages.sh" >/dev/null 2>&1; then exit 1; fi
! grep -q '^publish ' "$conflict_log"

build_log="$tmp/build.log"
if run_script "$build_log" env FAKE_FAIL_BUILD=1 "$repo_root/scripts/publish-connection-packages.sh" >/dev/null 2>&1; then exit 1; fi
! grep -q '^publish ' "$build_log"

publish_fail_log="$tmp/publish-fail.log"
if run_script "$publish_fail_log" env FAKE_FAIL_PUBLISH='deploy-commander-postgres-connection-core-0.1.0.tgz' "$repo_root/scripts/publish-connection-packages.sh" >/dev/null 2>&1; then exit 1; fi
[[ "$(grep -c '^publish ' "$publish_fail_log")" -eq 1 ]]

registry_log="$tmp/registry.log"
if run_script "$registry_log" env FAKE_REGISTRY_MODE=unexpected "$repo_root/scripts/publish-connection-packages.sh" >/dev/null 2>&1; then exit 1; fi
! grep -q '^publish ' "$registry_log"

printf 'publish-connection-packages tests passed\n'
