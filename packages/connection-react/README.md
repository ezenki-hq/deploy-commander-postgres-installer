# PostgreSQL connection block for React

Package: `@ezenki/deploy-commander-postgres-connection-react` (React `^19`, Manager SDK `^1.0.0`, installer interface `^0.8.1`). Install it with the connection core and the matching SDK peers.

```tsx
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';
import '@ezenki/deploy-commander-manager-sdk-react/styles.css';

<PostgresConnectionBlock wire={wire} data={data} onDataChange={setData} />;
```

Controlled data is `{ connectionIds: string[] }`. A fixed database with an owner-generated login uses `settings={{ mode: 'simple', database: 'orders' }}`; optionally set `resourceId="postgres-resource-id"` to pin discovery. This sends the existing `create-connection` action and works with the existing PostgreSQL owner. Omitted `settings` opens the owner's approval choices through `{ action: 'create-connection', resource }` and receives `{ connection }`.

An optional `settings.username` is sent as top-level `username` on that same action. Deploy the corrected PostgreSQL owner before requesting an exact username. The block provides discovery, selection, create, and remove controls. Remove only changes the parent’s selected IDs.

For exact usernames, the corrected owner reserves the requested role with `NOLOGIN`; a matching interrupted reservation can resume. Existing unmanaged roles or another logical claim produce a sanitized conflict. Provisioning uses run secrets and persists the `USERNAME` and `PASSWORD` connection secrets.
