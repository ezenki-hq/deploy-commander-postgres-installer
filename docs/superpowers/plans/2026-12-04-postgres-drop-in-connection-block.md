# Drop-in PostgreSQL connection block implementation plan

> Execute this plan in Luna with Superpowers executing-plans. Verify each checkbox before marking it complete.

**Goal** — Install the React block in a separate manager, provide its wire and settings, and use the already deployed PostgreSQL owner.

**Architecture** — The owner accepts optional `username` on its existing create action and returns the existing connection result. Once verified, the block switches its exact-username requests to that same action and uses the caller's authorized resource listing. The packaged React consumer checks both owner versions, and the standalone app refreshes its local packages before building or publishing.

**Tech stack** — TypeScript, React, Vitest, Vite, npm workspaces, npm tarballs.

**Spec** — [Drop-in PostgreSQL connection block](../specs/2026-12-04-postgres-drop-in-connection-block-design.md).

## Global constraints

- Verify and commit the owner before changing the block. Preserve the public block props and extend the documented `create-connection` action with only optional `username`. Compatibility baseline for requests without `username` is `0787c5bbc2901c7ed56e907dff68e7248be3df90`.
- Keep the standalone consumer outside the workspace with its two `file:` dependencies and its existing Prettier config. Preserve the pre-existing uncommitted lockfile edit in the original checkout.
- Keep the owner's deploy configuration, package dependencies, and live resources outside the change. Use local artifacts and a fake CLI for publish verification. Finish both phases before distributing the package. For exact usernames, deploy the corrected owner before enabling the setting.

## Review focus

- The corrected owner needs to accept the same create and cancellation flows with or without `username`. Cover invalid username/access combinations and verify requests without a username against the archived owner.
- The pin can be on a second page, absent, or ineligible. A consumer never reads private resource details or opens an unlisted owner.
- A restored connection can belong to another caller or differ from the current pin. It cannot become selected.
- A malformed empty page with remaining rows must fail promptly. A valid empty page at the end of the listing terminates normally.
- A workspace alias can hide packaging errors. Test the installed tarballs using the public package names from a clean consumer outside the workspace.
- A stale package copy or failed preparation must never reach the publish CLI. Test both cases through the standalone scripts.

## Task 1 — Correct and verify the owner

**Files** — `postgres-interface/src/domain/requests.ts`, `postgres-interface/src/domain/requests.test.ts`, `postgres-interface/src/app/App.tsx`, `postgres-interface/src/app/App.test.tsx`, `postgres-interface/README.md`, and the create section of `docs/integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md`.

- [x] Move request tests for exact usernames to `parseCreateRequest`. Assert `{ action: 'create-connection', resource: 'r1', scope: 'database', operation: 'create', database: 'orders', username: 'orders_app' }` produces `requestedUsername: 'orders_app'`. Keep exact no-username assertions for the existing cases. Add status `400` cases for blank, invalid, and protected usernames and for supplying a username without access, with full access, or with `operation: 'existing'`. Keep valid labels tests. Run the focused tests before changing the parser.
- [x] In `parseCreateRequest`, allow and validate `username` only on a database create request. Reuse the current username rules and `ParsedCreateRequest.requestedUsername` so the approval dialog and workflow receive the value from the existing action. Keep the existing SQL, collision checks, fingerprint matching, and runner plans. Remove the SDK envelope parser and its type alias.
- [x] Change the owner App exact-username test to use the existing action, click **Approve**, and assert the child returns `ok: true, result: { connection }`. Assert that rejecting an exact-username approval closes with `ok: false` and status `499`. Reject a payload containing only the retired `purpose` envelope. Preserve the existing create, link, unlink, and delete cases. Route creates in the App through `parseCreateRequest` alone and reuse the existing close behavior.
- [x] Run the owner parser, App, workflow, and plan tests, then the full owner test suite and build. Fix any failure before moving to Task 2. Document the optional field and the exact-username deployment prerequisite. Commit this owner change before touching the block. The prior block's exact-username integration case will still use its development envelope until Task 2. Do not distribute that intermediate pairing.

## Task 2 — Use the corrected action and authorized discovery in the block

**Files** — `packages/connection-core/src/index.ts`, `packages/connection-core/src/actions.test.ts`, React unit and integration tests, and the Vue, Svelte, and Angular block tests under `packages/`.

