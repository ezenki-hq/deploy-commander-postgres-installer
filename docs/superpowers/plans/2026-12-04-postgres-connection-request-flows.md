# PostgreSQL connection request flows implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans in Luna. Work through every checkbox in order and verify the entire plan before reporting completion.

**Goal** — Let the React block collect a database request, accept one from the consuming manager, or delegate all choices to the PostgreSQL manager.

**Architecture** — Keep a single create action and let the existing SDK selection controller manage creation and replies. The React adapter collects a draft only in prompt mode. The owner accepts an optional local username decision through the existing provisioning workflow.

**Tech stack** — TypeScript, React, Manager SDK, Vitest, npm workspaces.

**Spec** — [PostgreSQL connection request flows](../specs/2026-12-04-postgres-connection-request-flows-design.md).

## Global constraints

- Preserve the PostgreSQL child request and response contracts, approval and cancellation, authorized discovery, pinning, and result verification.
- Deliver the new UI and prop for React only. Keep Vue, Svelte, and Angular source APIs and UI unchanged.
- Keep the standalone manager outside the workspace with the existing `file:` dependencies, package rebuild before publish, and Prettier configuration. Preserve the original checkout's uncommitted lockfile edit.
- Use local fixtures. Do not publish packages or deploy to Deploy Commander.

## Review focus

- A whitespace-only database cannot silently switch either named-database flow to owner setup.
- Cancel, context changes, and repeated Continue clicks cannot launch extra or stale requests.
- An exact username chosen in the owner dialog must use the same validation and provisioning as a caller-supplied name. A draft from database creation cannot leak to other access scopes.
- The standalone app and pack fixture must exercise public package entry points with rebuilt output. The archived owner still accepts all generated-login flows.

## Task 1 — Allow the operator to choose a username in the PostgreSQL manager

**Files** — `postgres-interface/src/components/CreateConnectionDialog.tsx`, `postgres-interface/src/domain/requests.ts`, `postgres-interface/src/workflows/createConnection.ts`, `postgres-interface/src/app/App.test.tsx`, `postgres-interface/src/workflows/createConnection.test.ts`.

**Interface** — Extend the accepted branch of `CreateApprovalDecision` with `requestedUsername?: string`. The child metadata keeps exactly the current shape. Export the existing `parseRequestedUsername(value: unknown): string` for workflow use.

- [ ] Add a test starting the App with `{ action: 'create-connection', resource: 'resource-1' }`. Enter database `orders` and username `orders_app`, approve, and assert that the decision carries the requested access and username. Exercise blank username, and switch from create to existing or full and back to confirm the draft is cleared. Assert that a fixed request still displays its requested access and username read-only.
- [ ] Add workflow cases where an unconfigured request's approval supplies `orders_app`, a protected name `pg_reserved`, and a username paired with existing database access. Assert the exact name reaches `secrets.USERNAME` and uses the existing exact-role plan in the first case, and the invalid cases fail with status `400` before runner start. A fixed request keeps the supplied request identity.
- [ ] Run `npm test --prefix postgres-interface -- src/app/App.test.tsx src/workflows/createConnection.test.ts` and record the failures before implementation.
- [ ] Render the optional username only in the owner dialog's editable database-create branch. Omit it from the accepted decision when blank. Clear the draft on scope or operation changes. In the workflow, honor a decision username only when the original request left access open and the approved access is database/create. Parse it before provisioning and pass it to the existing exact-login branch. Preserve the existing precedence for the requested username on fixed requests.
- [ ] Rerun the focused tests, the owner suite, and `npm run build --prefix postgres-interface`. Commit the owner UI and workflow.

## Task 2 — Add the drop-in React prompt and manager-supplied request

**Files** — `packages/connection-core/src/index.ts`, `packages/connection-core/src/actions.test.ts`, `packages/connection-core/src/controller.test.ts`, `packages/connection-react/src/index.tsx`, `packages/connection-react/src/PostgresConnectionBlock.test.tsx`, `packages/connection-react/src/connectionBlock.integration.test.tsx`.

**Interfaces**

- Core exports `PostgresDatabaseRequest = { database: string; username?: string; labels?: Record<string, string> }`. Preserve the legacy `PostgresConnectionSettings` as that shape plus `mode: 'simple'`.
- Core adds an optional per-call database request to `PostgresConnectionBlockController.create(request?: PostgresDatabaseRequest): Promise<void>` and to the PostgreSQL action's `requestConnection(resourceId, request?)`. Calls without an override still use configured settings or send the legacy bare action.
- React exports `PostgresDatabaseRequest` and adds `request?: 'prompt' | PostgresDatabaseRequest` to `PostgresConnectionBlockProps`. Existing callers may continue passing `settings`.

