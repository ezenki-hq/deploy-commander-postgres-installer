# PostgreSQL connection block for Angular

Package: `@ezenki/deploy-commander-postgres-connection-angular` (Angular `^21`, Manager SDK `^1.0.0`, installer interface `^0.8.1`). The standalone selector is `dc-postgres-connection-block`.

```ts
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-angular';
```

```html
<dc-postgres-connection-block [wire]="wire" [data]="data" (dataChange)="data = $event" />
```

Set `request="prompt"` on the element to keep **Database** and **Username (optional)** fields visible inline above **Create PostgreSQL connection**. Create stays disabled until Database is filled and submits the values to PostgreSQL approval. There is no local cancel action. Use `[request]="{ database: 'orders', username: 'orders_app' }"` when the consuming manager supplies values. `request` takes precedence over `settings`.

Import `@ezenki/deploy-commander-manager-sdk-angular/styles.css`. Controlled data is `{ connectionIds: string[] }`; optionally set `resourceId` to pin the owner. Fixed mode with an owner-generated login uses `[settings]="{ mode: 'simple', database: 'orders' }"` and sends the existing `create-connection` action, which works with the existing PostgreSQL owner. Omitted settings use the owner's approval choices through `{ action: 'create-connection', resource }` and receive `{ connection }`.

An optional `settings.username` is sent as top-level `username` on the same action. Deploy the corrected owner before requesting an exact username. Exact roles are safely reserved `NOLOGIN`, resume only for the same claim, and reject unmanaged roles with a sanitized conflict. Owner runs use `USERNAME` and `PASSWORD` secrets and copy both into the created connection. Removing an ID changes selection only.
