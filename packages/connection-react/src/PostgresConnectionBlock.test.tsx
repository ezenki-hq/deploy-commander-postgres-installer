// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { PostgresConnectionBlock } from './index.js';

afterEach(cleanup);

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
  id: 'connection-1',
  manager: 'consumer',
  resource: 'pg-1',
  external: false,
  created_at: 'now',
  updated_at: 'now',
  labels: {},
};
function wire() {
  const calls: Array<{ request: string; payload: unknown }> = [];
  const value = {
    sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: unknown }) => {
      calls.push({ request, payload });
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getResource')
        return { ok: false, error: new Error('private getResource is forbidden') };
      if (request === 'getConnections')
        return { ok: true, result: { items: [connection], limit: 50, offset: 0, total: 1 } };
      return { ok: false, error: new Error('unexpected') };
    }),
    startInterface: vi.fn(async () => ({
      wire: {} as Wire,
      close: Promise.resolve({
        ok: false,
        error: { message: 'approval rejected', status: 499 },
      }),
    })),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  return { value, calls };
}

it('loads, selects and removes a connection without a delete request; cancellation keeps controlled selection', async () => {
  const transport = wire();
  const onDataChange = vi.fn();
  const props = { wire: transport.value, data: { connectionIds: [] }, onDataChange };
  render(<PostgresConnectionBlock {...props} />);
  await screen.findByRole('option', { name: 'postgres' });
  const createButton = screen.getByRole('button', {
    name: 'Create PostgreSQL connection',
  });
  expect(createButton.classList.contains('dcmsdk-button-primary')).toBe(true);
  expect((createButton as HTMLButtonElement).disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Connection'), { target: { value: 'connection-1' } });
  expect(onDataChange).toHaveBeenCalledWith({ connectionIds: ['connection-1'] });
  onDataChange.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.value.startInterface).toHaveBeenCalledOnce());
  expect(transport.value.startInterface).toHaveBeenCalledWith(
    expect.objectContaining({
      manager: 'owner',
      metadata: { action: 'create-connection', resource: 'pg-1' },
    }),
  );
  expect(onDataChange).not.toHaveBeenCalled();
  expect(transport.calls.some((call) => call.request === 'deleteConnection')).toBe(false);
});

it('passes fixed simple settings to the owner', async () => {
  const transport = wire();
  render(
    <PostgresConnectionBlock
      wire={transport.value}
      resourceId="pg-1"
      settings={{ mode: 'simple', database: 'orders', username: 'orders_app' }}
      data={{ connectionIds: [] }}
      onDataChange={vi.fn()}
    />,
  );
  await screen.findByRole('option', { name: 'connection-1' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.value.startInterface).toHaveBeenCalledOnce());
  expect(transport.value.startInterface).toHaveBeenCalledWith(
    expect.objectContaining({
      metadata: expect.objectContaining({
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
      }),
    }),
  );
  expect(transport.calls.filter((call) => call.request === 'getResource')).toEqual([]);
});

it('ignores a pending child result after replacing settings', async () => {
  let resolveChild!: (value: any) => void;
  const childClose = new Promise<any>((resolve) => {
    resolveChild = resolve;
  });
  let created = false;
  const connection = {
    id: 'late-connection',
    manager: 'consumer',
    resource: 'pg-1',
    external: false,
    created_at: 'now',
    updated_at: 'now',
    labels: {},
  };
  const transport = wire();
  vi.mocked(transport.value.sendRPC).mockImplementation(async ({ request }: any) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' } as any;
    if (request === 'getResources')
      return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } } as any;
    if (request === 'getConnections')
      return {
        ok: true,
        result: {
          items: created ? [connection] : [],
          limit: 50,
          offset: 0,
          total: created ? 1 : 0,
        },
      } as any;
    return { ok: false, error: new Error('unexpected') } as any;
  });
  vi.mocked(transport.value.startInterface).mockImplementation(
    async () => ({ wire: {} as Wire, close: childClose }) as any,
  );
  const onDataChange = vi.fn();
  const initial = {
    wire: transport.value,
    data: { connectionIds: [] },
    settings: { mode: 'simple' as const, database: 'orders' },
    onDataChange,
  };
  const view = render(<PostgresConnectionBlock {...initial} />);
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.value.startInterface).toHaveBeenCalledOnce());
  expect(
    (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  view.rerender(
    <PostgresConnectionBlock {...initial} settings={{ mode: 'simple', database: 'ledger' }} />,
  );
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  created = true;
  resolveChild({
    ok: true,
    result: { connection: { id: 'late-connection', resource: 'pg-1' } },
  });
  await waitFor(() => expect(transport.value.sendRPC).toHaveBeenCalled());
  expect(onDataChange).not.toHaveBeenCalled();
});