- [x] Update the recording wire to reject and record every private `getResource` call. Test a valid pinned PostgreSQL row on page two and require the exact resource's manager and ID in the request. Cover absent pins and rows with the wrong type, wrong name, an external flag, or the current manager as owner. Each ineligible case must fail or produce no eligible resource before `startInterface`. Add a saved connection case with a matching caller and pin, and two rejection cases for a mismatched caller and a mismatched pin.
- [x] Add a resource paging case where the server reports rows remaining but returns no items. Expect the existing malformed response error and assert the call finishes. Run the focused core tests and verify that the current pin attempts a private lookup.
- [x] Reuse the paginated listing in `createPostgresConnectionActions(wire, options?)` for discovery, creation and saved ID validation. Use `getResources` filters and match the exact eligible ID locally. Stop when the requested ID is found or the listing ends. Preserve the existing unauthorized and unavailable error behavior, and reject a direct create request that differs from the configured pin.
- [x] Change the core and React exact-username expectations to assert the same action as a generated fixed request with the top-level `username: 'orders_app'`. Update the React integration test to assert the owner close contains `{ connection }` and the runner gets the requested username. In `requestConnection`, remove the SDK branch and send optional `username` alongside `database`. Apply one response decoder and one cancellation rule. Keep the fresh connection list verification.
- [x] Update adapter unit fixtures to include an authorized listing for pinned use and refuse private reads. Update exact-username wire assertions in Vue, Svelte, and Angular to match the shared action. Keep their interfaces and styling as they are. Run the full workspace test suite after rebuilding core. Confirm the generated and exact login request tests, cancellation, and stale child response checks pass. Commit the package changes.

## Task 3 — Prove the installed React package works with the old owner

**Files** — `scripts/test-packed-connection-packages.sh`, `packages/connection-react/src/connectionBlock.integration.test.tsx`.

- [x] Parameterize the real-owner fixed database integration case for pinned and unpinned use. Assert one child request with exactly `{ action: 'create-connection', resource: 'pg-1', scope: 'database', operation: 'create', database: 'orders' }` sent to the owner. Confirm the enabled **Approve** button, generated login on the mocked runner, successful `{ connection }` close, and selection of the fresh caller-owned ID. The fixture must record and reject private resource lookups. Keep the exact username case against the current owner.
- [x] Extend the existing packed consumer script's React fixture. Install core and React tarballs plus its SDK, React, Vite, and test dependencies into its own temporary npm project. Extract only `postgres-interface/` from the baseline commit into that fixture. Run `npm ci` there and reuse the two generated-login integration cases with the block imported from `@ezenki/deploy-commander-postgres-connection-react`. Keep the same relative layout for the owner TS imports and deduplicate React/React DOM in the fixture's Vitest config. Run only the fixed database baseline cases there. Preserve the existing other adapter compile checks.
- [x] Build the packages, run `npm pack --pack-destination <temporary-artifacts-dir>` for the core and each adapter, and pass that directory to `bash scripts/test-packed-connection-packages.sh`. Confirm both React approval cases pass using the installed tarballs. Commit the fixture and integration tests.

## Task 4 — Refresh the standalone manager before building or publishing

**Files** — `postgres-connection-test-manager/package.json`, `postgres-connection-test-manager/README.md`, `scripts/test-postgres-connection-test-manager-build.sh` (new).

- [x] Add a script test using a temporary copy of the workspace and manager. Seed the consumer with a previously built local package copy from before `2fea2ee`, and verify it contains the stale generated-login envelope before continuing. Run the consumer's normal `npm run build`. Compare the installed core and React entries to the just-built sibling package entries, then run the manager's existing tests to prove the default fixed database request. Use a fake `deploy-commander` on PATH to check `publish:manager` and `deploy` each run after a successful build. Trigger a package-preparation failure in the copy and assert publication is skipped.
- [x] Add `prepare:local` in the standalone package to build core and React in `../packages` in that order, then run `npm ci` in the consumer. The workspace's dependencies can be bootstrapped once with `npm ci --prefix ../packages` from the consumer. Have `build` call `prepare:local` before `tsc --noEmit && vite build`. Have `publish:manager` build before invoking the CLI and keep `deploy` as its alias so a deploy builds once. Use the existing local dependency declaration and lockfile.
- [x] Run the isolated script, the manager test, and its production build and Prettier check. Document the one-time bootstrap and the regular build and publish commands. Commit the build changes.

## Task 5 — Review the consumer docs and final diff

**Files** — `packages/connection-{core,react,vue,svelte,angular}/README.md`, `docs/integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md`, and this plan.

- [x] Show the ordinary settings example with optional pinning and generated login. State that this works with the existing owner. Document optional `username` on the same action and its requirement for the corrected owner.
- [x] Run workspace builds, tests, and Prettier checks after the final changes. Compare the final diff with the spec, confirm the only `postgres-interface/` changes are the owner correction from Task 1, and record the packed and stale-install results. Run `git diff --check`, commit the docs, and report the implementation commits. Report live verification separately if no live environment was used.
