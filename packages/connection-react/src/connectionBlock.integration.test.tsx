// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { STATUS_DONE, STATUS_QUEUED } from '@ezenki/deploy-commander-installer-interface';
import type { RPC, Wire } from '@ezenki/deploy-commander-installer-interface';
import App from '../../../postgres-interface/src/app/App.js';
import type { InterfaceClient } from '../../../postgres-interface/src/platform/interfaceClient.js';
import { createPostgresConnection } from '../../../postgres-interface/src/workflows/createConnection.js';
import { fakeCaller } from '../../../postgres-interface/src/test/fakes.js';
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';

afterEach(cleanup);

const ownerResource: RPC.ResourceItem = {
  id: 'pg-1',
  manager: 'owner',
  agent: 'agent',
  type: 'postgres',
  name: 'postgres',
  external: false,
  created_at: 'now',
  updated_at: 'now',
};

function makeIntegratedWire() {
  let created: RPC.ConnectionItem | undefined;
  let createdMetadata: Record<string, unknown> | undefined;
  const runOptions: unknown[] = [];
  const listeners = new Set<(event: any) => void>();
  const events = {
    subscribe(listener: (event: any) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const publish = (event: any) => {
    for (const listener of listeners) listener(event);
  };
  let completeChild!: (value: any) => void;
  const childClose = new Promise<any>((resolve) => {
    completeChild = resolve;
  });

  const ownerCaller = fakeCaller({
    getManager: vi.fn().mockResolvedValue('owner'),
    getCallingManager: vi.fn().mockResolvedValue('consumer'),
    getMetadata: vi.fn().mockResolvedValue({}),
    getResource: vi.fn().mockResolvedValue({
      resource: ownerResource,
      config: {
        id: 'pg-1',
        manager: 'owner',
        agent: 'agent',
        resource_type: 'postgres',
        name: 'postgres',
        metadata: { engine: 'postgres', version: '15', secret_keys: ['USERNAME', 'PASSWORD'] },
      },
    }),
    getSecretKeys: vi.fn().mockResolvedValue([{ key: 'USERNAME' }, { key: 'PASSWORD' }]),
    getConnections: vi.fn(async () => ({
      items: created ? [created] : [],
      limit: 50,
      offset: 0,
      total: created ? 1 : 0,
    })),
    getConnection: vi.fn(async (id: string) => ({
      connection: created!,
      config: { id, manager: 'consumer', resource: 'pg-1', metadata: createdMetadata },
    })),
    start: vi.fn(async (options: any) => {
      runOptions.push(options);
      const planned = options.metadata.connections.create[0];
      created = {
        id: 'connection-created',
        manager: planned.manager,
        resource: planned.resource.id,
        external: false,
        created_at: 'now',
        updated_at: 'now',
        labels: planned.labels,
      };
      createdMetadata = planned.metadata;
      queueMicrotask(() => {
        publish({
          type: 'event',
          eventType: 'run-start',
          data: { id: 'run-1', action: 'create-connection', note: options.note, manager: 'owner' },
        });
        publish({
          type: 'event',
          eventType: 'run-update',
          data: {
            type: 'event',
            payload: { run_id: 'run-1', status: STATUS_DONE, phase: 'finished', seq: 2 },
          },
        });
      });
      return { id: 'run-1', queued_at: 'now', status: STATUS_QUEUED };
    }),
    getRun: vi.fn().mockResolvedValue({ run: { id: 'run-1', status: STATUS_DONE }, config: {} }),
  });

  let ownerView: ReturnType<typeof render> | undefined;
  const ownerWire = {
    close: vi.fn((result: any) => completeChild(result)),
  } as unknown as Wire;
  const ownerClient = {
    caller: ownerCaller,
    wire: ownerWire,
    events,
    dispose: vi.fn(),
  } as unknown as InterfaceClient;
  const consumerWire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [ownerResource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getResource')
        return { ok: false, error: new Error('private getResource is forbidden') };
      if (request === 'getConnections')
        return {
          ok: true,
          result: { items: created ? [created] : [], limit: 50, offset: 0, total: created ? 1 : 0 },
        };
      return { ok: false, error: new Error('Unexpected consumer RPC') };
    }),
    startInterface: vi.fn(async (call: any) => {
      vi.mocked(ownerCaller.getMetadata).mockResolvedValue(call.metadata);
      const container = document.createElement('div');
      document.body.append(container);
      ownerView = render(
        <App
          client={ownerClient}
          services={
            {
              createConnection: createPostgresConnection,
              deleteConnection: vi.fn(),
              install: vi.fn(),
              teardown: vi.fn(),
            } as any
          }
        />,
        { container },
      );
      return { wire: {} as Wire, close: childClose };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  return { consumerWire, ownerCaller, ownerWire, runOptions, ownerView: () => ownerView };
}

it('round-trips an exact-login request through React, the owner App, approval, runner secrets, and caller verification', async () => {
  const integrated = makeIntegratedWire();
  const onDataChange = vi.fn();
  render(
    <PostgresConnectionBlock
      wire={integrated.consumerWire}
      data={{ connectionIds: [] }}
      settings={{ mode: 'simple', database: 'orders', username: 'orders_app' }}
      onDataChange={onDataChange}
    />,
  );
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  expect(
    await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
  ).toBeTruthy();
  expect(screen.getByText('orders_app')).toBeTruthy();
  await fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() =>
    expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-created'] }),
  );
  expect(integrated.ownerCaller.start).toHaveBeenCalledOnce();
  const options = integrated.runOptions[0] as any;
  expect(options.secrets).toMatchObject({ USERNAME: 'orders_app', PASSWORD: expect.any(String) });
  expect(JSON.stringify(options.metadata)).not.toContain('orders_app');
  expect(options.metadata.connections.create[0].metadata.login_fingerprint).toMatch(
    /^[0-9a-f]{64}$/,
  );
  expect(integrated.ownerWire.close).toHaveBeenCalledWith({
    manager: 'owner',
    ok: true,
    result: {
      connection: expect.objectContaining({ id: 'connection-created', resource: 'pg-1' }),
    },
  });
  expect(integrated.consumerWire.startInterface).toHaveBeenCalledWith({
    manager: 'owner',
    metadata: {
      action: 'create-connection',
      resource: 'pg-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
      username: 'orders_app',
    },
  });
  expect(
    vi
      .mocked(integrated.consumerWire.sendRPC)
      .mock.calls.some(([call]) => call.request === 'getResource'),
  ).toBe(false);
  integrated.ownerView()?.unmount();
});

it('uses the legacy owner approval request and returns no selection when the owner cancels', async () => {
  const integrated = makeIntegratedWire();
  const onDataChange = vi.fn();
  render(
    <PostgresConnectionBlock
      wire={integrated.consumerWire}
      data={{ connectionIds: [] }}
      onDataChange={onDataChange}
    />,
  );
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  expect(
    await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
  ).toBeTruthy();
  const request = vi.mocked(integrated.consumerWire.startInterface).mock.calls[0][0];
  expect(request).toMatchObject({
    metadata: { action: 'create-connection', resource: 'pg-1' },
  });
  await fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
  await waitFor(() =>
    expect(integrated.ownerWire.close).toHaveBeenCalledWith({
      manager: 'owner',
      ok: false,
      error: { message: 'PostgreSQL connection approval was rejected', status: 499 },
    }),
  );
  expect(onDataChange).not.toHaveBeenCalled();
  expect(integrated.ownerCaller.start).not.toHaveBeenCalled();
  integrated.ownerView()?.unmount();
});

it('collects a database in the block prompt and lets PostgreSQL generate the login', async () => {
  const integrated = makeIntegratedWire();
  const onDataChange = vi.fn();
  render(
    <PostgresConnectionBlock
      wire={integrated.consumerWire}
      request="prompt"
      data={{ connectionIds: [] }}
      onDataChange={onDataChange}
    />,
  );
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  fireEvent.change(await screen.findByLabelText('Database'), { target: { value: 'orders' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  expect(
    await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
  ).toBeTruthy();
  await fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

  await waitFor(() =>
    expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-created'] }),
  );
  expect(integrated.consumerWire.startInterface).toHaveBeenCalledExactlyOnceWith({
    manager: 'owner',
    metadata: {
      action: 'create-connection',
      resource: 'pg-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
    },
  });
  expect((integrated.runOptions[0] as any).secrets.USERNAME).toMatch(/^dc_user_[0-9a-f]{32}$/);
  integrated.ownerView()?.unmount();
});

it.each([
  ['generated login', '', /^dc_user_[0-9a-f]{32}$/],
  ['operator-selected login', 'orders_app', 'orders_app'],
])('lets PostgreSQL configure the database and %s', async (_label, username, expectedUsername) => {
  const integrated = makeIntegratedWire();
  const onDataChange = vi.fn();
  render(
    <PostgresConnectionBlock
      wire={integrated.consumerWire}
      data={{ connectionIds: [] }}
      onDataChange={onDataChange}
    />,
  );
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  expect(
    await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
  ).toBeTruthy();
  fireEvent.change(await screen.findByLabelText('New database name'), {
    target: { value: 'orders' },
  });
  if (username)
    fireEvent.change(screen.getByLabelText('PostgreSQL username (optional)'), {
      target: { value: username },
    });
  await fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

  await waitFor(() =>
    expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-created'] }),
  );
  expect(integrated.consumerWire.startInterface).toHaveBeenCalledExactlyOnceWith({
    manager: 'owner',
    metadata: { action: 'create-connection', resource: 'pg-1' },
  });
  expect((integrated.runOptions[0] as any).secrets.USERNAME).toMatch(expectedUsername);
  expect(integrated.ownerWire.close).toHaveBeenCalledWith({
    manager: 'owner',
    ok: true,
    result: {
      connection: expect.objectContaining({ id: 'connection-created', resource: 'pg-1' }),
    },
  });
  integrated.ownerView()?.unmount();
});

it.each([
  ['unpinned', undefined],
  ['pinned', 'pg-1'],
])(
  'round-trips a fixed database with an owner-generated login (%s)',
  async (_label, resourceId) => {
    const integrated = makeIntegratedWire();
    const onDataChange = vi.fn();
    render(
      <PostgresConnectionBlock
        wire={integrated.consumerWire}
        resourceId={resourceId}
        data={{ connectionIds: [] }}
        settings={{ mode: 'simple', database: 'orders' }}
        onDataChange={onDataChange}
      />,
    );
    await screen.findByRole('option', { name: 'postgres' });
    fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
    expect(
      await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
    ).toBeTruthy();
    expect(screen.getByText('create database orders')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(integrated.consumerWire.startInterface).toHaveBeenCalledExactlyOnceWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
      },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-created'] }),
    );
    const options = integrated.runOptions[0] as any;
    expect(options.secrets.USERNAME).toMatch(/^dc_user_[0-9a-f]{32}$/);
    expect(options.secrets.PASSWORD).toBeTypeOf('string');
    expect(options.metadata.connections.create[0].metadata).not.toHaveProperty('login_fingerprint');
    expect(integrated.consumerWire.startInterface).toHaveBeenCalledExactlyOnceWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
      },
    });
    expect(integrated.ownerWire.close).toHaveBeenCalledWith({
      manager: 'owner',
      ok: true,
      result: {
        connection: expect.objectContaining({ id: 'connection-created', resource: 'pg-1' }),
      },
    });
    expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-created'] });
    expect(
      vi
        .mocked(integrated.consumerWire.sendRPC)
        .mock.calls.filter(([call]) => call.request === 'getResource'),
    ).toEqual([]);
    integrated.ownerView()?.unmount();
  },
);
