# React PostgreSQL connection test manager implementation plan

> **For agentic workers** — Use `superpowers:executing-plans` to implement this plan task by task in Luna. Check off each verified step.

**Goal** — Provide a publishable React test manager that exercises both request modes of the local PostgreSQL connection block.

**Architecture** — A private npm workspace starts a Deploy Commander wire for the embedded React app. The React Manager SDK renders the request settings, and the local block manages the connection picker. Vite bundles the shared connection core from local source before the Deploy Commander CLI publishes the resulting `dist` directory.

**Tech stack** — npm workspaces, React 19, TypeScript, Vite, Vitest, Deploy Commander installer interface `^0.8.1`, Manager SDK React `^1.0.0`, and Prettier 3 with the Svelte plugin.

**Spec** — `docs/superpowers/specs/2026-12-04-react-postgres-connection-test-manager-design.md`

## Global constraints

- One private app at `packages/postgres-connection-test-manager`. The manifest name is `postgres-connection-test-manager`, the kind is `pipeline`, and the build directory is `dist`.
- Resolve both PostgreSQL connection block packages from the checkout. Keep the published package dependency manifests, exports, and behavior intact except for formatting.
- Keep credentials and generated files out of formatting scope and published assets. Use the existing repository Prettier configuration. Leave publication on a real Deploy Commander instance to the user.

## Review focus

- Direct browser visits show instructions and create no wire. Embedded visits create one wire and dispose of it on unmount.
- Fixed database mode omits the username when blank and prevents requests when the database is blank.
- Cancelling owner approval preserves the selection. Approving a new connection surfaces its ID after the block verifies it. Removing it updates only the test manager's selection.
- A clean build succeeds without either local block's `dist` directory and uses relative URLs for entry assets.
- Formatting covers Svelte source and skips generated output, packed artifacts, and credentials.

## Task 1 — Build the React Manager SDK test interface

**Files** — Add `packages/postgres-connection-test-manager/{package.json,index.html,tsconfig.json,vite.config.ts,src/main.tsx,src/App.tsx,src/App.test.tsx}`. Update `packages/{package.json,package-lock.json}` for the private workspace.

**Interfaces** — `App({ embedded }: { embedded: boolean })` renders the fallback or the manager and owns its wire lifecycle. `PostgresConnectionBlock` receives `{ wire, settings, data, onDataChange }`. `data` holds `PostgresConnectionBlockData` initialized to `{ connectionIds: [] }`.

- [ ] **Set up the workspace and local resolution.** Add a private ESM workspace using React and React DOM `^19.0.0`, the installer interface and React SDK, TypeScript, Vite and its React plugin, plus the existing Vitest and Testing Library conventions. Add `dev`, `test`, `build` (`tsc --noEmit && vite build`), and `preview`. Import the React block in `src/App.tsx` from `../../connection-react/src/index`. Alias the exact core package name to `../connection-core/src/index.ts` in Vite and TypeScript, and dedupe React and React DOM. Use `base: './'` for published asset paths. Update and commit the npm lockfile with the workspace changes.
- [ ] **Write the recording-wire tests in `src/App.test.tsx`.** Mock `createWire` while leaving the SDK and PostgreSQL block real. Follow `packages/connection-react/src/PostgresConnectionBlock.test.tsx` for the resource and caller-scoped `getConnections` responses. Assert that a direct visit shows the Deploy Commander instruction and uses no wire. In an embedded visit, assert one wire, and one `end()` on unmount. Click Create in operator-configured mode and assert the exact child `manager`, `purpose: 'createConnection'`, `resourceId`, and `{ mode: 'operator-configured' }` settings. Make an authorized connection visible for a successful created response and assert its ID appears. Cancel a subsequent request and assert that ID stays visible, then remove it and assert the ID disappears and no delete RPC was sent. In fixed mode assert the initial request contains `{ mode: 'simple', database: 'connection_block_test' }`; edit the username and assert it is sent. Clear the database and assert Create is unavailable. Return the real wire envelope shapes used by the block tests.
- [ ] **Run the focused test before adding the app.** From `packages`, run `npm test --workspace postgres-connection-test-manager`. Confirm it fails because the manager is missing, then implement it.
- [ ] **Implement the app and entry point.** In `src/main.tsx`, import `@ezenki/deploy-commander-manager-sdk-react/styles.css`, mount the app, and set `embedded` from `window.parent !== window`. In `src/App.tsx`, create the wire within the embedded view's effect and call `wire.end()` on cleanup. Return an unsuccessful RPC response for unsupported incoming calls. Use the SDK installer layout classes and a `ConfigurationSection` with a request mode field and conditional database and username inputs. Start in operator-configured mode, keep the fixed database default `connection_block_test`, trim fixed fields, omit a blank username, and show a validation message in place of the picker while the database is blank. Keep selected IDs in parent state across modes. Render the active selected ID as text.
- [ ] **Verify the manager.** From `packages`, run `npm test --workspace postgres-connection-test-manager` and `npm run build --workspace postgres-connection-test-manager`. Verify the production build before building either local PostgreSQL package. Confirm it contains `dist/index.html` and uses relative asset URLs that resolve to files inside `dist`.
- [ ] **Commit the verified workspace and manager.** Suggested message `feat: add React PostgreSQL connection test manager`.

