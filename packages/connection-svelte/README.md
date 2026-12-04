# PostgreSQL connection block for Svelte

Package: `@ezenki/deploy-commander-postgres-connection-svelte` (Svelte `>=5.20`, Manager SDK `^1.0.0`, installer interface `^0.8.1`).

```svelte
<PostgresConnectionBlock {wire} {data} onDataChange={(next) => (data = next)} />
```

Import `@ezenki/deploy-commander-manager-sdk-svelte/styles.css`. Controlled `data` is `{ connectionIds: string[] }`; optionally set `resourceId` to pin the owner. Fixed mode with an owner-generated login uses `settings={{ mode: 'simple', database: 'orders' }}` and sends the existing `create-connection` action, which works with the existing PostgreSQL owner. Omitted settings open the owner's approval choices through `{ action: 'create-connection', resource }` and receive `{ connection }`.

Set `request="prompt"` to keep **Database** and **Username (optional)** fields visible inline above **Create PostgreSQL connection**. Create stays disabled until Database is filled and submits the values to PostgreSQL approval. There is no local cancel action. Use `request={{ database: 'orders', username: 'orders_app' }}` when the consuming manager supplies the values. `request` takes precedence over `settings`.

An optional `settings.username` is sent as top-level `username` on the same action. Deploy the corrected owner before requesting an exact username. Exact roles are reserved as `NOLOGIN` and can resume only from the matching reservation stamp. Existing roles or claims return a sanitized conflict. Runner credentials use `USERNAME` and `PASSWORD` secrets, then persist as connection secrets. Remove only clears the consumer’s selection.
