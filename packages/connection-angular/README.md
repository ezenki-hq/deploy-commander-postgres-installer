# PostgreSQL connection block for Angular

Package: `@ezenki/deploy-commander-postgres-connection-angular` (Angular `^21`, Manager SDK `^1.0.0`, installer interface `^0.8.1`). The standalone selector is `dc-postgres-connection-block`.

```ts
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-angular';
```

```html
<dc-postgres-connection-block [wire]="wire" [data]="data" (dataChange)="data = $event" />
```

Import `@ezenki/deploy-commander-manager-sdk-angular/styles.css`. Controlled data is `{ connectionIds: string[] }`; set `resourceId` to pin the owner. Omitted settings use the existing owner approval flow through `{ action: 'create-connection', resource }` and receive `{ connection }`. Fixed mode with an owner-generated login uses `{ mode: 'simple', database: 'orders' }`. Explicit usernames use the newer exact-login envelope and require a compatible owner. Removing an ID changes selection only.

Deploy the compatible owner before consumers. Exact roles are safely reserved `NOLOGIN`, resume only for the same claim, and reject unmanaged roles with a sanitized conflict. Owner runs use `USERNAME` and `PASSWORD` secrets and copy both into the created connection.