## Task 2 — Configure publication and document the live smoke test

**Files** — Add `packages/postgres-connection-test-manager/{deploy-commander.json,.env.example,README.md}`. Update `packages/{.gitignore,postgres-connection-test-manager/package.json}`.

**Interfaces** — `publish:manager` runs `deploy-commander publish`. `deploy` runs `npm run build && npm run publish:manager`. Credentials use `COMMANDER_URL`, `COMMANDER_USERNAME`, and `COMMANDER_PASSWORD` from the environment or adjacent `.env`.

- [ ] **Configure the manager manifest and scripts.** Set the manifest name, kind, and output directory from the global constraints. Set the description to `Exercises the PostgreSQL connection block in React`. Copy only the empty variable names from `postgres-interface/.env.example`. Ensure the workspace ignores `.env` and `.env.*` with an exception for `.env.example`.
- [ ] **Write the usage README.** Cover `npm ci` from `packages`, the workspace-qualified build, publish, and combined deploy commands, and how to supply credentials. State that the compatible PostgreSQL owner must already be deployed with an accessible `postgres` resource. Describe creating or cancelling an owner-configured request, submitting a fixed database with an optional login, and removing and reselecting the returned connection. Explain that the connection ID is held for the current page session and Remove clears selection.
- [ ] **Verify publishing prerequisites locally.** Use `npm run publish:manager --workspace postgres-connection-test-manager -- --help` from `packages` to confirm the CLI entry point without supplying a target. Use `git check-ignore` to verify `.env` is ignored and `.env.example` is eligible to commit. Compare the configured `dist` with the Vite output.
- [ ] **Commit the publishing setup.** Suggested message `chore: configure Deploy Commander test manager publication`.

## Task 3 — Format the package workspace and verify the full plan

**Files** — Update `packages/{package.json,package-lock.json,postgres-connection-test-manager/package.json,postgres-connection-test-manager/README.md}` and format files under `packages/` using the existing root `.prettierrc.json`. Add a workspace-local Prettier ignore file only if the existing ignore paths miss generated files.

- [ ] **Add Prettier and command entry points.** Install Prettier 3 and the Prettier plugin that supports Svelte 5 in the workspace root. Add `format` and `format:check` at the package root and in the manager workspace. Resolve the root Prettier config and use the repository and workspace ignore rules in both working directories. Enable the Svelte plugin for the workspace-wide commands. Document manager and workspace format commands.
- [ ] **Format the sources.** From `packages`, run `npm run format`. Inspect the changed file list for generated files, credential files, and unrelated changes. Confirm `connection-svelte/src/PostgresConnectionBlock.svelte` is checked by the plugin, and confirm ignored paths include `node_modules`, `dist`, `out-tsc`, coverage, packed artifacts, and `.env` files.
- [ ] **Verify end to end.** Install the existing `postgres-interface` dependencies for the published block's integration tests. From `packages`, run `npm ci`, `npm run format:check`, `npm run format:check --workspace postgres-connection-test-manager`, `npm run build`, and `npm test` in that order so the adapter suites can use the built package entry points. Run `bash scripts/publish-connection-packages.sh --dry-run` from the repository root to verify the release packaging. Recheck the resulting test manager `dist` and run `git diff --check`.
- [ ] **Compare all changes against the spec and this plan.** Record the command results and any live Deploy Commander verification that still depends on the user's instance. Commit the formatting changes and the design and plan documents on the implementation branch. Suggested messages `style: format PostgreSQL connection packages with Prettier` and `docs: record React PostgreSQL test manager implementation`.
