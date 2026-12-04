# PostgreSQL connection block for React

Package: `@ezenki/deploy-commander-postgres-connection-react` (React `^19`, Manager SDK `^1.0.0`, installer interface `^0.8.1`). Install it with the connection core and the matching SDK peers.

```tsx
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';
import '@ezenki/deploy-commander-manager-sdk-react/styles.css';

<PostgresConnectionBlock wire={wire} data={data} onDataChange={setData} />;
```

Controlled data is `{ connectionIds: string[] }`. Add `resourceId="resource-id"` to pin a PostgreSQL owner. Omitted `settings` opens the existing owner approval flow through the documented `{ action: 'create-connection', resource }` request and `{ connection }` response. For a fixed database with an owner-generated login use `settings={{ mode: 'simple', database: 'orders' }}`. Explicit usernames use the newer exact-login envelope and require a compatible owner. The block provides discovery, selection, create, and remove controls. Remove only changes the parent’s selected IDs.

The compatible owner must be deployed before consuming this package. Exact login creation reserves the requested role with `NOLOGIN`; a matching interrupted reservation can resume. Existing unmanaged roles or another logical claim produce a sanitized conflict. Provisioning uses run secrets and persists the `USERNAME` and `PASSWORD` connection secrets.
