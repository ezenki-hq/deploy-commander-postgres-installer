# Standalone PostgreSQL connection packages

## Goal

A consuming manager installs a PostgreSQL connection block to select a PostgreSQL instance and open its owner manager. The calling manager can request a named database with a generated or exact login name, or let the operator configure database access. The PostgreSQL manager approves and provisions the connection, then returns its IDs to the block.

## Approaches

- **Ship independent PostgreSQL connection packages.** A PostgreSQL core package owns the typed settings and request handling. Separate React, Vue, Svelte, and Angular packages render the block using the published SDK’s public controller. The five packages ship from this repository. This is the selected approach.
- **Extend the shared Manager SDK.** A generic settings extension would let consuming managers use the existing picker across frameworks. The extension requires changes to the shared SDK and a coordinated release.

## Packages

Ship a framework-independent TypeScript core and one adapter per framework covered by the Manager SDK guides. Use React 19, Vue 3.5, Svelte 5.20 or later, and Angular 21 as peer compatibility baselines. Manager SDK 1.0.0 exports the action types and selection controller used by the block. The core supplies PostgreSQL-specific actions and shares request lifecycle behavior across the adapters. Each adapter uses its framework’s native component model, applies the published SDK styles, and accepts connection IDs from the consuming manager’s state. Each exposes the same resource and connection choices, create and remove actions, and pending and error states. Remove clears the selection. The block returns only verified connection IDs to the consumer.

The core discovers accessible `postgres` resources and supports an optional resource ID to pin the picker. It validates that a pinned resource is PostgreSQL, checks that it belongs to a different manager, and uses the selected resource owner when opening the child. Existing connections offered for explicit selection are checked against the current manager and selected resource. Omitted settings use the documented legacy owner approval request; simple settings govern fixed database requests. The block checks the responding manager, resource, and connection ID against a fresh authorized connection list before selecting a new connection. Keep pending work scoped to the settings and resource used to open it so a stale child response cannot update a replaced selection.

## Connection settings

The core exposes two typed modes.

- **Simple.** Require the name of the database to provision. Accept an optional exact PostgreSQL login name. Show the requested database and username choice for approval. PostgreSQL generates a dedicated login name when the caller omits it and generates the password in both cases. The create operation can share a database already owned by the PostgreSQL manager under its existing ownership checks. An unmanaged database with the same name causes a conflict.
- **Operator-configured.** Open the current PostgreSQL approval form so the operator can create a database, choose an existing database, or choose broader access. This is the default when the block has no settings. PostgreSQL generates the credentials in this flow.

Both modes can pass optional caller labels under the existing PostgreSQL label rules. The package documentation shows how to set both modes, how selection returns connection IDs, and how a downstream runner resolves the credentials through connection secret references.

## PostgreSQL owner

The new block sends the SDK-style `{ purpose: "createConnection", resourceId, settings }` envelope directly over the consuming manager’s wire. Recognize it in the PostgreSQL called interface and validate the settings and owned resource before presenting approval. Use Deploy Commander’s trusted caller identity. The existing approval and runner workflow handles provisioning and closes the child once. Return `{ kind: "created", resourceId, connectionId }` after finding the persisted connection, or `{ kind: "cancelled" }` when the operator declines. Continue supporting legacy `action: "create-connection"` callers with their existing request shape, `result.connection` payload, and cancellation status. Use the new envelope for exact-name requests so older owner versions reject the request visibly.

Exact role names must pass PostgreSQL identifier length and name validation, including protection for reserved and manager-owned role namespaces. Show names on the approval screen and store the credentials through `USERNAME` and `PASSWORD` secrets. An approved replay may return the same managed connection when its caller, resource, access, group, labels, and login setting are compatible. Treat older records as generated-login connections. Switching between generated and exact or changing the exact name for an existing connection identity requires resolving the conflict first. A role that belongs to another connection, administrator, or unmanaged database user also causes a conflict.

Exact-name provisioning enforces PostgreSQL-wide role uniqueness on the selected instance, including concurrent requests. On a collision it reports a conflict before changing that role’s privileges or password. It supports recovery after a partial provision when it can establish ownership. Generated names use the existing provisioning path. The builder can select a non-secret representation for tracking the exact requested name. Cleanup targets the connection’s managed role and drops a managed database only when the connection is its last dependent under the current lifecycle rules.

## Verification and rollout

- In core and all four adapters, cover discovery and pinned resources, both settings payloads, settings changes, stale replies, cancellation, manual selection, removal, and rejection of unauthorized results.
- In PostgreSQL, exercise the standard called view for simple/generated and simple/exact creation plus legacy owner approval. Verify invalid settings, owner validation, cancellation, runner progress, persisted results, and compatibility with existing callers and stored connections.
- Verify exact role creation, approved reuse, an unrelated existing role, competing requests for one name, and recovery from a partial provision against local PostgreSQL. Verify credential secrecy and that deletion only affects the managed role for the selected connection.
- Verify all five packages’ exports with production builds that install the packaged artifacts. Build one consumer for each framework. Exercise the block-to-manager round trip in an integration test with a recording wire and runner. Deliver local package artifacts, the owner build, and deployment instructions for the compatible manager.

## npm release script

Add `scripts/publish-connection-packages.sh`. It installs dependencies from the package workspace lockfile, builds the core before the four adapters, and packs every package before publication. It publishes the packed core first and the adapters after it, using the caller’s configured npm registry, credentials, and release settings. A `--dry-run` runs the install, build, and pack stages for local verification. A retry skips package versions already published with the same artifact integrity and stops on a conflicting version. Document how to run the script and the rollout order for the compatible PostgreSQL owner.
