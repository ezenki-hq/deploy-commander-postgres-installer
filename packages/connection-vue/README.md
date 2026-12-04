# PostgreSQL connection block for Vue

Package: `@ezenki/deploy-commander-postgres-connection-vue` (Vue `^3.5`, Manager SDK `^1.0.0`, installer interface `^0.8.1`).

```vue
<PostgresConnectionBlock :wire="wire" :data="data" @data-change="data = $event" />
```

Import `@ezenki/deploy-commander-manager-sdk-vue/styles.css` from the matching SDK package. `data` is controlled `{ connectionIds: string[] }`; optionally set `resourceId` to pin an owner. Fixed access with a generated login uses `:settings="{ mode: 'simple', database: 'orders' }"` and sends the existing `create-connection` action, which works with the existing PostgreSQL owner. Omitted settings use the owner approval choices through `{ action: 'create-connection', resource }` and receive `{ connection }`.

An optional `settings.username` is sent as top-level `username` on the same action. Deploy the corrected owner before requesting an exact username. Exact roles are reserved as `NOLOGIN`, recover only for the same stamped claim, and reject existing unmanaged roles or claims with a sanitized conflict. The owner passes `USERNAME` and `PASSWORD` as runner secrets and stores both as connection secrets. Removing an ID only changes selection.
