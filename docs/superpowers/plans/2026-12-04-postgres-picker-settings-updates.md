# Preserve the PostgreSQL picker when request settings change

> **For agentic workers** — Use Superpowers executing-plans in Luna. Complete and verify each checkbox in order.

**Goal** — Keep the chosen PostgreSQL resource when a manager changes the connection request. Make the active flow visible in the standalone test manager.

**Architecture** — Separate picker identity from request settings in the shared core controller. React, Vue, Svelte, and Angular use the shared fix through their current props. The test manager explains the selected flow next to the block.

**Tech stack** — TypeScript, Manager SDK, React, Vue, Svelte, Angular, Vitest, npm.

**Existing requirements** — [React request flows](../specs/2026-12-04-postgres-connection-request-flows-design.md) and [connection settings](../specs/2026-12-02-postgres-sdk-connection-settings-design.md).

### Reproduction and constraints

With two available resources, choose the second. Set or edit a manager-supplied database. The shared controller currently constructs a new picker because its identity key includes settings. The SDK then defaults to the first resource. A local reproduction against the installed core and SDK confirmed the reset on both switching and editing.

- Keep all public props, endpoints, and PostgreSQL action metadata compatible. Keep the block prompt React only. Preserve pinned discovery, authorized connection checks, the old reply guard, and removal behavior.
- Keep the standalone manager outside `packages`, preserve its `file:` dependencies and the existing uncommitted lockfile edit, and verify locally without publishing or deploying.

### Task 1 — Keep picker identity stable across request changes

**Files** — `packages/connection-core/src/index.ts`, `packages/connection-core/src/controller.test.ts`, and the component tests in `packages/connection-{react,vue,svelte,angular}/src`.

- [x] Add a core regression with `pg-1` and `pg-2`. Pick `pg-2`, add fixed settings, change database and username, then remove settings. Check the picker continues to show `pg-2` throughout. Create with updated settings and then with settings removed, using cancelled approvals to capture exact fixed and bare actions for `pg-2`.
- [x] Update the stale settings regression to let the old child return a valid authorized `{ connection }`. Change settings while it waits. Check the new settings keep the picker selected and the old child cannot update selected IDs or replace the displayed rows. Cover cancellation, a request settings edit while resource discovery awaits, and replacement by a different wire or pin.
- [x] Run the focused core controller tests and observe the current reset before changing implementation.
- [x] Make `createPostgresConnectionBlockController` replace the SDK picker on wire or pin changes. Store the newest configured settings separately. Resolve and snapshot per-call values ahead of configured values when `create()` starts, including labels. Preserve blank database validation and cancellation handling through the existing request builder. Track changes to the effective configured settings and treat a superseded child success or error as cancellation before it reaches the active SDK picker. Keep the pending guard until the original child settles. Keep direct calls to `createPostgresConnectionActions` compatible.
- [x] Exercise an input update through each adapter with the second resource selected. Use `request` in React and `settings` in Vue, Svelte, and Angular. Assert the selected resource survives and the subsequent create sends the latest settings for `pg-2`. Keep the existing cancellation, pinning, and stale reply checks.
- [x] Run `npm run build --prefix packages` and `npm test --prefix packages`. Commit the shared fix and regressions after the suites pass.

### Task 2 — Show the active flow in the test manager

**Files** — `postgres-connection-test-manager/src/App.tsx` and `postgres-connection-test-manager/src/App.test.tsx`.

- [x] In a single mounted demo session with two resources, select `pg-2` and switch through all three modes. Assert the explanation follows the selection. Assert that the block prompt appears on Create only in prompt mode, the manager form supplies the fixed request, and owner mode sends only the bare action with `pg-2`. Include clearing and refilling the manager's database input and confirm a blank value issues no request and retains `pg-2` after it is refilled. Run the focused demo test to confirm the missing explanation or reset before changing demo code.
- [x] Put a short explanation near the block explaining where the database and username will be entered for the selected mode. Keep the block mounted in a hidden wrapper while the demo's manager-supplied database is blank and retain the existing validation message. Pass a fixed request object even while the database is blank so core validation prevents a bare request. Keep the current selection display and controlled connection IDs.
- [x] Run `npm run build --prefix postgres-connection-test-manager` before the standalone tests so the consumer installs fresh local package copies. Run `npm test --prefix postgres-connection-test-manager`, `npm run format:check --prefix packages`, `npm run format:check --prefix postgres-connection-test-manager`, and `git diff --check`. Compare the full changes against both tasks and commit. Report the worktree and merge status.
