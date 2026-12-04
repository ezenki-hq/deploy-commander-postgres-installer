# React PostgreSQL connection test manager

This small manager exercises the PostgreSQL connection block against an owner manager in Deploy Commander. The compatible PostgreSQL owner must already be deployed, and your manager must be able to access its `postgres` resource.

Install the workspace dependencies from `packages` with `npm ci`. Start the app locally with `npm run dev --workspace postgres-connection-test-manager`. Build it with `npm run build --workspace postgres-connection-test-manager`.

Run `npm run format --workspace postgres-connection-test-manager` or its `format:check` counterpart for this manager. From `packages`, `npm run format` and `npm run format:check` cover the entire package workspace, including Svelte sources.

The default request mode lets the PostgreSQL owner collect provisioning choices for approval. Choose **Fixed database** to request the `connection_block_test` database. You can supply a username or leave it empty for the owner to generate one. The selected connection ID appears below the block. **Remove** clears it from this manager's selection. The selection lasts for the current page session, and you can select the connection again from the picker.

To publish, copy `.env.example` to `.env` and fill in the Deploy Commander URL and credentials, or supply `COMMANDER_URL`, `COMMANDER_USERNAME`, and `COMMANDER_PASSWORD` in the environment. From `packages`, run `npm run publish:manager --workspace postgres-connection-test-manager` to publish the built output, or `npm run deploy --workspace postgres-connection-test-manager` to build and publish.

Verify both request modes inside the published manager. Approve and cancel an owner-configured request, create a fixed database connection with and without a username, remove a selection, and select it again.
