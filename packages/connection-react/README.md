# PostgreSQL connection block for React

Package: `@ezenki/deploy-commander-postgres-connection-react` (React `^19`, Manager SDK `^1.0.0`, installer interface `^0.8.1`). Install it with the connection core and the matching SDK peers.

```tsx
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';
import '@ezenki/deploy-commander-manager-sdk-react/styles.css';

<PostgresConnectionBlock wire={wire} data={data} onDataChange={setData} />;
```

Controlled data is `{ connectionIds: string[] }`. Optionally set `resourceId="postgres-resource-id"` to pin discovery. The default opens the PostgreSQL manager's setup dialog through `{ action: 'create-connection', resource }` and receives `{ connection }`.

Ask for a database in the block, with an optional exact username:

```tsx
<PostgresConnectionBlock wire={wire} request="prompt" data={data} onDataChange={setData} />
```

The **Database** and **Username (optional)** fields stay visible inline above **Create PostgreSQL connection**. Create stays disabled until Database is filled. Clicking Create submits the values and opens PostgreSQL approval; the block has no local Cancel action.

Or supply values from the consuming manager. The block shows no request form:

```tsx
<PostgresConnectionBlock
  wire={wire}
  request={{ database: 'orders', username: 'orders_app' }}
  data={data}
  onDataChange={setData}
/>
```

Both named database requests use the existing `create-connection` action and work with an existing PostgreSQL owner when the username is omitted. PostgreSQL generates the login in that case. An optional `username` on a named database request needs the PostgreSQL owner version that accepts the top-level field. For owner-configured access, the corrected owner also offers an optional username for a new database in its own dialog. Existing database and full access requests keep generated logins.

The previous `settings={{ mode: 'simple', database, username?, labels? }}` prop remains a compatibility alias. `request` takes precedence when both are supplied. Remove only changes the parent’s selected IDs.

For exact usernames, the corrected owner reserves the requested role with `NOLOGIN`; a matching interrupted reservation can resume. Existing unmanaged roles or another logical claim produce a sanitized conflict. Provisioning uses run secrets and persists the `USERNAME` and `PASSWORD` connection secrets.
