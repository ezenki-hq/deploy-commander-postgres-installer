# PostgreSQL connection owner compatibility implementation plan

> Use Superpowers executing-plans in Luna and track each checkbox through verification.

**Goal** — The standalone React manager opens a one-click fixed database approval against the already deployed PostgreSQL owner.

**Architecture** — Map ordinary PostgreSQL create requests to the owner's existing action in the shared core. Keep the SDK envelope for consumers that explicitly request an exact login. The standalone manager uses the shared block and the existing SDK stylesheet.

**Tech stack** — TypeScript, React, Vitest, Vite, npm workspaces and local file dependencies.

**Spec** — [PostgreSQL connection compatibility with deployed owners](../specs/2026-12-04-postgres-connection-owner-compatibility-design.md).

## Global constraints

- Preserve the owner source and deployment. The compatibility baseline is `0787c5bbc2901c7ed56e907dff68e7248be3df90`.
- Send one request per Create action. Exact usernames remain an opt-in package feature. The test manager uses an owner-generated login.
- Keep the manager outside `packages/`. Use its existing `file:` dependencies, Prettier config, and publish scripts.
- Preserve the pre-existing local diff in `postgres-connection-test-manager/package-lock.json`. Use an isolated copy for clean installation and keep that diff out of implementation commits.

## Review focus

- The current owner accepts both shapes and can mask a regression. Run the real React integration case against the archived owner before and after the fix.
- Legacy close results can omit manager identity or contain an ID unavailable to the caller. Test both the documented minimal success result and the unverified ID failure.
- An approval rejection comes back as status `499`. Assert selection is preserved and the block opens only one child.
- An SDK consumer may explicitly request an exact username today. Retain the exact-login round trip against the current owner.
- npm copies same-version local packages into the standalone install. Run the default-mode test and production build from a clean copy after building the packages.

## Task 1 — Fix the request contract in the shared core

**Files** — `packages/connection-core/src/index.ts`, `packages/connection-core/src/actions.test.ts`, `packages/connection-react/src/connectionBlock.integration.test.tsx`.

**Interface** — Keep `createPostgresConnectionActions(wire, options?)` and `PostgresConnectionSettings` public shapes. Bind metadata and response handling to the same choice, using the exact login envelope only if `settings.username !== undefined`.

- [ ] Extend the generated-login React integration case, named `round-trips a fixed database with an owner-generated login`. Expect the read-only `create database orders` summary and an enabled **Approve** button. Drop the assertion for the newer owner-only login summary text. After approval, assert one runner call, a generated login, a successful close with `{ connection }` identifying `connection-created` on `pg-1`, and that the consumer selected that ID. Assert the exact request below on success.

  ```ts
  expect(consumerWire.startInterface).toHaveBeenCalledExactlyOnceWith({
    manager: 'owner',
    metadata: {
      action: 'create-connection',
      resource: 'pg-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
    },
  });
  ```

- [ ] Capture the failure using the actual old owner. In a temporary directory, extract the current tracked `packages/` and root Prettier config with `git archive HEAD`, and extract only `postgres-interface/` from `git archive 0787c5bbc2901c7ed56e907dff68e7248be3df90`. Copy the updated integration test into the temporary packages tree. Run `npm ci` in the temporary `packages` and `postgres-interface` directories, then run the following commands from the temporary `packages` directory. Confirm the old owner reports **Unsupported PostgreSQL action** before the fix. Keep the baseline owner files intact and reuse this temporary tree for the green run.

  ```sh
  npm run build --workspace @ezenki/deploy-commander-postgres-connection-core
  npm test --workspace @ezenki/deploy-commander-postgres-connection-react -- src/connectionBlock.integration.test.tsx -t 'round-trips a fixed database with an owner-generated login'
  ```

- [ ] In the core tests, assert the fixed generated-login request has the exact metadata above with `labels: { team: 'payments' }` at the top level when supplied. Use a minimal successful child result with `connection: { id, resource }`. Verify one fresh connection query for the requested resource and caller, accepting the result only when that ID is present. Add cases for a wrong resource in the response and an ID absent from the caller's list. For a legacy close with `ok: false` and `error.status: 499`, expect `{ kind: 'cancelled' }` and no follow-up request. For status `400`, expect the owner message and no retry. Keep assertions for the omitted-settings request and explicit-username envelope.
- [ ] Update `requestConnection(resourceId)` to implement the three spec rows. For successful legacy responses, validate the resource and ID before reading the fresh scoped list. Keep the existing owner resolution and exact login handling. Map a legacy `499` close to cancellation.
- [ ] Copy the changed core source into the temporary baseline tree, rebuild core there, and rerun the same named test. Confirm PASS with the archived owner. In the real workspace, build core before running the core and React tests. Confirm the exact login and omitted-settings tests pass against the current owner. Commit the core and test changes together.

## Task 2 — Make the compatible flow the standalone default

**Files** — `packages/connection-react/src/index.tsx`, `packages/connection-react/src/PostgresConnectionBlock.test.tsx`, `postgres-connection-test-manager/src/App.tsx`, `postgres-connection-test-manager/src/App.test.tsx`.

- [ ] Update the standalone tests. Without changing the mode, assert the fixed database input starts at `connection_block_test` and clicking Create sends exactly the documented fixed metadata with `resource: 'pg-1'`. Return the legacy response, expose the ID in the authorized list, and assert selection and Remove without a delete RPC. Switch to **Owner approval** in a separate test and assert the exact two-field metadata and wire cleanup. Test an edited database name and a blank name that prevents creation.
- [ ] Assert the enabled React Create button has `dcmsdk-button-primary` as well as `dcmsdk-button`. Reuse the pending-child test to assert the button is actually disabled while the child is open.
- [ ] In `App.tsx`, default to `simple` and remove the username input and state. Derive settings from the selected mode and trimmed database name. Pass `undefined` for **Owner approval**. In the React block, add the primary class to Create and keep its current disabled predicate.
- [ ] Build the core and React packages before testing the standalone app. Use a clean temporary copy of the manager with its manifest, source, lockfile and `.npmrc`, adjacent to the matching built `packages/` tree so both `file:../packages/...` dependencies resolve inside that copy. Run `npm ci`, `npm test`, `npm run build`, and `npm run format:check` from the copied standalone manager. Confirm it exercises the actual installed packages. Run the React package tests and commit the React and test manager changes.

## Task 3 — Update usage docs and verify the full change

**Files** — `postgres-connection-test-manager/README.md`, `packages/connection-{core,react,vue,svelte,angular}/README.md`, `docs/integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md`.

- [ ] Document the fixed action with the generated login, the explicit username requirement, and the existing **Approve** label. In the standalone README document the default, optional **Owner approval**, and how to refresh copied `file:` packages by rebuilding them and running `npm ci` in the consumer. Keep the build and publish commands.
- [ ] Run `npm run build`, `npm test`, and `npm run format:check` in `packages/` in that order. Check the updated guide with the repo Prettier config, and run `git diff --check`. Confirm the core mapping is the only production behavior change affecting the other SDK adapters. Confirm no changes under `postgres-interface/` and no lockfile changes in the implementation commits.
- [ ] Compare the actual implementation against the full spec. Record the failed and passing runs against the baseline owner, the current owner exact-login result, and the clean React app install and build. Commit the documentation and report the commit IDs. For a live smoke check, use the built test manager in Deploy Commander with the existing owner and verify one fixed database approval plus the selected ID. Do not publish as part of this plan. Report live verification as pending if that environment has not been exercised.
