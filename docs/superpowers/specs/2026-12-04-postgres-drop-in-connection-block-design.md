# Drop-in PostgreSQL connection block

A React manager can install the PostgreSQL block, pass its existing wire and connection selection state, and supply a database name in settings. It can optionally pin the PostgreSQL resource by ID. The existing PostgreSQL owner handles approval and generates the login. No owner upgrade is required for these flows.

This spec supersedes the separate exact-username request format in the [owner compatibility spec](2026-12-04-postgres-connection-owner-compatibility-design.md). Implement and verify the PostgreSQL owner first, then adapt the block.

## PostgreSQL owner contract

Extend the existing `create-connection` action with one optional top-level field, `username`. An explicit username is supported for `scope: 'database'` with `operation: 'create'` and a valid database name.

```json
{
  "action": "create-connection",
  "resource": "postgres-resource-id",
  "scope": "database",
  "operation": "create",
  "database": "orders",
  "username": "orders_app"
}
```

- The owner validates the username and access before approval, shows the requested login in the existing approval dialog, and uses the existing exact-login provisioning and collision checks. Keep the current username validation and persisted login fingerprint so prior exact-login records can still be read and reused. Reject invalid usernames or usernames supplied for other access types with status `400`. Preserve the documented behavior when the field is omitted, including generated logins, labels, and existing database and full-access requests.
- All successful creates return `{ connection }`. Rejecting approval returns a failed close with status `499`. Remove the parallel `purpose: 'createConnection'` create path and its separate result formats. The existing link, unlink, and delete contracts stay in place.
- Exact usernames require the corrected owner before use. An older owner may ignore the unknown field and generate a login, so passing `username` to an older owner is unsupported. Ordinary requests remain compatible with the old owner. Keep the existing run tracking interval outside this contract change.

## Consumer contract

- Keep the public React block props `wire`, `data`, `onDataChange`, `resourceId?`, and `settings?`. A normal fixed database uses `settings={{ mode: 'simple', database: 'orders' }}`. The block handles discovery, requests, result validation, and selection. `mode` is a package setting.
- Discover resources through the authorized, paginated `getResources` listing. An eligible resource has type and name `postgres`, is non-external, and belongs to a manager other than the caller. With a pin, intersect the listing with the requested ID and reject an unavailable or ineligible pin before opening a child. Apply the same eligibility checks when starting a request and when restoring a saved connection ID. Use authorized `getConnection` to look up the saved connection and verify the caller owns it, then check its resource against the listing and any pin. The consumer contract does not grant access to the owner's private `getResource` details. [Manager interface guide](../../integrations/MANAGER_INTERFACE_GUIDE.md#get-one-resource)
- With no settings, send `{ action: 'create-connection', resource }`. With a fixed database and an owner-generated login, add `scope: 'database'`, `operation: 'create'`, the top-level `database`, and optional top-level `labels`. Use the authorized resource's `manager` as the child target. For both flows, select only a matching `result.connection` verified in the refreshed caller-scoped list. A status `499` close leaves the selection intact. [PostgreSQL interface guide](../../integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md#create-a-connection)
- If `settings.username` is supplied, send it as the top-level `username` on the same action. Use the same success, failure, and selection handling. Do not retry without the username or with another request format. The default drop-in example and standalone manager keep using generated logins.

## Build and release checks

- The standalone React test manager keeps its local `file:` dependencies. Its build must rebuild the core and React workspace packages, reinstall the consumer with its lockfile, and then bundle. Both publish commands must use that build before invoking Deploy Commander. Preparing or testing the packages does not require any connection to Deploy Commander.
- Verify the actual core and React tarballs from `npm pack` in an isolated consumer using public imports. Exercise pinned and unpinned fixed database requests through the unmodified owner at commit `0787c5bbc2901c7ed56e907dff68e7248be3df90`. Reject private resource reads in the fixture, and confirm that the owner accepts the request, shows an enabled **Approve** button, returns a connection, and the block selects the authorized result. Verify an exact-username round trip separately against the corrected owner.
- Verify the build refresh by starting with an installed stale local core that emits the old envelope. Run the normal standalone build, check that it refreshes to the current package output, and exercise the fixed database request against the refreshed install. Use a fake Deploy Commander CLI to verify the publish commands use the current bundle and stop if preparation fails.
- The React adapter is the drop-in acceptance target. Other adapters share the core and their existing suites cover regressions. Verify and commit the owner correction before changing the block. Build and test both locally. An operator who wants exact usernames deploys the corrected owner before enabling that setting in a consumer. Publication and deployment require separate authorization.

## PostgreSQL owner source audit

This work has not included deploying the owner. The repository's owner source differs from `0787c5b` in two commits. The list below describes the code that would ship if the current owner were built and deployed.

| Change                                                                                                                                                                                                          | Effect on compatibility                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `de67bd3` added a second create envelope, `{ purpose: 'createConnection', resourceId, settings }`, and a separate created/cancelled response for it. `d1f95ac` removed the named `operator-configured` setting. | Existing `action: 'create-connection'` calls still use the original parser and return `{ connection }`. Rejected approval on that path still returns status `499`. Link, unlink, and delete keep their existing request and response shapes. |
| `de67bd3` added exact username validation, approval display, role reservation and collision handling, plus a login fingerprint on exact-login connection records.                                               | Older connections without the fingerprint remain readable. Reuse now distinguishes generated logins from exact logins. The fixed database approval dialog also gained a login summary.                                                       |
| `de67bd3` added a database advisory lock to the generated-login provisioning script, and changed fallback run-status polling from 3 seconds to 5 minutes.                                                       | These changes can affect existing callers during provisioning. If run events are missed, progress can take longer to reconcile.                                                                                                              |

The owner tests passed locally, including 86 tests across routing, request parsing, connection reads, run tracking, and create workflows. No upgrade against existing resources or connections in the user's live environment was performed. Removing or reverting owner features would be a separate change with its own compatibility review.
