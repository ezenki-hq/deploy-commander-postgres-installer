import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionBlockController,
  PostgresConnectionOptions,
} from '@ezenki/deploy-commander-postgres-connection-core';
import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';

export type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresConnectionSettings,
} from '@ezenki/deploy-commander-postgres-connection-core';
export type PostgresConnectionBlockProps = PostgresConnectionOptions & {
  wire: Wire;
  data: PostgresConnectionBlockData;
  onDataChange(next: PostgresConnectionBlockData): void;
};

export function PostgresConnectionBlock(props: PostgresConnectionBlockProps): ReactElement {
  const [state, setState] = useState<ConnectionSelectionState>({
    resources: [],
    resourceId: undefined,
    connections: [],
    selected: [],
    connectionIds: [],
    canAdd: false,
    loading: true,
    status: { kind: 'loading' },
  });
  const controller = useRef<PostgresConnectionBlockController | null>(null);
  useEffect(() => {
    const instance = createPostgresConnectionBlockController(setState);
    controller.current = instance;
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, []);
  useEffect(() => {
    controller.current?.configure({ ...props, data: props.data, onDataChange: props.onDataChange });
  }, [
    props.wire,
    props.resourceId,
    props.settings,
    props.data.connectionIds.join('\0'),
    props.onDataChange,
  ]);
  const pending = state.status.kind === 'pending' || state.loading;
  return (
    <section className="dcmsdk-section" aria-label="PostgreSQL connection">
      <label className="dcmsdk-field">
        <span className="dcmsdk-label">PostgreSQL resource</span>
        <select
          className="dcmsdk-input"
          disabled={pending || !!props.resourceId}
          value={state.resourceId ?? ''}
          onChange={(event) => controller.current?.chooseResource(event.currentTarget.value)}
        >
          {!state.resourceId && <option value="">Select a PostgreSQL resource</option>}
          {state.resources.map((resource) => (
            <option key={resource.id} value={resource.id}>
              {resource.name}
            </option>
          ))}
        </select>
      </label>
      <label className="dcmsdk-field">
        <span className="dcmsdk-label">Connection</span>
        <select
          className="dcmsdk-input"
          disabled={pending || !state.connections.length}
          value={state.connectionIds[0] ?? ''}
          onChange={(event) =>
            event.currentTarget.value
              ? controller.current?.select(event.currentTarget.value)
              : state.connectionIds[0] && controller.current?.remove(state.connectionIds[0])
          }
        >
          <option value="">Select a connection</option>
          {state.connections.map((connection) => (
            <option key={connection.id} value={connection.id}>
              {connection.id}
            </option>
          ))}
        </select>
      </label>
      <div className="dcmsdk-actions">
        <button
          className="dcmsdk-button dcmsdk-button-primary"
          type="button"
          disabled={pending || !state.resourceId || !state.canAdd}
          onClick={() => void controller.current?.create()}
        >
          Create PostgreSQL connection
        </button>
        {state.connectionIds[0] && (
          <button
            className="dcmsdk-button"
            type="button"
            disabled={pending}
            onClick={() => controller.current?.remove(state.connectionIds[0])}
          >
            Remove
          </button>
        )}
      </div>
      {state.status.kind === 'error' && (
        <p role="alert">{state.notice ?? 'Unable to load PostgreSQL connections.'}</p>
      )}
    </section>
  );
}
