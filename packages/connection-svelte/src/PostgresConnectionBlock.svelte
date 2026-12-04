<script lang="ts">
  import { onMount } from 'svelte';
  import type { Wire } from '@ezenki/deploy-commander-installer-interface';
  import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
  import type {
    PostgresConnectionBlockData,
    PostgresConnectionOptions,
    PostgresDatabaseRequest,
  } from '@ezenki/deploy-commander-postgres-connection-core';
  import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';
  let {
    wire,
    resourceId,
    settings,
    request,
    data,
    onDataChange,
  }: {
    wire: Wire;
    resourceId?: string;
    settings?: PostgresConnectionOptions['settings'];
    request?: 'prompt' | PostgresDatabaseRequest;
    data: PostgresConnectionBlockData;
    onDataChange(next: PostgresConnectionBlockData): void;
  } = $props();
  let selection: ConnectionSelectionState = $state({
    resources: [],
    resourceId: undefined,
    connections: [],
    selected: [],
    connectionIds: [],
    canAdd: false,
    loading: true,
    status: { kind: 'loading' },
  });
  let draft: { database: string; username: string } = $state({ database: '', username: '' });
  let controller = createPostgresConnectionBlockController((next) => (selection = next));
  let previousPromptContext:
    | {
        wire: Wire;
        resourceId?: string;
        request?: 'prompt' | PostgresDatabaseRequest;
        selectedResourceId?: string;
      }
    | undefined;
  const configuredSettings = () =>
    request === 'prompt' ? undefined : request ? { mode: 'simple' as const, ...request } : settings;
  const missingFixedDatabase = () => {
    const database =
      (request && typeof request === 'object' ? request.database : undefined) ??
      (settings?.mode === 'simple' ? settings.database : undefined);
    return request !== 'prompt' && database !== undefined && !database.trim();
  };
  const create = () => {
    if (request === 'prompt') {
      if (!selection.resourceId || !draft.database.trim()) return;
      const databaseRequest: PostgresDatabaseRequest = {
        database: draft.database.trim(),
        ...(draft.username.trim() ? { username: draft.username } : {}),
      };
      draft = { database: '', username: '' };
      void controller.create(databaseRequest);
    } else {
      void controller.create(request && typeof request === 'object' ? request : undefined);
    }
  };
  $effect(() =>
    controller.configure({ wire, resourceId, settings: configuredSettings(), data, onDataChange }),
  );
  $effect(() => {
    const selectedResourceId = selection.resourceId;
    const contextChanged =
      !previousPromptContext ||
      previousPromptContext.wire !== wire ||
      previousPromptContext.resourceId !== resourceId ||
      previousPromptContext.request !== request ||
      previousPromptContext.selectedResourceId !== selectedResourceId;
    if (contextChanged) draft = { database: '', username: '' };
    previousPromptContext = { wire, resourceId, request, selectedResourceId };
  });
  onMount(() => () => controller.dispose());
</script>

<section class="dcmsdk-section" aria-label="PostgreSQL connection">
  <label class="dcmsdk-field"
    ><span class="dcmsdk-label">PostgreSQL resource</span><select
      class="dcmsdk-input"
      bind:value={selection.resourceId}
      disabled={selection.loading || !!resourceId}
      onchange={(event) => controller.chooseResource(event.currentTarget.value)}
      ><option value="">Select a PostgreSQL resource</option
      >{#each selection.resources as resource (resource.id)}<option value={resource.id}
          >{resource.name}</option
        >{/each}</select
    ></label
  >
  <label class="dcmsdk-field"
    ><span class="dcmsdk-label">Connection</span><select
      class="dcmsdk-input"
      value={selection.connectionIds[0] ?? ''}
      disabled={selection.loading}
      onchange={(event) =>
        event.currentTarget.value
          ? controller.select(event.currentTarget.value)
          : selection.connectionIds[0] && controller.remove(selection.connectionIds[0])}
      ><option value="">Select a connection</option
      >{#each selection.connections as connection (connection.id)}<option value={connection.id}
          >{connection.id}</option
        >{/each}</select
    ></label
  >
  {#if request === 'prompt'}
    <label class="dcmsdk-field"
      ><span class="dcmsdk-label">Database</span><input
        class="dcmsdk-input"
        bind:value={draft.database}
      /></label
    >
    <label class="dcmsdk-field"
      ><span class="dcmsdk-label">Username (optional)</span><input
        class="dcmsdk-input"
        bind:value={draft.username}
      /></label
    >
  {/if}
  <button
    class="dcmsdk-button"
    type="button"
    disabled={selection.loading ||
      !selection.resourceId ||
      !selection.canAdd ||
      (request === 'prompt' && !draft.database.trim()) ||
      missingFixedDatabase()}
    onclick={create}>Create PostgreSQL connection</button
  >
  {#if missingFixedDatabase()}<p role="alert">Database is required for a fixed request.</p>{/if}
  {#if selection.connectionIds[0]}<button
      class="dcmsdk-button"
      type="button"
      onclick={() => controller.remove(selection.connectionIds[0])}>Remove</button
    >{/if}
  {#if selection.status.kind === 'error'}<p role="alert">
      Unable to load PostgreSQL connections.
    </p>{/if}
</section>
