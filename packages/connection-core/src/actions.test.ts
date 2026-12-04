import { describe, expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionActions } from './index.js';

const resource = (id: string, manager: string, type = 'postgres') => ({
  id,
  manager,
  agent: 'agent-1',
  type,
  name: type === 'postgres' ? 'postgres' : type,
  external: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

function recordingWire(
  overrides: Record<string, unknown> = {},
  rows = [
    resource('owner-postgres', 'owner-manager'),
    resource('self-postgres', 'consumer-manager'),
    resource('other', 'other-manager', 'mysql'),
  ],
) {
  const calls: Array<{ request: string; payload: unknown }> = [];
  const wire = {
    sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: unknown }) => {
      calls.push({ request, payload });
      if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
      if (request === 'getResources') {
        const { offset = 0, limit = 50 } = payload as { offset?: number; limit?: number };
        return {
          ok: true,
          result: {
            items: rows.slice(offset, offset + limit),
            limit,
            offset,
            total: rows.length,
          },
        };
      }
      if (request === 'getConnections')
        return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
      if (request === 'getResource') {
        return { ok: false, error: new Error('private getResource is forbidden') };
      }
      return { ok: false, error: new Error(`unexpected ${request}`) };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
    startInterface: vi.fn(async (call: unknown) => ({
      wire: {} as Wire,
      close: Promise.resolve({
        ok: false,
        error: { message: 'approval rejected', status: 499 },
      }),
    })),
  } as unknown as Wire;
  Object.assign(wire, overrides);
  return { wire, calls };
}

function connectionWire(connection: Record<string, unknown>, rows: Record<string, unknown>[]) {
  const calls: Array<{ request: string; payload: any }> = [];
  const wire = {
    sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: unknown }) => {
      calls.push({ request, payload });
      if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
      if (request === 'getConnection')
        return {
          ok: true,
          result: {
            connection,
            config: {
              id: connection.id,
              manager: connection.manager,
              resource: connection.resource,
              external: false,
              created_at: 'now',
              updated_at: 'now',
              metadata: {},
            },
          },
        };
      if (request === 'getResources') {
        const { offset = 0, limit = 50 } = payload as { offset?: number; limit?: number };
        return {
          ok: true,
          result: {
            items: rows.slice(offset, offset + limit),
            limit,
            offset,
            total: rows.length,
          },
        };
      }
      return { ok: false, error: new Error(`unexpected ${request}`) };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
    startInterface: vi.fn(),
  } as unknown as Wire;
  return { wire, calls };
}

