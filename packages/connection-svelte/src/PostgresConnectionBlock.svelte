<script lang="ts">
  import { onMount } from 'svelte';
  import type { Wire } from '@ezenki/deploy-commander-installer-interface';
  import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
  import type {
    PostgresConnectionBlockData,
    PostgresConnectionOptions,
  } from '@ezenki/deploy-commander-postgres-connection-core';
  import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';
  let {
    wire,
    resourceId,
    settings,
    data,
    onDataChange,
  }: {
    wire: Wire;
    resourceId?: string;
    settings?: PostgresConnectionOptions['settings'];
    data: PostgresConnectionBlockData;
    onDataChange(next: PostgresConnectionBlockData): void;
  } = $props();
  let state = $state<ConnectionSelectionState>({
    resources: [],
    resourceId: undefined,
    connections: [],
    selected: [],
    connectionIds: [],
    canAdd: false,
    loading: true,
    status: { kind: 'loading' },
  });
  let controller = createPostgresConnectionBlockController((next) => (state = next));
  $effect(() => controller.configure({ wire, resourceId, settings, data, onDataChange }));
  onMount(() => () => controller.dispose());
</script>

<section class="dcmsdk-section" aria-label="PostgreSQL connection">
  <label class="dcmsdk-field"
    ><span class="dcmsdk-label">PostgreSQL resource</span><select
      class="dcmsdk-input"
      bind:value={state.resourceId}
      disabled={state.loading || !!resourceId}
      onchange={(event) => controller.chooseResource(event.currentTarget.value)}
      ><option value="">Select a PostgreSQL resource</option
      >{#each state.resources as resource (resource.id)}<option value={resource.id}
          >{resource.name}</option
        >{/each}</select
    ></label
  >
  <label class="dcmsdk-field"
    ><span class="dcmsdk-label">Connection</span><select
      class="dcmsdk-input"
      value={state.connectionIds[0] ?? ''}
      disabled={state.loading}
      onchange={(event) =>
        event.currentTarget.value
          ? controller.select(event.currentTarget.value)
          : state.connectionIds[0] && controller.remove(state.connectionIds[0])}
      ><option value="">Select a connection</option
      >{#each state.connections as connection (connection.id)}<option value={connection.id}
          >{connection.id}</option
        >{/each}</select
    ></label
  >
  <button
    class="dcmsdk-button"
    type="button"
    disabled={state.loading || !state.resourceId || !state.canAdd}
    onclick={() => void controller.create()}>Create PostgreSQL connection</button
  >
  {#if state.connectionIds[0]}<button
      class="dcmsdk-button"
      type="button"
      onclick={() => controller.remove(state.connectionIds[0])}>Remove</button
    >{/if}
  {#if state.status.kind === 'error'}<p role="alert">Unable to load PostgreSQL connections.</p>{/if}
</section>
