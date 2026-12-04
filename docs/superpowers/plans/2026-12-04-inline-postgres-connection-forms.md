# Inline PostgreSQL request forms across framework adapters

> Use Superpowers executing-plans in Luna. Complete each step and verify the finished branch against this plan.

**Goal** — Show the database and optional username immediately above **Create PostgreSQL connection** whenever the block is configured to collect them. Provide the same interaction in React, Vue, Svelte, and Angular.

**Existing contract** — [PostgreSQL connection request flows](../specs/2026-12-04-postgres-connection-request-flows-design.md). This plan supersedes that document’s React-only UI scope and its local Cancel action. Keep the PostgreSQL child request and approval contract.

## Behavior

| Configuration | Behavior |
| --- | --- |
| `request="prompt"` | Show labeled **Database** and **Username (optional)** inputs inline, between the resource and connection controls and **Create PostgreSQL connection**. Keep the inputs visible while this mode is selected. Create submits the entered values to PostgreSQL approval. |
| `request={{ database, username }}` or equivalent framework binding | The manager supplies the values. Create opens PostgreSQL approval with those values. |
| Omit `request` and `settings` | Create opens PostgreSQL approval with the existing bare action. |

Use the existing Create button as the only action for submitting the inline inputs. There is no local Cancel, disclosure control, or dialog. Keep the PostgreSQL owner’s approval and cancellation. Disable Create in prompt mode for a blank database and when normal selection or pending rules prevent creation. Discard draft values on submission and when wire, resource, pin, or prompt mode changes. Preserve resource selection when only request settings change. Keep the `settings` alias and let explicit `request` take precedence.

## Implementation and verification

- [x] Update the React adapter unit and integration tests in `packages/connection-react/src/`. Assert both textboxes appear before the sole Create button in DOM order, the inline block has no Cancel action, and no request starts until Create is clicked with a database. Verify the same metadata with and without a username, and that leaving prompt mode or switching resources discards the draft. Confirm the layout assertions fail on the current code.
- [x] Move the React fields above the existing actions in `packages/connection-react/src/index.tsx`. Use the block’s existing field styling and remove the local Cancel and its wrapper. Update the prompt description in `postgres-connection-test-manager/src/App.tsx` and the standalone test in `src/App.test.tsx` to describe and verify the visible fields before Create. Maintain the existing standalone React app and its local file dependencies.
- [x] Add adapter tests in `packages/connection-vue/src/PostgresConnectionBlock.test.ts`, `packages/connection-svelte/src/PostgresConnectionBlock.test.ts`, and `packages/connection-angular/src/postgres-connection-block.test.ts`. Update `request` on the same mounted picker after choosing the second resource, then assert visible inline fields above Create, empty-input gating, and the exact child payload for that selected resource. Exercise a switch away from prompt and preserve existing fixed settings and bare action tests.
- [x] Add the optional `'prompt' | PostgresDatabaseRequest` input to Vue’s `src/index.ts`, Svelte’s `src/PostgresConnectionBlock.svelte`, and Angular’s `src/postgres-connection-block.ts`. Re-export `PostgresDatabaseRequest` from each public entry point. Use the existing controller’s `create(request)` for submitted drafts and its existing settings configuration for fixed values. Use each framework’s native input handling and the existing SDK field styles.
- [x] Update the adapter READMEs, standalone instructions, PostgreSQL integration guide, and flow spec to show the supported bindings and inline interaction. Keep the PostgreSQL owner and wire request format compatible.
- [x] Build and run the package workspace suites, then rebuild the standalone manager from the local package outputs and run its suite. Run the package and standalone Prettier checks and `git diff --check`. Compare the final diff to the plan and report the worktree and merge status. Preserve the original checkout’s existing lockfile edit.
