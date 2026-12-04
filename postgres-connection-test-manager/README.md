# React PostgreSQL connection test manager

This small manager exercises the PostgreSQL connection block against an owner manager in Deploy Commander. The compatible PostgreSQL owner must already be deployed, and your manager must be able to access its `postgres` resource.

This project is a separate Deploy Commander consumer. It uses local file dependencies for the React block and shared core so you can test them before publishing to npm.

From this directory, bootstrap the packages workspace once with `npm ci --prefix ../packages`, then run `npm run prepare:local`. That builds the local packages and installs the consumer dependencies. Run `npm test` and `npm run format:check` as needed. Start the app locally with `npm run dev`.

`npm run build` rebuilds the core and React packages in `../packages`, refreshes this consumer's local `file:` dependencies with `npm ci`, then type-checks and bundles the manager. The manifest and lockfile keep both connection packages as local `file:` dependencies. You do not need to publish them to npm to test this manager.

Run `npm run format` or `npm run format:check` here to format and check this manager. The packages workspace has its own format commands in `packages`.

The default **Fixed database** request targets `connection_block_test` and opens the existing owner approval dialog with one enabled **Approve** action. The owner generates the login. Choose **Owner approval** to provide the database and access choices in the owner dialog. The selected connection ID appears below the block. **Remove** clears it from this manager's selection. The selection lasts for the current page session, and you can select the connection again from the picker.

To publish, copy `.env.example` to `.env` and fill in the Deploy Commander URL and credentials, or supply `COMMANDER_URL`, `COMMANDER_USERNAME`, and `COMMANDER_PASSWORD` in the environment. Both `npm run publish:manager` and `npm run deploy` build and refresh the local packages before invoking Deploy Commander. `deploy` delegates to `publish:manager` so the bundle is built once.

Verify both request modes inside the published manager. Approve and cancel a fixed database request, approve an owner-configured request, remove a selection, and select it again.
