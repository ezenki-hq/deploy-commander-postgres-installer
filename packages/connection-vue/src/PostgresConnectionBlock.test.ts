// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/vue';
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
  id: 'conn-1',
  manager: 'consumer',
  resource: 'pg-1',
  external: false,
  created_at: 'now',
  updated_at: 'now',
  labels: {},
};
function fakeWire(resources = [resource], connections = [connection]) {
  const calls: Array<{ request: string; payload: unknown }> = [];
  const wire = {
    sendRPC: vi.fn(async ({ request, payload }: { request: string; payload: unknown }) => {
      calls.push({ request, payload });
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return {
          ok: true,
          result: { items: resources, limit: 50, offset: 0, total: resources.length },
        };
      if (request === 'getResource')
        return { ok: false, error: new Error('private getResource is forbidden') };
      if (request === 'getConnections')
        return {
          ok: true,
          result: { items: connections, limit: 50, offset: 0, total: connections.length },
        };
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
  return { wire, calls };
}

it('renders native pickers and requests owner approval on cancellation', async () => {
  const transport = fakeWire();
  const dataChange = vi.fn();
  render(PostgresConnectionBlock, {
    props: { wire: transport.wire, data: { connectionIds: [] } },
    attrs: { onDataChange: dataChange },
  });
  await screen.findByRole('option', { name: 'conn-1' });
  fireEvent.change(screen.getByLabelText('Connection'), { target: { value: 'conn-1' } });
  expect(dataChange).toHaveBeenCalledWith({ connectionIds: ['conn-1'] });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.wire.startInterface).toHaveBeenCalledOnce());
  expect(transport.wire.startInterface).toHaveBeenCalledWith(
    expect.objectContaining({
      manager: 'owner',
      metadata: { action: 'create-connection', resource: 'pg-1' },
    }),
  );
});

it('passes simple settings for a pinned resource', async () => {
  const transport = fakeWire();
  render(PostgresConnectionBlock, {
    props: {
      wire: transport.wire,
      resourceId: 'pg-1',
      settings: { mode: 'simple', database: 'orders', username: 'orders_app' },
      data: { connectionIds: [] },
    },
  });
  await screen.findByRole('option', { name: 'conn-1' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.wire.startInterface).toHaveBeenCalledOnce());
  expect(transport.wire.startInterface).toHaveBeenCalledWith(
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

it('shows prompt inputs inline after request mode changes and creates against the selected resource', async () => {
  const second = { ...resource, id: 'pg-2', manager: 'owner-2' };
  const transport = fakeWire([resource, second], []);
  const view = render(PostgresConnectionBlock, {
    props: { wire: transport.wire, data: { connectionIds: [] } },
  });
  await waitFor(() =>
    expect((screen.getByLabelText('PostgreSQL resource') as HTMLSelectElement).options.length).toBe(
      2,
    ),
  );
  fireEvent.change(screen.getByLabelText('PostgreSQL resource'), { target: { value: 'pg-2' } });
  await waitFor(() =>
    expect((screen.getByLabelText('PostgreSQL resource') as HTMLSelectElement).value).toBe('pg-2'),
  );
  await waitFor(() =>
    expect((screen.getByLabelText('Connection') as HTMLSelectElement).disabled).toBe(false),
  );
  await view.rerender({ wire: transport.wire, data: { connectionIds: [] }, request: 'prompt' });

  const database = await screen.findByLabelText('Database');
  const username = screen.getByLabelText('Username (optional)');
  const connectionPicker = screen.getByLabelText('Connection');
  let create = screen.getByRole('button', {
    name: 'Create PostgreSQL connection',
  }) as HTMLButtonElement;
  expect(database.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(username.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(
    connectionPicker.compareDocumentPosition(database) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  expect((screen.getByLabelText('PostgreSQL resource') as HTMLSelectElement).value).toBe('pg-2');
  expect(create.disabled).toBe(true);
  await fireEvent.update(database, 'partial');
  await view.rerender({ wire: transport.wire, data: { connectionIds: [] }, request: 'prompt' });
  expect((screen.getByLabelText('Database') as HTMLInputElement).value).toBe('partial');
  await fireEvent.update(screen.getByLabelText('Database'), 'ledger');
  await fireEvent.update(username, 'ledger_app');
  create = screen.getByRole('button', {
    name: 'Create PostgreSQL connection',
  }) as HTMLButtonElement;
  expect(create.disabled).toBe(false);
  fireEvent.click(create);
  await waitFor(() => expect(transport.wire.startInterface).toHaveBeenCalledOnce());
  expect(transport.wire.startInterface).toHaveBeenCalledWith(
    expect.objectContaining({
      manager: 'owner-2',
      metadata: {
        action: 'create-connection',
        resource: 'pg-2',
        scope: 'database',
        operation: 'create',
        database: 'ledger',
        username: 'ledger_app',
      },
    }),
  );
  await view.rerender({ wire: transport.wire, data: { connectionIds: [] }, request: undefined });
  expect(screen.queryByLabelText('Database')).toBeNull();
});

it('does not apply a child response after replacing settings', async () => {
  let resolveChild!: (value: any) => void;
  const childClose = new Promise<any>((resolve) => (resolveChild = resolve));
  let created = false;
  const transport = fakeWire();
  const change = vi.fn();
  vi.mocked(transport.wire.sendRPC).mockImplementation(async ({ request }: any) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' } as any;
    if (request === 'getResources')
      return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } } as any;
    if (request === 'getConnections')
      return {
        ok: true,
        result: {
          items: created
            ? [
                {
                  id: 'late',
                  manager: 'consumer',
                  resource: 'pg-1',
                  external: false,
                  created_at: 'now',
                  updated_at: 'now',
                  labels: {},
                },
              ]
            : [],
          limit: 50,
          offset: 0,
          total: created ? 1 : 0,
        },
      } as any;
    return { ok: false, error: new Error('unexpected') } as any;
  });
  vi.mocked(transport.wire.startInterface).mockImplementation(
    async () => ({ wire: {} as Wire, close: childClose }) as any,
  );
  const view = render(PostgresConnectionBlock, {
    props: {
      wire: transport.wire,
      data: { connectionIds: [] },
      settings: { mode: 'simple', database: 'orders' },
      onDataChange: change,
    },
  });
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.wire.startInterface).toHaveBeenCalledOnce());
  await view.rerender({
    wire: transport.wire,
    data: { connectionIds: [] },
    settings: { mode: 'simple', database: 'ledger' },
    onDataChange: change,
  });
  expect(
    (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  created = true;
  resolveChild({
    ok: true,
    result: { connection: { id: 'late', resource: 'pg-1' } },
  });
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  expect(change).not.toHaveBeenCalled();
});

it('keeps the second resource selected after the request changes', async () => {
  const { wire } = fakeWire([resource, { ...resource, id: 'pg-2' }], []);
  const view = render(PostgresConnectionBlock, { props: { wire, data: { connectionIds: [] } } });
  const picker = screen.getByLabelText('PostgreSQL resource') as HTMLSelectElement;
  await waitFor(() => expect(picker.value).toBe('pg-1'));
  await fireEvent.update(picker, 'pg-2');
  await waitFor(() => expect(picker.disabled).toBe(false));
  await view.rerender({ settings: { mode: 'simple', database: 'ledger', username: 'ledger_app' } });
  expect(picker.value).toBe('pg-2');
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() =>
    expect(wire.startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-2',
        scope: 'database',
        operation: 'create',
        database: 'ledger',
        username: 'ledger_app',
      },
    }),
  );
});
