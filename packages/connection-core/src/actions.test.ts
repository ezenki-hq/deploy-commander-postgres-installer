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

function recordingWire(overrides: Record<string, unknown> = {}) {
  const calls: Array<{ request: string; payload: unknown }> = [];
  const rows = [
    resource('owner-postgres', 'owner-manager'),
    resource('self-postgres', 'consumer-manager'),
    resource('other', 'other-manager', 'mysql'),
  ];
  const wire = {
    sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: unknown }) => {
      calls.push({ request, payload });
      if (request === 'getManager') return { ok: true, result: 'consumer-manager' };
      if (request === 'getResources')
        return { ok: true, result: { items: rows, limit: 50, offset: 0, total: rows.length } };
      if (request === 'getConnections')
        return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
      if (request === 'getResource') {
        const id = (payload as { id: string }).id;
        const found = rows.find((item) => item.id === id);
        return { ok: true, result: found ? { resource: found, config: {} } : null };
      }
      return { ok: false, error: new Error(`unexpected ${request}`) };
    }),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
    startInterface: vi.fn(async (call: unknown) => ({
      wire: {} as Wire,
      close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
    })),
  } as unknown as Wire;
  Object.assign(wire, overrides);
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

  it('validates a pinned resource and rejects self-owned or non-PostgreSQL resources', async () => {
    const { wire } = recordingWire();
    const pinned = createPostgresConnectionActions(wire, { resourceId: 'owner-postgres' });
    await expect(pinned.getResources({ resourceId: 'owner-postgres' })).resolves.toHaveLength(1);
    await expect(
      createPostgresConnectionActions(wire, { resourceId: 'self-postgres' }).getResources({
        resourceId: 'self-postgres',
      }),
    ).resolves.toEqual([]);
    await expect(
      createPostgresConnectionActions(wire, { resourceId: 'other' }).getResources({
        resourceId: 'other',
      }),
    ).rejects.toThrow();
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
        purpose: 'createConnection',
        resourceId: 'owner-postgres',
        settings: {
          mode: 'simple',
          database: 'orders',
          username: 'orders_app',
          labels: { team: 'payments' },
        },
      },
    });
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
