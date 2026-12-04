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
function wire(resources = [resource], connections = [connection]) {
  const calls: Array<{ request: string; payload: unknown }> = [];
  const value = {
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

it('shows the request form as soon as prompt mode is selected', async () => {
  const transport = wire();
  render(
    <PostgresConnectionBlock
      wire={transport.value}
      resourceId="pg-1"
      request="prompt"
      data={{ connectionIds: [] }}
      onDataChange={vi.fn()}
    />,
  );
  await screen.findByRole('option', { name: 'connection-1' });
  const database = await screen.findByLabelText('Database');
  const username = screen.getByLabelText('Username (optional)');
  const connectionPicker = screen.getByLabelText('Connection');
  const createButton = screen.getByRole('button', {
    name: 'Create PostgreSQL connection',
  }) as HTMLButtonElement;
  expect(
    database.compareDocumentPosition(createButton) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    username.compareDocumentPosition(createButton) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    connectionPicker.compareDocumentPosition(database) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  expect(createButton.disabled).toBe(true);
  fireEvent.change(database, { target: { value: 'orders' } });
  fireEvent.change(username, { target: { value: 'orders_app' } });
  expect(createButton.disabled).toBe(false);
  fireEvent.click(createButton);

  await waitFor(() => expect(transport.value.startInterface).toHaveBeenCalledOnce());
  expect(transport.value.startInterface).toHaveBeenCalledWith({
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
});

it('clears the visible form when prompt mode or context changes', async () => {
  const transport = wire([resource, { ...resource, id: 'pg-2', manager: 'owner-2' }]);
  const props = {
    wire: transport.value,
    request: 'prompt' as const,
    data: { connectionIds: [] },
    onDataChange: vi.fn(),
  };
  const view = render(<PostgresConnectionBlock {...props} />);
  await screen.findByRole('option', { name: 'connection-1' });
  const resourcePicker = screen.getByLabelText('PostgreSQL resource');
  fireEvent.change(resourcePicker, { target: { value: 'pg-2' } });
  await waitFor(() => expect((resourcePicker as HTMLSelectElement).value).toBe('pg-2'));
  fireEvent.change(await screen.findByLabelText('Database'), { target: { value: 'orders' } });
  fireEvent.change(resourcePicker, { target: { value: 'pg-1' } });
  await waitFor(() =>
    expect((screen.getByLabelText('Database') as HTMLInputElement).value).toBe(''),
  );
  expect(transport.value.startInterface).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: 'mode_draft' } });
  view.rerender(<PostgresConnectionBlock {...props} request={undefined} />);
  expect(screen.queryByLabelText('Database')).toBeNull();
  view.rerender(<PostgresConnectionBlock {...props} />);
  expect(((await screen.findByLabelText('Database')) as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: 'wire_draft' } });
  const replacementWire = wire();
  view.rerender(<PostgresConnectionBlock {...props} wire={replacementWire.value} />);
  expect((screen.getByLabelText('Database') as HTMLInputElement).value).toBe('');
  expect(transport.value.startInterface).not.toHaveBeenCalled();
});

it('uses manager-supplied values ahead of the compatibility settings prop', async () => {
  const transport = wire();
  vi.mocked(transport.value.sendRPC).mockImplementation(async ({ request }: any) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' } as any;
    if (request === 'getResources')
      return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } } as any;
    if (request === 'getConnections')
      return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } } as any;
    return { ok: false, error: new Error('unexpected') } as any;
  });
  render(
    <PostgresConnectionBlock
      wire={transport.value}
      resourceId="pg-1"
      request={{ database: 'ledger', username: 'ledger_app' }}
      settings={{ mode: 'simple', database: 'ignored' }}
      data={{ connectionIds: [] }}
      onDataChange={vi.fn()}
    />,
  );
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() => expect(transport.value.startInterface).toHaveBeenCalledOnce());
  expect(transport.value.startInterface).toHaveBeenCalledWith({
    manager: 'owner',
    metadata: expect.objectContaining({ database: 'ledger', username: 'ledger_app' }),
  });
});

it('shows clear validation when a manager supplies a blank database', async () => {
  const transport = wire();
  render(
    <PostgresConnectionBlock
      wire={transport.value}
      request={{ database: '  ' }}
      data={{ connectionIds: [] }}
      onDataChange={vi.fn()}
    />,
  );
  await screen.findByRole('option', { name: 'connection-1' });
  expect(screen.getByRole('alert').textContent).toContain('Database is required');
  expect(
    (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(transport.value.startInterface).not.toHaveBeenCalled();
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
  expect(
    (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  created = true;
  resolveChild({
    ok: true,
    result: { connection: { id: 'late-connection', resource: 'pg-1' } },
  });
  await waitFor(() =>
    expect(
      (screen.getByRole('button', { name: 'Create PostgreSQL connection' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  expect(onDataChange).not.toHaveBeenCalled();
});

it('keeps the second resource selected after the request changes', async () => {
  const transport = wire([resource, { ...resource, id: 'pg-2' }], []);
  const props = { wire: transport.value, data: { connectionIds: [] }, onDataChange: vi.fn() };
  const view = render(<PostgresConnectionBlock {...props} />);
  const picker = screen.getByLabelText('PostgreSQL resource') as HTMLSelectElement;
  await waitFor(() => expect(picker.value).toBe('pg-1'));
  fireEvent.change(picker, { target: { value: 'pg-2' } });
  await waitFor(() => expect(picker.disabled).toBe(false));
  view.rerender(
    <PostgresConnectionBlock {...props} request={{ database: 'ledger', username: 'ledger_app' }} />,
  );
  expect(picker.value).toBe('pg-2');
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() =>
    expect(transport.value.startInterface).toHaveBeenCalledWith({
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
