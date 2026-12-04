# React PostgreSQL connection test manager

This small manager exercises all three PostgreSQL connection request flows against an owner manager in Deploy Commander. The PostgreSQL owner must already be deployed, and your manager must be able to access its `postgres` resource.

This project is a separate Deploy Commander consumer. It uses local file dependencies for the React block and shared core so you can test them before publishing to npm.

From this directory, bootstrap the packages workspace once with `npm ci --prefix ../packages`, then run `npm run prepare:local`. That builds the local packages and installs the consumer dependencies. Run `npm test` and `npm run format:check` as needed. Start the app locally with `npm run dev`.

`npm run build` rebuilds the core and React packages in `../packages`, refreshes this consumer's local `file:` dependencies with `npm ci`, then type-checks and bundles the manager. The manifest and lockfile keep both connection packages as local `file:` dependencies. You do not need to publish them to npm to test this manager.

Run `npm run format` or `npm run format:check` here to format and check this manager. The packages workspace has its own format commands in `packages`.

The default **Configure in PostgreSQL manager** choice sends only the existing create action and resource. The user chooses database access in the PostgreSQL manager and can set an optional username for a new database. **Ask in the connection block** keeps database and optional username fields visible inline above **Create PostgreSQL connection**. Create opens PostgreSQL approval. **Supply values from this manager** sends the database and optional username supplied in this manager. When a username is omitted, PostgreSQL generates the login. The selected connection ID appears below the block. **Remove** clears it from this manager’s selection. The selection lasts for the current page session, and you can select the connection again from the picker.

To publish, copy `.env.example` to `.env` and fill in the Deploy Commander URL and credentials, or supply `COMMANDER_URL`, `COMMANDER_USERNAME`, and `COMMANDER_PASSWORD` in the environment. Both `npm run publish:manager` and `npm run deploy` build and refresh the local packages before invoking Deploy Commander. `deploy` delegates to `publish:manager` so the bundle is built once.

Verify all three request flows inside the manager. Select **Ask in the connection block** and confirm its fields appear immediately, then approve and cancel a block prompt, approve a manager-supplied request, configure a request in the PostgreSQL owner, remove a selection, and select it again. Exact usernames supplied by a consumer need the owner version that accepts top-level `username`. Exact usernames entered in the owner's dialog need the owner UI update.
