# Drop-in PostgreSQL connection block implementation plan

> Execute this plan in Luna with Superpowers executing-plans. Verify each checkbox before marking it complete.

**Goal** — Install the React block in a separate manager, provide its wire and settings, and use the already deployed PostgreSQL owner.

**Architecture** — The shared core resolves resources with the caller's authorized listing. The React consumer verifies the packaged result against the archived owner. The standalone app refreshes its local packages before every build or publish.

**Tech stack** — TypeScript, React, Vitest, Vite, npm workspaces, npm tarballs.

**Spec** — [Drop-in PostgreSQL connection block](../specs/2026-12-04-postgres-drop-in-connection-block-design.md).

## Global constraints

- Preserve the block's public props, the documented `create-connection` contract, and the explicit username opt-in. Compatibility baseline is `0787c5bbc2901c7ed56e907dff68e7248be3df90`.
- Keep the standalone consumer outside the workspace with its two `file:` dependencies and its existing Prettier config. Preserve the pre-existing uncommitted lockfile edit in the original checkout.
- Keep owner source, dependencies, deploy configuration, and live resources outside the implementation. Use local artifacts and a fake CLI for publish verification.

## Review focus

- The pin can be on a second page, absent, or ineligible. A consumer never reads private resource details or opens an unlisted owner.
- A restored connection can belong to another caller or differ from the current pin. It cannot become selected.
- A malformed empty page with remaining rows must fail promptly. A valid empty page at the end of the listing terminates normally.
- A workspace alias can hide packaging errors. Test the installed tarballs using the public package names from a clean consumer outside the workspace.
- A stale package copy or failed preparation must never reach the publish CLI. Test both cases through the standalone scripts.

## Task 1 — Use authorized resource discovery everywhere

**Files** — `packages/connection-core/src/index.ts`, `packages/connection-core/src/actions.test.ts`, `packages/connection-react/src/PostgresConnectionBlock.test.tsx`.

- [ ] Update the recording wire to reject and record every private `getResource` call. Test a valid pinned PostgreSQL row on page two and require the exact resource's manager and ID in the request. Cover absent pins and rows with the wrong type, wrong name, an external flag, or the current manager as owner. Each ineligible case must fail or produce no eligible resource before `startInterface`. Add a saved connection case with a matching caller and pin, and two rejection cases for a mismatched caller and a mismatched pin.
- [ ] Add a resource paging case where the server reports rows remaining but returns no items. Expect the existing malformed response error and assert the call finishes. Run the focused core tests and verify that the current pin attempts a private lookup.
- [ ] Reuse the paginated listing in `createPostgresConnectionActions(wire, options?)` for discovery, creation and saved ID validation. Use `getResources` filters and match the exact eligible ID locally. Stop when the requested ID is found or the listing ends. Preserve the existing unauthorized and unavailable error behavior, and reject a direct create request that differs from the configured pin. Keep the existing metadata mapping and fresh connection list verification.
- [ ] Update the React unit fixture to include an authorized listing for pinned use and refuse private reads. Run the core and React suites after rebuilding core. Confirm the generated and exact login request tests, cancellation, and stale child response checks pass. Commit the package changes.

## Task 2 — Prove the installed React package works with the old owner

**Files** — `scripts/test-packed-connection-packages.sh`, `packages/connection-react/src/connectionBlock.integration.test.tsx`.

- [ ] Parameterize the real-owner fixed database integration case for pinned and unpinned use. Assert one child request with exactly `{ action: 'create-connection', resource: 'pg-1', scope: 'database', operation: 'create', database: 'orders' }` sent to the owner. Confirm the enabled **Approve** button, generated login on the mocked runner, successful `{ connection }` close, and selection of the fresh caller-owned ID. The fixture must record and reject private resource lookups. Keep the exact username case against the current owner.
- [ ] Extend the existing packed consumer script's React fixture. Install core and React tarballs plus its SDK, React, Vite, and test dependencies into its own temporary npm project. Extract only `postgres-interface/` from the baseline commit into that fixture. Run `npm ci` there and reuse the two integration cases with the block imported from `@ezenki/deploy-commander-postgres-connection-react`. Keep the same relative layout for the owner TS imports and deduplicate React/React DOM in the fixture's Vitest config. Run only the fixed database baseline cases there. Preserve the existing other adapter compile checks.
- [ ] Build the packages, run `npm pack --pack-destination <temporary-artifacts-dir>` for the core and each adapter, and pass that directory to `bash scripts/test-packed-connection-packages.sh`. Confirm both React approval cases pass using the installed tarballs. Commit the fixture and integration tests.

## Task 3 — Refresh the standalone manager before building or publishing

**Files** — `postgres-connection-test-manager/package.json`, `postgres-connection-test-manager/README.md`, `scripts/test-postgres-connection-test-manager-build.sh` (new).

- [ ] Add a script test using a temporary copy of the workspace and manager. Seed the consumer with a previously built local package copy from before `2fea2ee`, and verify it contains the stale generated-login envelope before continuing. Run the consumer's normal `npm run build`. Compare the installed core and React entries to the just-built sibling package entries, then run the manager's existing tests to prove the default fixed database request. Use a fake `deploy-commander` on PATH to check `publish:manager` and `deploy` each run after a successful build. Trigger a package-preparation failure in the copy and assert publication is skipped.
- [ ] Add `prepare:local` in the standalone package to build core and React in `../packages` in that order, then run `npm ci` in the consumer. The workspace's dependencies can be bootstrapped once with `npm ci --prefix ../packages` from the consumer. Have `build` call `prepare:local` before `tsc --noEmit && vite build`. Have `publish:manager` build before invoking the CLI and keep `deploy` as its alias so a deploy builds once. Use the existing local dependency declaration and lockfile.
- [ ] Run the isolated script, the manager test, and its production build and Prettier check. Document the one-time bootstrap and the regular build and publish commands. Commit the build changes.

## Task 4 — Review the consumer docs and final diff

**Files** — `packages/connection-{core,react,vue,svelte,angular}/README.md`, `docs/integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md`, and this plan.

- [ ] Show the ordinary settings example with optional pinning and generated login. State that the documented action works with the existing owner. Identify explicit usernames as the feature requiring a compatible newer owner.
- [ ] Run workspace builds, tests, and Prettier checks after the final changes. Compare the final diff with the spec, check that `postgres-interface/` and the owner deployment config have no changes for this plan, and record the packed and stale-install results. Run `git diff --check`, commit the docs, and report the implementation commits. Report live verification separately if no live environment was used.
