import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionBlockController,
  PostgresDatabaseRequest,
  PostgresConnectionOptions,
} from '@ezenki/deploy-commander-postgres-connection-core';
import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';

export type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresConnectionSettings,
  PostgresDatabaseRequest,
} from '@ezenki/deploy-commander-postgres-connection-core';
export type PostgresConnectionBlockProps = PostgresConnectionOptions & {
  request?: 'prompt' | PostgresDatabaseRequest;
  wire: Wire;
  data: PostgresConnectionBlockData;
  onDataChange(next: PostgresConnectionBlockData): void;
};

export function PostgresConnectionBlock(props: PostgresConnectionBlockProps): ReactElement {
  const [promptOpen, setPromptOpen] = useState(false);
  const [draft, setDraft] = useState({ database: '', username: '' });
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
  const promptContext = useRef<{ wire: Wire; pin?: string; resourceId?: string } | null>(null);
  const promptMode = props.request === 'prompt';
  const managerRequest = typeof props.request === 'object' ? props.request : undefined;
  const settings = promptMode
    ? undefined
    : managerRequest
      ? { mode: 'simple' as const, ...managerRequest }
      : props.settings;
  useEffect(() => {
    const instance = createPostgresConnectionBlockController(setState);
    controller.current = instance;
    return () => {
      instance.dispose();
      controller.current = null;
    };
  }, []);
  useEffect(() => {
    controller.current?.configure({
      ...props,
      settings,
      data: props.data,
      onDataChange: props.onDataChange,
    });
  }, [
    props.wire,
    props.resourceId,
    props.request,
    props.settings,
    props.data.connectionIds.join('\0'),
    props.onDataChange,
  ]);
  useEffect(() => {
    promptContext.current = null;
    setPromptOpen(false);
    setDraft({ database: '', username: '' });
  }, [props.wire, props.resourceId, props.request, state.resourceId]);
  const startCreate = () => {
    if (promptMode) {
      promptContext.current = {
        wire: props.wire,
        pin: props.resourceId,
        resourceId: state.resourceId,
      };
      setPromptOpen(true);
      return;
    }
    void controller.current?.create(managerRequest);
  };
  const submitPrompt = () => {
    const context = promptContext.current;
    if (
      !context ||
      context.wire !== props.wire ||
      context.pin !== props.resourceId ||
      context.resourceId !== state.resourceId ||
      !draft.database.trim()
    )
      return;
    const request: PostgresDatabaseRequest = {
      database: draft.database.trim(),
      ...(draft.username.trim() ? { username: draft.username } : {}),
    };
    promptContext.current = null;
    setPromptOpen(false);
    setDraft({ database: '', username: '' });
    void controller.current?.create(request);
  };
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
          disabled={pending || promptOpen || !state.resourceId || !state.canAdd}
          onClick={startCreate}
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
      {promptOpen && (
        <div className="dcmsdk-section" role="dialog" aria-label="Request PostgreSQL connection">
          <label className="dcmsdk-field">
            <span className="dcmsdk-label">Database</span>
            <input
              className="dcmsdk-input"
              value={draft.database}
              onChange={(event) => setDraft({ ...draft, database: event.currentTarget.value })}
            />
          </label>
          <label className="dcmsdk-field">
            <span className="dcmsdk-label">Username (optional)</span>
            <input
              className="dcmsdk-input"
              value={draft.username}
              onChange={(event) => setDraft({ ...draft, username: event.currentTarget.value })}
            />
          </label>
          <div className="dcmsdk-actions">
            <button
              className="dcmsdk-button"
              type="button"
              onClick={() => {
                promptContext.current = null;
                setPromptOpen(false);
                setDraft({ database: '', username: '' });
              }}
            >
              Cancel
            </button>
            <button
              className="dcmsdk-button dcmsdk-button-primary"
              type="button"
              disabled={!draft.database.trim()}
              onClick={submitPrompt}
            >
              Continue
            </button>
          </div>
        </div>
      )}
      {state.status.kind === 'error' && (
        <p role="alert">{state.notice ?? 'Unable to load PostgreSQL connections.'}</p>
      )}
    </section>
  );
}
