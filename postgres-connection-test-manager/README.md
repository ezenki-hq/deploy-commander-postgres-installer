# React PostgreSQL connection test manager

This small manager exercises the PostgreSQL connection block against an owner manager in Deploy Commander. The compatible PostgreSQL owner must already be deployed, and your manager must be able to access its `postgres` resource.

This project is a separate Deploy Commander consumer. It uses local file dependencies for the React block and shared core so you can test them before publishing to npm.

First build the core and React packages from `packages` with `npm run build --workspace @ezenki/deploy-commander-postgres-connection-core` and `npm run build --workspace @ezenki/deploy-commander-postgres-connection-react`. Then, from this directory, run `npm ci`, `npm test`, `npm run build`, and `npm run format:check`. Start the app locally with `npm run dev`.

When you rebuild either local package, refresh this consumer's installed copies by running `npm install` again in this directory. Its lockfile records both dependencies as local `file:` paths.

Run `npm run format` or `npm run format:check` here to format and check this manager. The packages workspace has its own format commands in `packages`.

The default request mode lets the PostgreSQL owner collect provisioning choices for approval. Choose **Fixed database** to request the `connection_block_test` database. You can supply a username or leave it empty for the owner to generate one. The selected connection ID appears below the block. **Remove** clears it from this manager's selection. The selection lasts for the current page session, and you can select the connection again from the picker.

To publish, copy `.env.example` to `.env` and fill in the Deploy Commander URL and credentials, or supply `COMMANDER_URL`, `COMMANDER_USERNAME`, and `COMMANDER_PASSWORD` in the environment. Run `npm run publish:manager` to publish the built output, or `npm run deploy` to build and publish.

Verify both request modes inside the published manager. Approve and cancel an owner-configured request, create a fixed database connection with and without a username, remove a selection, and select it again.
