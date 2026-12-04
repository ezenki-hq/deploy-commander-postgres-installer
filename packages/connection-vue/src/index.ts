import { defineComponent, h, onBeforeUnmount, watch, ref } from 'vue';
import type { PropType } from 'vue';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
} from '@ezenki/deploy-commander-postgres-connection-core';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';
export type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresConnectionSettings,
} from '@ezenki/deploy-commander-postgres-connection-core';
export const PostgresConnectionBlock = defineComponent({
  name: 'PostgresConnectionBlock',
  props: {
    wire: { type: Object as PropType<Wire>, required: true },
    resourceId: String,
    settings: Object as PropType<PostgresConnectionOptions['settings']>,
    data: { type: Object as PropType<PostgresConnectionBlockData>, required: true },
  },
  emits: ['dataChange'],
  setup(props, { emit }) {
    const state = ref<ConnectionSelectionState>({
      resources: [],
      resourceId: undefined,
      connections: [],
      selected: [],
      connectionIds: [],
      canAdd: false,
      loading: true,
      status: { kind: 'loading' },
    });
    const controller = createPostgresConnectionBlockController((next) => (state.value = next));
    const configure = () =>
      controller.configure({
        wire: props.wire,
        resourceId: props.resourceId,
        settings: props.settings,
        data: props.data,
        onDataChange: (next) => emit('dataChange', next),
      });
    watch(() => [props.wire, props.resourceId, props.settings, props.data], configure, {
      deep: true,
      immediate: true,
    });
    onBeforeUnmount(() => controller.dispose());
    return () =>
      h('section', { class: 'dcmsdk-section', 'aria-label': 'PostgreSQL connection' }, [
        h('label', { class: 'dcmsdk-field' }, [
          h('span', { class: 'dcmsdk-label' }, 'PostgreSQL resource'),
          h(
            'select',
            {
              class: 'dcmsdk-input',
              value: state.value.resourceId ?? '',
              disabled: state.value.loading || !!props.resourceId,
              onChange: (e: Event) =>
                controller.chooseResource((e.target as HTMLSelectElement).value),
            },
            [
              ...(!state.value.resourceId
                ? [h('option', { value: '' }, 'Select a PostgreSQL resource')]
                : []),
              ...state.value.resources.map((row) => h('option', { value: row.id }, row.name)),
            ],
          ),
        ]),
        h('label', { class: 'dcmsdk-field' }, [
          h('span', { class: 'dcmsdk-label' }, 'Connection'),
          h(
            'select',
            {
              class: 'dcmsdk-input',
              value: state.value.connectionIds[0] ?? '',
              disabled: state.value.loading,
              onChange: (e: Event) => {
                const id = (e.target as HTMLSelectElement).value;
                if (id) controller.select(id);
                else if (state.value.connectionIds[0])
                  controller.remove(state.value.connectionIds[0]);
              },
            },
            [
              h('option', { value: '' }, 'Select a connection'),
              ...state.value.connections.map((row) => h('option', { value: row.id }, row.id)),
            ],
          ),
        ]),
        h(
          'button',
          {
            class: 'dcmsdk-button',
            type: 'button',
            disabled: state.value.loading || !state.value.resourceId || !state.value.canAdd,
            onClick: () => void controller.create(),
          },
          'Create PostgreSQL connection',
        ),
        state.value.connectionIds[0]
          ? h(
              'button',
              {
                class: 'dcmsdk-button',
                type: 'button',
                onClick: () => controller.remove(state.value.connectionIds[0]),
              },
              'Remove',
            )
          : null,
        state.value.status.kind === 'error'
          ? h('p', { role: 'alert' }, 'Unable to load PostgreSQL connections.')
          : null,
      ]);
  },
});
