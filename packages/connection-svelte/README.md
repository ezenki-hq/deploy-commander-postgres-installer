# PostgreSQL connection block for Svelte

Package: `@ezenki/deploy-commander-postgres-connection-svelte` (Svelte `>=5.20`, Manager SDK `^1.0.0`, installer interface `^0.8.1`).

```svelte
<PostgresConnectionBlock {wire} {data} onDataChange={(next) => (data = next)} />
```

Import `@ezenki/deploy-commander-manager-sdk-svelte/styles.css`. Controlled `data` is `{ connectionIds: string[] }`; `resourceId` can pin the owner. Omitted settings use the existing owner approval flow through `{ action: 'create-connection', resource }` and receive `{ connection }`. Fixed mode with an owner-generated login uses `{ mode: 'simple', database: 'orders' }`. Explicit usernames use the newer exact-login envelope and require a compatible owner. Remove only clears the consumer’s selection.

Deploy the compatible owner first. Exact roles are reserved as `NOLOGIN` and can resume only from the matching reservation stamp. Existing roles or claims return a sanitized conflict. Runner credentials use `USERNAME` and `PASSWORD` secrets, then persist as connection secrets.
