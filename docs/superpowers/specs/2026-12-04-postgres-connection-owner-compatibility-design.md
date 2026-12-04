# PostgreSQL connection compatibility with deployed owners

The standalone React test manager must create a connection with one confirmation in the PostgreSQL owner that is already deployed. The owner keeps its existing approval UI, provisioning, and response contract. This spec supersedes the earlier requirement to send the SDK envelope for every fixed database request, and the earlier test manager defaults and username field.

## What broke

The previous fix routed requests without settings through `action: 'create-connection'`, but a fixed database still sent `{ purpose: 'createConnection', resourceId, settings: { mode: 'simple', database } }`. The deployed owner rejected that action. This repository's current owner accepts both forms, so a test against that version alone can pass with an incompatible consumer.

The [PostgreSQL manager interface guide](../../integrations/POSTGRES_MANAGER_INTERFACE_GUIDE.md#create-a-connection) already documents fixed database access on the existing action. The owner at commit `0787c5bbc2901c7ed56e907dff68e7248be3df90` has that parser and shows a read-only access summary with **Approve** already enabled. It predates the new envelope and is the local compatibility baseline.

## Request and response

The core selects a request contract before opening the owner.

| Consumer input                                                                | Metadata                                                                                                           | Successful close result                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Settings omitted                                                              | `{ action: 'create-connection', resource: resourceId }`                                                            | `{ connection }`                                     |
| `{ mode: 'simple', database, labels? }` with no username                      | `{ action: 'create-connection', resource: resourceId, scope: 'database', operation: 'create', database, labels? }` | `{ connection }`                                     |
| Existing package consumer explicitly supplies `username` with simple settings | Keep `{ purpose: 'createConnection', resourceId, settings }`                                                       | Keep `{ kind: 'created', resourceId, connectionId }` |

Copy labels to the top level of the fixed database action when supplied. Send exactly one child request. An explicit username uses the existing exact login feature and requires an owner that supports it. Preserve that SDK behavior for existing consumers. The standalone manager always uses an owner-generated login.

For the existing action, read the ID and resource from the returned connection. The response can omit its manager field. Before selecting the ID, confirm it in a fresh connection list scoped to the requested resource and the calling manager. Treat owner rejection with status `499` as cancellation for this action and preserve the current selection. Other failures and invalid or unverified results surface as errors and leave selection intact. Keep the existing exact login response and cancellation handling.

## React experience

- The standalone app opens in **Fixed database** with `connection_block_test` filled in. The user can change the database or choose **Owner approval** to set access inside the owner. A blank fixed database name prevents creation.
- **Create PostgreSQL connection** opens the owner's existing approval screen. With fixed access, one click on **Approve** completes the approval step, with no database or username entry in the owner. The deployed owner supplies the button label.
- Use the SDK's `dcmsdk-button-primary` style alongside `dcmsdk-button` for the React Create action. Keep the native disabled behavior during loading, a pending action, and when creation is unavailable. The selected ID and Remove behavior stay as before.
- Keep the test manager in `postgres-connection-test-manager/` with its own Prettier configuration, Deploy Commander publish scripts, and `file:../packages/connection-core` and `file:../packages/connection-react` dependencies. The app consumes the built packages through those paths.

## Scope and acceptance

The changes are to the shared package request mapping, the React button and test manager, and tests and consumer documentation. The existing owner application, its deployed interface, and other managers' requests keep their contracts. Vue, Svelte, and Angular inherit the shared mapping. Their UI is outside the scope of this change.

The regression test must send the real React block request through the unmodified baseline owner App, show the fixed database with an enabled **Approve**, provision through the mocked runner, receive `{ connection }`, and select the verified ID. It must reproduce the unsupported action against that owner before the mapping fix. Keep a separate exact login test against the current owner and test the default and fallback modes through a clean install of the standalone app. Report results against the archived baseline separately from any smoke check on the live Deploy Commander instance.
