import { defineComponent, h, onBeforeUnmount, watch, ref } from 'vue';
import type { PropType } from 'vue';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresDatabaseRequest,
} from '@ezenki/deploy-commander-postgres-connection-core';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';
export type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresConnectionSettings,
  PostgresDatabaseRequest,
} from '@ezenki/deploy-commander-postgres-connection-core';
export const PostgresConnectionBlock = defineComponent({
  name: 'PostgresConnectionBlock',
  props: {
    wire: { type: Object as PropType<Wire>, required: true },
    resourceId: String,
    settings: Object as PropType<PostgresConnectionOptions['settings']>,
    request: [String, Object] as PropType<'prompt' | PostgresDatabaseRequest>,
    data: { type: Object as PropType<PostgresConnectionBlockData>, required: true },
  },
  emits: ['dataChange'],
  setup(props, { emit }) {
    const draft = ref({ database: '', username: '' });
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
    const configuredSettings = () =>
      props.request === 'prompt'
        ? undefined
        : props.request
          ? { mode: 'simple' as const, ...props.request }
          : props.settings;
    const missingFixedDatabase = () => {
      const database =
        (typeof props.request === 'object' ? props.request.database : undefined) ??
        (props.settings?.mode === 'simple' ? props.settings.database : undefined);
      return props.request !== 'prompt' && database !== undefined && !database.trim();
    };
    const configure = () =>
      controller.configure({
        wire: props.wire,
        resourceId: props.resourceId,
        settings: configuredSettings(),
        data: props.data,
        onDataChange: (next) => emit('dataChange', next),
      });
    watch(
      () => [props.wire, props.resourceId, props.settings, props.request, props.data],
      configure,
      {
        deep: true,
        immediate: true,
      },
    );
    watch(
      [() => props.wire, () => props.resourceId, () => props.request, () => state.value.resourceId],
      () => {
        draft.value = { database: '', username: '' };
      },
    );
    const create = () => {
      if (props.request === 'prompt') {
        if (!state.value.resourceId || !draft.value.database.trim()) return;
        const request: PostgresDatabaseRequest = {
          database: draft.value.database.trim(),
          ...(draft.value.username.trim() ? { username: draft.value.username } : {}),
        };
        draft.value = { database: '', username: '' };
        void controller.create(request);
      } else {
        void controller.create(props.request ? props.request : undefined);
      }
    };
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
        ...(props.request === 'prompt'
          ? [
              h('label', { class: 'dcmsdk-field' }, [
                h('span', { class: 'dcmsdk-label' }, 'Database'),
                h('input', {
                  class: 'dcmsdk-input',
                  value: draft.value.database,
                  onInput: (e: Event) =>
                    (draft.value.database = (e.target as HTMLInputElement).value),
                }),
              ]),
              h('label', { class: 'dcmsdk-field' }, [
                h('span', { class: 'dcmsdk-label' }, 'Username (optional)'),
                h('input', {
                  class: 'dcmsdk-input',
                  value: draft.value.username,
                  onInput: (e: Event) =>
                    (draft.value.username = (e.target as HTMLInputElement).value),
                }),
              ]),
            ]
          : []),
        h(
          'button',
          {
            class: 'dcmsdk-button',
            type: 'button',
            disabled:
              state.value.loading ||
              !state.value.resourceId ||
              !state.value.canAdd ||
              (props.request === 'prompt' && !draft.value.database.trim()) ||
              missingFixedDatabase(),
            onClick: create,
          },
          'Create PostgreSQL connection',
        ),
        ...(missingFixedDatabase()
          ? [h('p', { role: 'alert' }, 'Database is required for a fixed request.')]
          : []),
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
