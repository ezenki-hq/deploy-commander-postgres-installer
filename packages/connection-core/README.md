# PostgreSQL connection core

Framework-independent actions and controlled selection lifecycle for Deploy Commander PostgreSQL owner managers.

Install this with exactly one framework adapter. It requires Manager SDK core `^1.0.0` and installer interface `^0.8.1`.

```ts
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';

const controller = createPostgresConnectionBlockController((state) => render(state));
controller.configure({ wire, data: { connectionIds }, onDataChange });
// On teardown: controller.dispose()
```

Omit `settings` to use the documented owner approval flow (`{ action: 'create-connection', resource }`) and receive its `{ connection }` response. A fixed database with an owner-generated login uses:

```ts
controller.configure({
  wire,
  resourceId: 'postgres-resource-id', // optional pin
  settings: { mode: 'simple', database: 'orders' },
  data: { connectionIds },
  onDataChange,
});
```

This sends the existing `create-connection` action with database access fields and works with the existing PostgreSQL owner. An optional `settings.username` is sent as top-level `username` on that same action; exact usernames require the corrected owner to be deployed first.

The core checks manager ownership, PostgreSQL resource type, caller-scoped connections, and the child result before returning a created selection. Removing an ID changes selection only; it does not delete the owner’s role or database.
