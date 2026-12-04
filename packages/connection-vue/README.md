# PostgreSQL connection block for Vue

Package: `@ezenki/deploy-commander-postgres-connection-vue` (Vue `^3.5`, Manager SDK `^1.0.0`, installer interface `^0.8.1`).

```vue
<PostgresConnectionBlock :wire="wire" :data="data" @data-change="data = $event" />
```

Import `@ezenki/deploy-commander-manager-sdk-vue/styles.css` from the matching SDK package. `data` is controlled `{ connectionIds: string[] }`; `resourceId` pins an owner. Omitted settings use the existing owner approval flow through `{ action: 'create-connection', resource }` and receive `{ connection }`. Fixed access with a generated login uses `{ mode: 'simple', database: 'orders' }`. Explicit usernames use the newer exact-login envelope and require a compatible owner. Removing an ID only changes selection.

Deploy the compatible PostgreSQL owner before using this adapter. Exact roles are reserved as `NOLOGIN`, recover only for the same stamped claim, and reject existing unmanaged roles or claims with a sanitized conflict. The owner passes `USERNAME` and `PASSWORD` as runner secrets and stores both as connection secrets.