describe('createPostgresConnectionActions', () => {
  it('discovers only external-manager PostgreSQL resources and paginates through the SDK', async () => {
    const { wire, calls } = recordingWire();
    const actions = createPostgresConnectionActions(wire);
    await expect(actions.getResources({ filters: { type: 'postgres' } })).resolves.toEqual([
      expect.objectContaining({ id: 'owner-postgres' }),
    ]);
    expect(calls.filter((call) => call.request === 'getResources')[0].payload).toMatchObject({
      type: 'postgres',
      offset: 0,
    });
  });

  it('validates a pinned resource from the authorized listing and rejects self-owned resources', async () => {
    const { wire, calls } = recordingWire();
    const pinned = createPostgresConnectionActions(wire, { resourceId: 'owner-postgres' });
    await expect(pinned.getResources({ resourceId: 'owner-postgres' })).resolves.toHaveLength(1);
    expect(calls.filter((call) => call.request === 'getResource')).toEqual([]);
    await expect(
      createPostgresConnectionActions(wire, { resourceId: 'self-postgres' }).getResources({
        resourceId: 'self-postgres',
      }),
    ).resolves.toEqual([]);
    await expect(
      createPostgresConnectionActions(wire, { resourceId: 'other' }).getResources({
        resourceId: 'other',
      }),
    ).resolves.toEqual([]);
  });

  it('finds an eligible pinned resource on the second listing page', async () => {
    const rows = Array.from({ length: 50 }, (_, index) =>
      resource(`resource-${index}`, 'consumer-manager'),
    );
    rows.push(resource('pg-page-two', 'owner-manager'));
    const { wire, calls } = recordingWire({}, rows);
    const actions = createPostgresConnectionActions(wire, { resourceId: 'pg-page-two' });

    await expect(actions.getResources({ resourceId: 'pg-page-two' })).resolves.toEqual([
      expect.objectContaining({ id: 'pg-page-two', manager: 'owner-manager' }),
    ]);
    expect(
      calls.filter((call) => call.request === 'getResources').map((call) => call.payload),
    ).toEqual([
      expect.objectContaining({ offset: 0, type: 'postgres' }),
      expect.objectContaining({ offset: 50, type: 'postgres' }),
    ]);
    expect(calls.filter((call) => call.request === 'getResource')).toEqual([]);

    await expect(actions.requestConnection('pg-page-two')).resolves.toEqual({ kind: 'cancelled' });
    expect(wire.startInterface).toHaveBeenCalledWith({
      manager: 'owner-manager',
      metadata: { action: 'create-connection', resource: 'pg-page-two' },
    });
  });

  it('stops listing resources after finding an exact ID for creation and restoration', async () => {
    const match = resource('owner-postgres', 'owner-manager');
    const calls: Array<{ request: string; payload: unknown }> = [];
    const { wire } = recordingWire({
      sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: any }) => {
        calls.push({ request, payload });
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getResources') {
          const offset = payload.offset ?? 0;
          if (offset > 0) throw new Error('unexpected resource page after exact match');
          return {
            ok: true,
            result: { items: [match], limit: 50, offset, total: 51 },
          };
        }
        if (request === 'getConnection')
          return {
            ok: true,
            result: {
              connection: {
                id: 'saved-connection',
                manager: 'consumer-manager',
                resource: 'owner-postgres',
                external: false,
                created_at: 'now',
                updated_at: 'now',
                labels: {},
              },
              config: {
                id: 'saved-connection',
                manager: 'consumer-manager',
                resource: 'owner-postgres',
                external: false,
                created_at: 'now',
                updated_at: 'now',
                metadata: {},
              },
            },
          };
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
      startInterface: vi.fn(async () => ({
        wire: {} as Wire,
        close: Promise.resolve({ ok: false, error: { status: 499, message: 'cancelled' } }),
      })),
    });
    const actions = createPostgresConnectionActions(wire);

    await expect(actions.getConnection('saved-connection')).resolves.toMatchObject({
      id: 'saved-connection',
    });
    await expect(actions.requestConnection('owner-postgres')).resolves.toEqual({
      kind: 'cancelled',
    });
    expect(calls.filter((call) => call.request === 'getResources')).toHaveLength(2);
  });

  it('rejects a connection page that reports more rows without returning any', async () => {
    let timedOut = false;
    const { wire } = recordingWire({
      sendRPC: vi.fn(async ({ request }: { request: string }) => {
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getConnections') {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (timedOut) return { ok: false, error: new Error('paging fixture stopped') };
          return {
            ok: true,
            result: { items: [], limit: 50, offset: 0, total: 1 },
          };
        }
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
    });
    const actions = createPostgresConnectionActions(wire);

    await expect(
      Promise.race([
        actions.getConnections('owner-postgres'),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => {
            timedOut = true;
            reject(new Error('connection paging did not finish'));
          }, 100),
        ),
      ]),
    ).rejects.toThrow(/Malformed PostgreSQL connection response/);
  });

  it('does not expose connections for an ineligible configured pin', async () => {
    const matchingConnection = {
      id: 'saved-connection',
      manager: 'consumer-manager',
      resource: 'pinned-postgres',
    };
    const invalidResource = { ...resource('pinned-postgres', 'owner-manager'), external: true };
    const { wire } = recordingWire(
      {
        sendRPC: vi.fn(async ({ request }: { request: string }) => {
          if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
          if (request === 'getResources')
            return {
              ok: true,
              result: { items: [invalidResource], limit: 50, offset: 0, total: 1 },
            };
          if (request === 'getConnections')
            return {
              ok: true,
              result: { items: [matchingConnection], limit: 50, offset: 0, total: 1 },
            };
          return { ok: false, error: new Error(`unexpected ${request}`) };
        }),
      },
      [invalidResource],
    );
    const actions = createPostgresConnectionActions(wire, { resourceId: 'pinned-postgres' });

    await expect(actions.getConnections('pinned-postgres')).resolves.toEqual([]);
  });

  it('stops resource paging after finding the requested ID', async () => {
    const rpcCalls: Array<{ request: string; payload: unknown }> = [];
    const { wire } = recordingWire({
      sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: any }) => {
        rpcCalls.push({ request, payload });
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getResources')
          return {
            ok: true,
            result: {
              items: [resource('pinned', 'owner-manager')],
              limit: 50,
              offset: 0,
              total: 100,
            },
          };
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
    });
    const actions = createPostgresConnectionActions(wire, { resourceId: 'pinned' });

    await expect(actions.getResources({ resourceId: 'pinned' })).resolves.toMatchObject([
      { id: 'pinned' },
    ]);
    expect(rpcCalls.filter((call) => call.request === 'getResources')).toHaveLength(1);
  });

  it.each([
    ['absent', []],
    ['wrong type', [resource('pinned', 'owner-manager', 'mysql')]],
    ['wrong name', [{ ...resource('pinned', 'owner-manager'), name: 'postgres-copy' }]],
    ['external', [{ ...resource('pinned', 'owner-manager'), external: true }]],
    ['self-owned', [resource('pinned', 'consumer-manager')]],
  ])('does not return or create an ineligible pinned resource (%s)', async (_label, rows) => {
    const { wire } = recordingWire({}, rows as ReturnType<typeof resource>[]);
    const actions = createPostgresConnectionActions(wire, { resourceId: 'pinned' });

    await expect(actions.getResources({ resourceId: 'pinned' })).resolves.toEqual([]);
    await expect(actions.requestConnection('pinned')).rejects.toThrow();
    expect(wire.startInterface).not.toHaveBeenCalled();
  });

  it('rejects a direct create request that differs from the configured pin', async () => {
    const { wire } = recordingWire();
    const actions = createPostgresConnectionActions(wire, { resourceId: 'owner-postgres' });

    await expect(actions.requestConnection('another-resource')).rejects.toThrow(/not available/i);
    expect(wire.startInterface).not.toHaveBeenCalled();
  });

  it('restores a caller-owned saved connection through its authorized resource listing', async () => {
    const connection = {
      id: 'saved-connection',
      manager: 'consumer-manager',
      resource: 'owner-postgres',
      external: false,
      created_at: 'now',
      updated_at: 'now',
      labels: {},
    };
    const { wire, calls } = connectionWire(connection, [
      resource('owner-postgres', 'owner-manager'),
    ]);
    const actions = createPostgresConnectionActions(wire, { resourceId: 'owner-postgres' });

    await expect(actions.getConnection('saved-connection')).resolves.toMatchObject(connection);
    expect(calls.filter((call) => call.request === 'getResources')).toHaveLength(1);
    expect(calls.filter((call) => call.request === 'getResource')).toEqual([]);
  });

  it.each([
    [
      'different caller',
      {
        id: 'saved-connection',
        manager: 'another-manager',
        resource: 'owner-postgres',
        external: false,
        created_at: 'now',
        updated_at: 'now',
        labels: {},
      },
      'owner-postgres',
      /not authorized/i,
    ],
    [
      'different pin',
      {
        id: 'saved-connection',
        manager: 'consumer-manager',
        resource: 'other-postgres',
        external: false,
        created_at: 'now',
        updated_at: 'now',
        labels: {},
      },
      'owner-postgres',
      /unavailable|pin/i,
    ],
  ])('rejects a saved connection with a %s', async (_label, saved, pin, expected) => {
    const { wire } = connectionWire(saved as Record<string, unknown>, [
      resource('owner-postgres', 'owner-manager'),
      resource('other-postgres', 'other-owner'),
    ]);
    const actions = createPostgresConnectionActions(wire, { resourceId: pin as string });

    await expect(actions.getConnection('saved-connection')).rejects.toThrow(expected as RegExp);
  });

  it('rejects a resource page that reports more rows without returning any', async () => {
    let timedOut = false;
    const { wire } = recordingWire({
      sendRPC: vi.fn(async ({ request }: { request: string }) => {
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getResources') {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (timedOut) return { ok: false, error: new Error('paging fixture stopped') };
          return {
            ok: true,
            result: { items: [], limit: 50, offset: 0, total: 1 },
          };
        }
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
    });
    const actions = createPostgresConnectionActions(wire);

    await expect(
      Promise.race([
        actions.getResources({ filters: { type: 'postgres' } }),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => {
            timedOut = true;
            reject(new Error('resource paging did not finish'));
          }, 100),
        ),
      ]),
    ).rejects.toThrow(/Malformed PostgreSQL resource response/);
  });

  it('starts the owner with the fixed connection block protocol and preserves cancellation', async () => {
    const { wire } = recordingWire();
    const actions = createPostgresConnectionActions(wire, {
      settings: {
        mode: 'simple',
        database: 'orders',
        username: 'orders_app',
        labels: { team: 'payments' },
      },
    });
    await expect(actions.requestConnection('owner-postgres')).resolves.toEqual({
      kind: 'cancelled',
    });
    const call = vi.mocked(wire.startInterface).mock.calls[0][0];
    expect(call).toMatchObject({
      manager: 'owner-manager',
      metadata: {
        action: 'create-connection',
        resource: 'owner-postgres',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
        labels: { team: 'payments' },
      },
    });
  });

  it('uses a per-call database request and rejects a blank database before opening the owner', async () => {
    const { wire } = recordingWire();
    const actions = createPostgresConnectionActions(wire);

    await expect(
      actions.requestConnection('owner-postgres', { database: 'orders', username: 'orders_app' }),
    ).resolves.toEqual({ kind: 'cancelled' });
    expect(wire.startInterface).toHaveBeenCalledWith({
      manager: 'owner-manager',
      metadata: {
        action: 'create-connection',
        resource: 'owner-postgres',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
      },
    });

    await expect(actions.requestConnection('owner-postgres', { database: '   ' })).rejects.toThrow(
      /database name/i,
    );
    expect(wire.startInterface).toHaveBeenCalledOnce();
  });

  it('uses the documented create request and connection result when settings are omitted', async () => {
    const connection = {
      id: 'connection-1',
      manager: 'consumer-manager',
      resource: 'owner-postgres',
      external: false,
      created_at: 'now',
      updated_at: 'now',
      labels: {},
    };
    const { wire } = recordingWire({
      startInterface: vi.fn(async () => ({
        wire: {} as Wire,
        close: Promise.resolve({
          ok: true,
          result: {
            connection: {
              id: connection.id,
              resource: connection.resource,
              labels: connection.labels,
            },
          },
        }),
      })),
      sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: any }) => {
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getResources')
          return {
            ok: true,
            result: {
              items: [resource('owner-postgres', 'owner-manager')],
              limit: 50,
              offset: 0,
              total: 1,
            },
          };
        if (request === 'getConnections')
          return {
            ok: true,
            result: { items: [connection], limit: 50, offset: 0, total: 1 },
          };
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
    });
    const actions = createPostgresConnectionActions(wire);

    await expect(actions.requestConnection('owner-postgres')).resolves.toMatchObject({
      kind: 'created',
      connection: { id: 'connection-1' },
    });
    expect(wire.startInterface).toHaveBeenCalledWith({
      manager: 'owner-manager',
      metadata: { action: 'create-connection', resource: 'owner-postgres' },
    });
  });

  it('uses the documented action for a fixed database with an owner-generated login', async () => {
    const connection = {
      id: 'connection-1',
      manager: 'consumer-manager',
      resource: 'owner-postgres',
      external: false,
      created_at: 'now',
      updated_at: 'now',
      labels: { team: 'payments' },
    };
    const { wire } = recordingWire({
      startInterface: vi.fn(async () => ({
        wire: {} as Wire,
        close: Promise.resolve({
          ok: true,
          result: { connection: { id: connection.id, resource: connection.resource } },
        }),
      })),
      sendRPC: vi.fn(async ({ request }: { request: string; payload: any }) => {
        if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
        if (request === 'getResources')
          return {
            ok: true,
            result: {
              items: [resource('owner-postgres', 'owner-manager')],
              limit: 50,
              offset: 0,
              total: 1,
            },
          };
        if (request === 'getConnections')
          return {
            ok: true,
            result: { items: [connection], limit: 50, offset: 0, total: 1 },
          };
        return { ok: false, error: new Error(`unexpected ${request}`) };
      }),
    });
    const actions = createPostgresConnectionActions(wire, {
      settings: { mode: 'simple', database: 'orders', labels: { team: 'payments' } },
    });

    await expect(actions.requestConnection('owner-postgres')).resolves.toMatchObject({
      kind: 'created',
      connection: { id: 'connection-1' },
    });
    expect(wire.startInterface).toHaveBeenCalledWith({
      manager: 'owner-manager',
      metadata: {
        action: 'create-connection',
        resource: 'owner-postgres',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        labels: { team: 'payments' },
      },
    });
    expect(
      vi.mocked(wire.sendRPC).mock.calls.find(([call]) => call.request === 'getConnections')?.[0]
        .payload,
    ).toMatchObject({ manager: 'consumer-manager', resource: 'owner-postgres' });
  });

  it('treats a rejected legacy approval as cancellation without retrying', async () => {
    const startInterface = vi.fn(async () => ({
      wire: {} as Wire,
      close: Promise.resolve({
        ok: false as const,
        error: { message: 'approval rejected', status: 499 },
      }),
    }));
    const { wire } = recordingWire({ startInterface });
    const actions = createPostgresConnectionActions(wire, {
      settings: { mode: 'simple', database: 'orders' },
    });

    await expect(actions.requestConnection('owner-postgres')).resolves.toEqual({
      kind: 'cancelled',
    });
    expect(startInterface).toHaveBeenCalledOnce();
    expect(
      vi.mocked(wire.sendRPC).mock.calls.some(([call]) => call.request === 'getConnections'),
    ).toBe(false);
  });

  it.each([
    { id: 'connection-1', resource: 'other' },
    { id: 'missing-connection', resource: 'owner-postgres' },
  ])('rejects a legacy result that cannot be verified in the caller list: %#', async (result) => {
    const { wire } = recordingWire({
      startInterface: vi.fn(async () => ({
        wire: {} as Wire,
        close: Promise.resolve({ ok: true, result: { connection: result } }),
      })),
    });
    const actions = createPostgresConnectionActions(wire, {
      settings: { mode: 'simple', database: 'orders' },
    });

    await expect(actions.requestConnection('owner-postgres')).rejects.toThrow(
      /invalid connection|not authorized/i,
    );
  });
});
