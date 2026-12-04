# Standalone React PostgreSQL test manager

> Execute in Luna using `superpowers:executing-plans`. This plan supersedes the workspace layout and source aliases in `2026-12-04-react-postgres-connection-test-manager.md`.

The test manager simulates a separate consumer before the PostgreSQL packages are published. Keep its application behavior and Deploy Commander workflow. Give the consumer its own project configuration and load the block through its public export using a local file dependency.

## Move and isolate the project

- [x] Move `packages/postgres-connection-test-manager/` to the repository root as `postgres-connection-test-manager/`. Remove its entry and dependencies from the `packages` workspace manifest and lockfile. Keep the workspace Prettier scripts and package formatting.
- [x] Give the manager its own `package-lock.json`, `.prettierrc.json`, `.prettierignore`, and `.gitignore`. Set its formatting commands to use its local rules. Preserve the existing Prettier style. Remove the Svelte formatter from the React manager's dependencies. Ignore its own `node_modules`, `dist`, coverage, and credentials, with `.env.example` tracked.
- [x] Declare `@ezenki/deploy-commander-postgres-connection-react` as `file:../packages/connection-react` and `@ezenki/deploy-commander-postgres-connection-core` as `file:../packages/connection-core`. Use the manager's `.npmrc` to install local folders as regular dependencies with `install-links=true`. Preserve the existing package manifests and public exports. Import the React block by its package name in `src/App.tsx`. Remove the Vite and TypeScript source aliases and any unused dependencies they required.
- [x] Update the manager README with two stages. Build the React package and its core in `packages`, then run `npm ci`, `npm test`, `npm run build`, `npm run format:check`, and the existing publish or deploy command from the standalone manager directory. Explain how to refresh the installed local packages after rebuilding them. Retain the Deploy Commander credential template and smoke test instructions.

## Verify and commit

- [x] Install the standalone manager outside the repo with only the two built package folders at the expected relative paths. Verify both PostgreSQL packages resolve from that manager's own installation and its lockfile uses `file:` for both. Run the existing manager tests, build, Prettier check, and `npm run publish:manager -- --help` there. Verify generated assets use relative paths.
- [x] Run `npm ci` and the package format check from `packages`. Verify the manager is absent from the workspace and its lockfile. Run `git diff --check`, compare the result with this plan, and commit the completed move. Live publication remains with the user.
