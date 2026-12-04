# PostgreSQL connection core

Framework-independent actions and controlled selection lifecycle for Deploy Commander PostgreSQL owner managers.

Install this with exactly one framework adapter. It requires Manager SDK core `^1.0.0` and installer interface `^0.8.1`.

```ts
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';

const controller = createPostgresConnectionBlockController((state) => render(state));
controller.configure({ wire, data: { connectionIds }, onDataChange });
// On teardown: controller.dispose()
```

The default settings are `{ mode: 'operator-configured' }`. Use `{ mode: 'simple', database: 'orders', username?: 'orders_app', labels?: {...} }` for fixed database access. Omit `username` to let the owner create a generated login. A pinned resource can be supplied as `resourceId`.

The core checks manager ownership, PostgreSQL resource type, caller-scoped connections, and the child result before returning a created selection. Removing an ID changes selection only; it does not delete the owner’s role or database.
