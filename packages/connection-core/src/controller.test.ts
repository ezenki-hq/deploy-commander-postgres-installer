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

it('ignores a child result after settings replace its controller context', async () => {
  let resolveChild!: (value: unknown) => void;
  const childClose = new Promise<unknown>((resolve) => {
    resolveChild = resolve;
  });
  let created = false;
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
  const connection = {
    id: 'conn-1',
    manager: 'consumer',
    resource: 'pg-1',
    external: false,
    created_at: 'now',
    updated_at: 'now',
    labels: {},
  };
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getConnections')
        return {
          ok: true,
          result: {
            items: created ? [connection] : [],
            limit: 50,
            offset: 0,
            total: created ? 1 : 0,
          },
        };
      return { ok: false, error: new Error('unexpected') };
    }),
    startInterface: vi.fn(async () => ({ wire: {} as Wire, close: childClose })),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  const onStateChange = vi.fn();
  const firstChange = vi.fn();
  const replacementChange = vi.fn();
  const controller = createPostgresConnectionBlockController(onStateChange);
  controller.configure({
    wire,
    settings: { mode: 'simple', database: 'orders' },
    data: { connectionIds: [] },
    onDataChange: firstChange,
  });
  await vi.waitFor(() =>
    expect(onStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ resourceId: 'pg-1', loading: false }),
    ),
  );
  const creating = controller.create();
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  controller.configure({
    wire,
    settings: { mode: 'simple', database: 'ledger' },
    data: { connectionIds: [] },
    onDataChange: replacementChange,
  });
  await vi.waitFor(() =>
    expect(onStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ loading: false })),
  );
  created = true;
  resolveChild({
    ok: true,
    result: { kind: 'created', resourceId: 'pg-1', connectionId: 'conn-1' },
  });
  await creating;
  expect(firstChange).not.toHaveBeenCalled();
  expect(replacementChange).not.toHaveBeenCalled();
  controller.dispose();
});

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
