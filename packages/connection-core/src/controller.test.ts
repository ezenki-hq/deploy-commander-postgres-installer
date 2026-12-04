import { expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionBlockController } from './index.js';

it('loads resources, accepts controlled data updates, and disposes without deleting owner data', async () => {
  const resource = {
    id: 'pg-1',
    manager: 'owner',
    agent: 'agent',
    type: 'postgres',
    name: 'postgres',
    external: false,
    created_at: 'now',
    updated_at: 'now',
  };
  const calls: string[] = [];
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      calls.push(request);
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getConnections')
        return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
      return { ok: false, error: new Error('unexpected') };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    startInterface: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  const onStateChange = vi.fn();
  const onDataChange = vi.fn();
  const controller = createPostgresConnectionBlockController(onStateChange);
  controller.configure({ wire, data: { connectionIds: [] }, onDataChange });
  await vi.waitFor(() =>
    expect(onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-1', loading: false }),
    ),
  );
  expect(calls).toContain('getResources');
  expect(controller.select).toBeTypeOf('function');
  controller.dispose();
  expect(onDataChange).not.toHaveBeenCalled();
});

function setupPicker() {
  const resources = ['pg-1', 'pg-2'].map((id) => ({
    id,
    manager: 'owner',
    agent: 'agent',
    type: 'postgres',
    name: 'postgres',
    external: false,
    created_at: 'now',
    updated_at: 'now',
  }));
  const connections: Array<{
    id: string;
    resource: string;
    manager: string;
    external: boolean;
    labels: Record<string, string>;
  }> = [];
  const list = (items: unknown[]) => ({
    ok: true,
    result: { items, limit: 50, offset: 0, total: items.length },
  });
  const getResources = vi.fn(async () => list(resources));
  const getConnections = vi.fn(async () => list(connections));
  const startInterface = vi.fn(async (): Promise<{ close: Promise<unknown> }> => ({
    close: Promise.resolve({ ok: false, error: { status: 499, message: 'cancelled' } }),
  }));
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources') return getResources();
      if (request === 'getConnections') return getConnections();
      throw new Error(`Unexpected request: ${request}`);
    }),
    startInterface,
  } as unknown as Wire;
  const onStateChange = vi.fn();
  const onDataChange = vi.fn();
  const configuration = { wire, data: { connectionIds: [] }, onDataChange };
  const controller = createPostgresConnectionBlockController(onStateChange);
  async function chooseSecond(settings?: { mode: 'simple'; database: string }) {
    controller.configure({ ...configuration, settings });
    await vi.waitFor(() =>
      expect(onStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ resourceId: 'pg-1', loading: false }),
      ),
    );
    controller.chooseResource('pg-2');
    await vi.waitFor(() =>
      expect(onStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ resourceId: 'pg-2', loading: false }),
      ),
    );
  }
  return {
    controller,
    configuration,
    getResources,
    connections,
    startInterface,
    onStateChange,
    onDataChange,
    chooseSecond,
    resourcePage: list(resources),
  };
}

it('keeps the chosen resource when fixed settings are added, edited, or removed', async () => {
  const picker = setupPicker();
  await picker.chooseSecond();
  const settings = { mode: 'simple' as const, database: 'orders', username: 'orders_app' };
  const expectSecond = () =>
    expect(picker.onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-2', loading: false }),
    );
  picker.controller.configure({ ...picker.configuration, settings });
  expectSecond();
  picker.controller.configure({
    ...picker.configuration,
    settings: { ...settings, database: 'ledger', username: 'ledger_app' },
  });
  expectSecond();
  expect(picker.getResources).toHaveBeenCalledTimes(1);
  await picker.controller.create();
  expect(picker.startInterface).toHaveBeenLastCalledWith({
    manager: 'owner',
    metadata: {
      action: 'create-connection',
      resource: 'pg-2',
      scope: 'database',
      operation: 'create',
      database: 'ledger',
      username: 'ledger_app',
    },
  });

  picker.controller.configure(picker.configuration);
  expectSecond();
  await picker.controller.create();
  expect(picker.startInterface).toHaveBeenLastCalledWith({
    manager: 'owner',
    metadata: { action: 'create-connection', resource: 'pg-2' },
  });
  picker.controller.dispose();
});