- [ ] Add a core test that one `create({ database: 'orders', username: 'orders_app' })` call sends that request through the SDK controller and accepts only the authorized refreshed result. After cancellation, call `create()` and assert no earlier draft is sent. Cover rapid consecutive creates and a blank database that never calls `startInterface`.
- [ ] Add React tests for showing the two prompt fields only after Create, disabled Continue with a blank database, cancelling without an RPC, dropping a draft after resource or config switches, and submitting once. Assert the exact wire metadata for manager-supplied, prompt with username, prompt with blank username, and omitted request. Exercise the existing `settings` alias and precedence.
- [ ] Run the focused core and React tests after building core and React. Record failures for the new behavior before making the changes.
- [ ] In core, bind the override to a single SDK `create()` attempt. Keep it in the active controller's closure, claim the attempt before calling the SDK, and release it in `finally`. Never reconfigure the SDK picker with prompt values. Guard against concurrent attempts in the wrapper and keep the existing stale-controller behavior. Use the same request builder, pin and resource checks, child handling, and refreshed-connection check for both sources of database values.
- [ ] In React, resolve manager-provided values to the existing controller configuration. Prompt mode bypasses the alias and supplies a draft only on Continue. Match the existing SDK style and primary action. Keep the prompt accessible by keyboard and give both inputs labels. Invalidate unsent drafts on request, wire, pin, or resource changes and prevent submission unless the draft belongs to the current context. Use the controller state to prevent issuing another request while pending.
- [ ] In the real-owner React fixture, add a generated-login prompt round trip and two bare-action round trips with the operator entering `orders` in the owner dialog. One bare-action test uses a generated login and does not depend on the new username control. The other fills `orders_app` in the new control. Verify enabled approval, runner username, `{ connection }` close, and authorized connection selection. Keep the existing pinned and unpinned generated-login cases, fixed exact login, and cancellation.
- [ ] Run `npm run build --prefix packages` followed by `npm test --prefix packages`. Commit the core and React changes once the package tests pass.

## Task 3 — Demonstrate all flows and verify the installed packages

**Files** — `postgres-connection-test-manager/src/App.tsx`, `postgres-connection-test-manager/src/App.test.tsx`, `postgres-connection-test-manager/README.md`, `packages/connection-react/README.md`, `docs/integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md`, `scripts/test-packed-connection-packages.sh`, `scripts/test-postgres-connection-test-manager-build.sh`.

- [ ] Add test-manager tests that exercise **Ask in the connection block**, **Supply values from this manager**, and **Configure in PostgreSQL manager**. For the first, continue after entering a database and optional username inside the actual block. For the second, set database and username outside it. For the third, assert the request is exactly the action and resource. In the second and third cases check that the block never renders the draft form. Verify empty database handling in the manager form.
- [ ] Run the standalone tests with refreshed package copies and record the failures for the missing flows. Replace the demo's mode picker with the three choices and use the React `request` prop. Default the demo to **Configure in PostgreSQL manager**. Show the demo's own inputs only for **Supply values from this manager**. Preserve the selected connection display and current wire lifecycle.
- [ ] Update the standalone and React READMEs and the PostgreSQL integration guide with the three flows and the two exact-username version requirements. Document the owner dialog field in the create section and keep the payload examples on the same action. Show the existing file-based install and build commands.
- [ ] Update the packed public React consumer fixture to include the new prop and run the generated-login prompt and bare-action cases against the archived owner at `0787c5b`; keep the existing pinned and unpinned cases. Ensure that old-owner tests only use owner behavior present at that commit. Preserve the existing framework compile checks.
- [ ] The stale-install harness currently seeds historical core with current React. Seed both historical files from the same `2fea2ee^` revision before building and installing the stale pair, then restore both current files. This keeps the harness valid when the current React source imports the new core type. Keep the comparisons and fake CLI checks. Run the harness after committing the standalone source, because it archives `HEAD`.
- [ ] Run the standalone build before its tests so the file dependencies use new outputs. Run package, owner, and standalone Prettier checks, `git diff --check`, and pack current core and each adapter into a temporary directory. Run `bash scripts/test-packed-connection-packages.sh <directory>` and confirm all three generated-login React flows against the archived owner plus each adapter build. Run `bash scripts/test-postgres-connection-test-manager-build.sh` and confirm stale files are replaced before fake publish and deploy, and a failed preparation suppresses CLI invocation.
- [ ] Audit the complete diff against the spec and all three workflows, commit any remaining docs or fixtures, and report test/build results, worktree merge status, and that verification was local.
