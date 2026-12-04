#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

workspace="$tmp/workspace"
manager="$workspace/postgres-connection-test-manager"
mkdir -p "$workspace"
git -C "$repo_root" archive HEAD | tar -x -C "$workspace"

# Use the live build contract under test in the isolated source copy.
cp "$repo_root/postgres-connection-test-manager/package.json" "$manager/package.json"
cp "$repo_root/postgres-connection-test-manager/README.md" "$manager/README.md"

core_source="$workspace/packages/connection-core/src/index.ts"
react_source="$workspace/packages/connection-react/src/index.tsx"
cp "$core_source" "$tmp/current-core-index.ts"
cp "$react_source" "$tmp/current-react-index.tsx"
git -C "$repo_root" show '2fea2ee^:packages/connection-core/src/index.ts' > "$core_source"
git -C "$repo_root" show '2fea2ee^:packages/connection-react/src/index.tsx' > "$react_source"
npm ci --prefix "$workspace/packages" --no-audit --no-fund
npm run build --prefix "$workspace/packages/connection-core"
npm run build --prefix "$workspace/packages/connection-react"
npm ci --prefix "$manager" --no-audit --no-fund

installed_core="$manager/node_modules/@ezenki/deploy-commander-postgres-connection-core/dist/index.js"
if ! rg -q 'purpose.{0,10}createConnection' "$installed_core"; then
  echo 'The test fixture did not install the expected pre-2fea2ee stale core build.' >&2
  exit 1
fi
echo 'Seeded the standalone manager with the stale pre-2fea2ee core build.'

# Rebuild sibling packages from current source while leaving the consumer copy stale.
cp "$tmp/current-core-index.ts" "$core_source"
cp "$tmp/current-react-index.tsx" "$react_source"
npm run build --prefix "$workspace/packages/connection-core"
npm run build --prefix "$workspace/packages/connection-react"

# The normal build must refresh local file dependencies before bundling.
npm run build --prefix "$manager"
cmp "$workspace/packages/connection-core/dist/index.js" "$installed_core"
cmp "$workspace/packages/connection-react/dist/index.js" \
  "$manager/node_modules/@ezenki/deploy-commander-postgres-connection-react/dist/index.js"
npm test --prefix "$manager"

fake_bin="$tmp/fake-bin"
mkdir -p "$fake_bin"
cat > "$fake_bin/deploy-commander" <<'CLI'
#!/usr/bin/env bash
set -euo pipefail
test -s "$MANAGER_DIST/index.html"
cmp "$EXPECTED_CORE" "$INSTALLED_CORE"
cmp "$EXPECTED_REACT" "$INSTALLED_REACT"
printf '%s\n' "$*" >> "$FAKE_CLI_LOG"
CLI
chmod +x "$fake_bin/deploy-commander"
cat > "$tmp/fake-shell" <<'SHELL'
#!/usr/bin/env bash
set -euo pipefail
export PATH="$FAKE_BIN:$PATH"
exec /bin/bash "$@"
SHELL
chmod +x "$tmp/fake-shell"
export FAKE_BIN="$fake_bin"
export MANAGER_DIST="$manager/dist"
export EXPECTED_CORE="$workspace/packages/connection-core/dist/index.js"
export EXPECTED_REACT="$workspace/packages/connection-react/dist/index.js"
export INSTALLED_CORE="$installed_core"
export INSTALLED_REACT="$manager/node_modules/@ezenki/deploy-commander-postgres-connection-react/dist/index.js"
export FAKE_CLI_LOG="$tmp/deploy-commander.log"
export npm_config_script_shell="$tmp/fake-shell"

rm -rf "$manager/dist"
npm run publish:manager --prefix "$manager"
rm -rf "$manager/dist"
npm run deploy --prefix "$manager"
if [ "$(wc -l < "$FAKE_CLI_LOG")" -ne 2 ]; then
  echo 'Expected publish:manager and deploy to invoke Deploy Commander once each.' >&2
  exit 1
fi

npm pkg set 'scripts.build=exit 42' --prefix "$workspace/packages/connection-core"
if npm run publish:manager --prefix "$manager" > "$tmp/preparation-failure.log" 2>&1; then
  echo 'Publishing unexpectedly succeeded when local package preparation failed.' >&2
  exit 1
fi
if [ "$(wc -l < "$FAKE_CLI_LOG")" -ne 2 ]; then
  echo 'Deploy Commander ran after local package preparation failed.' >&2
  exit 1
fi

echo 'Standalone build, publish, deploy, and preparation-failure checks passed.'