it.each(['settings', 'wire', 'pin'] as const)(
  'ignores a valid late result after the %s change',
  async (change) => {
    const picker = setupPicker();
    await picker.chooseSecond();
    const child = Promise.withResolvers<unknown>();
    picker.startInterface.mockResolvedValueOnce({ close: child.promise });
    const creating = picker.controller.create();
    await vi.waitFor(() => expect(picker.startInterface).toHaveBeenCalledOnce());

    const onDataChange = vi.fn();
    const replacement = { ...picker.configuration, onDataChange };
    picker.controller.configure(
      change === 'settings'
        ? { ...replacement, settings: { mode: 'simple', database: 'ledger' } }
        : change === 'wire'
          ? { ...replacement, wire: setupPicker().configuration.wire }
          : { ...replacement, resourceId: 'pg-1' },
    );
    if (change === 'settings') {
      expect(picker.onStateChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          resourceId: 'pg-2',
          loading: true,
          status: { kind: 'pending', label: 'Create connection' },
        }),
      );
    } else {
      await vi.waitFor(() =>
        expect(picker.onStateChange).toHaveBeenLastCalledWith(
          expect.objectContaining({ resourceId: 'pg-1', loading: false }),
        ),
      );
    }
    picker.connections.push({
      id: 'late',
      resource: 'pg-2',
      manager: 'consumer',
      external: false,
      labels: {},
    });
    child.resolve({ ok: true, result: { connection: { id: 'late', resource: 'pg-2' } } });
    await creating;
    expect(picker.onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        resourceId: change === 'settings' ? 'pg-2' : 'pg-1',
        loading: false,
        connections: [],
        connectionIds: [],
      }),
    );
    expect(picker.onDataChange).not.toHaveBeenCalled();
    expect(onDataChange).not.toHaveBeenCalled();
    picker.controller.dispose();
  },
);

it('allows a replacement picker to create while the previous picker request is unresolved', async () => {
  const previous = setupPicker();
  await previous.chooseSecond();
  const child = Promise.withResolvers<unknown>();
  previous.startInterface.mockResolvedValueOnce({ close: child.promise });
  const creatingPrevious = previous.controller.create({ database: 'old_request' });
  await vi.waitFor(() => expect(previous.startInterface).toHaveBeenCalledOnce());

  const replacement = setupPicker();
  previous.controller.configure(replacement.configuration);
  await vi.waitFor(() =>
    expect(previous.onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-1', loading: false, canAdd: true }),
    ),
  );
  await previous.controller.create({ database: 'new_request' });
  expect(replacement.startInterface).toHaveBeenCalledWith({
    manager: 'owner',
    metadata: {
      action: 'create-connection',
      resource: 'pg-1',
      scope: 'database',
      operation: 'create',
      database: 'new_request',
    },
  });

  child.resolve({ ok: false, error: { status: 499, message: 'cancelled' } });
  await creatingPrevious;
  previous.controller.dispose();
});

it.each(['during the pending notification', 'during resource discovery'])(
  'snapshots per-create values and ignores an error after a settings change %s',
  async (phase) => {
    const picker = setupPicker();
    await picker.chooseSecond({ mode: 'simple', database: 'configured' });
    const discovery = Promise.withResolvers<typeof picker.resourcePage>();
    picker.getResources.mockReturnValueOnce(discovery.promise);
    const request = { database: 'orders', username: 'orders_app', labels: { team: 'old' } };
    picker.startInterface.mockResolvedValueOnce({
      close: Promise.resolve({ ok: false, error: { status: 400, message: 'old failure' } }),
    });
    const updateSettings = () =>
      picker.controller.configure({
        ...picker.configuration,
        settings: { mode: 'simple', database: 'ledger' },
      });
    if (phase === 'during the pending notification') {
      picker.onStateChange.mockImplementationOnce(updateSettings);
    }
    const creating = picker.controller.create(request);
    request.database = 'mutated';
    request.username = 'mutated';
    request.labels.team = 'mutated';
    if (phase === 'during resource discovery') updateSettings();
    discovery.resolve(picker.resourcePage);
    await creating;
    expect(picker.startInterface).toHaveBeenLastCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-2',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
        labels: { team: 'old' },
      },
    });
    expect(picker.onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-2', status: { kind: 'idle' }, loading: false }),
    );
    picker.controller.dispose();
  },
);

it('does not restore a caller connection from an ineligible pinned resource', async () => {
  const invalidResource = {
    id: 'pg-invalid',
    manager: 'owner',
    agent: 'agent',
    type: 'postgres',
    name: 'postgres',
    external: true,
    created_at: 'now',
    updated_at: 'now',
  };
  const connection = {
    id: 'conn-1',
    manager: 'consumer',
    resource: 'pg-invalid',
    external: false,
    created_at: 'now',
    updated_at: 'now',
    labels: {},
  };
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return {
          ok: true,
          result: { items: [invalidResource], limit: 50, offset: 0, total: 1 },
        };
      if (request === 'getConnections')
        return { ok: true, result: { items: [connection], limit: 50, offset: 0, total: 1 } };
      return { ok: false, error: new Error('unexpected') };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    startInterface: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  const onStateChange = vi.fn();
  const onDataChange = vi.fn();
  const controller = createPostgresConnectionBlockController(onStateChange);

  controller.configure({
    wire,
    resourceId: 'pg-invalid',
    data: { connectionIds: [] },
    onDataChange,
  });
  await vi.waitFor(() =>
    expect(onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-invalid', loading: false }),
    ),
  );

  expect(onDataChange).not.toHaveBeenCalled();
  expect(onStateChange).not.toHaveBeenLastCalledWith(
    expect.objectContaining({ connections: [expect.objectContaining({ id: 'conn-1' })] }),
  );
  controller.dispose();
});

it('uses a per-create request once and does not reuse it after cancellation', async () => {
  const resource = {
    id: 'pg-1',
    manager: 'owner',
    agent: 'agent',
    type: 'postgres',
    name: 'postgres',
    external: false,
    created_at: 'now',
    updated_at: 'now',
  };
  const closes: Array<(response: unknown) => void> = [];
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getConnections')
        return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
      return { ok: false, error: new Error('unexpected') };
    }),
    startInterface: vi.fn(async () => ({
      wire: {} as Wire,
      close: new Promise((resolve) => closes.push(resolve)),
    })),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  const controller = createPostgresConnectionBlockController(vi.fn());
  controller.configure({ wire, data: { connectionIds: [] }, onDataChange: vi.fn() });
  await vi.waitFor(() =>
    expect(wire.sendRPC).toHaveBeenCalledWith(
      expect.objectContaining({ request: 'getConnections' }),
    ),
  );

  const first = controller.create({ database: 'orders', username: 'orders_app' });
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  const duplicate = controller.create({ database: 'ignored' });
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  expect(wire.startInterface).toHaveBeenLastCalledWith({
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
  closes[0]({ ok: false, error: { status: 499, message: 'cancelled' } });
  await Promise.all([first, duplicate]);

  const second = controller.create();
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledTimes(2));
  expect(wire.startInterface).toHaveBeenLastCalledWith({
    manager: 'owner',
    metadata: { action: 'create-connection', resource: 'pg-1' },
  });
  closes[1]({ ok: false, error: { status: 499, message: 'cancelled' } });
  await second;
  controller.dispose();
});
