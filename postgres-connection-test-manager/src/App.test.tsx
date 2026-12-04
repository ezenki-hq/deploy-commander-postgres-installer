// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import App from './App.js';

const { createWire, mockWire, sendRPC, startInterface } = vi.hoisted(() => {
  const sendRPC = vi.fn();
  const startInterface = vi.fn();
  const mockWire = { sendRPC, startInterface, end: vi.fn() };
  return { createWire: vi.fn(() => mockWire), mockWire, sendRPC, startInterface };
});
vi.mock('@ezenki/deploy-commander-installer-interface', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ezenki/deploy-commander-installer-interface')>()),
  createWire,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function mockAvailablePostgres(resourceIds = ['pg-1']) {
  sendRPC.mockImplementation(async ({ request }) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' };
    if (request === 'getResources')
      return {
        ok: true,
        result: {
          items: resourceIds.map((id) => ({
            id,
            manager: 'owner',
            agent: 'agent',
            type: 'postgres',
            name: 'postgres',
            external: false,
            created_at: 'now',
            updated_at: 'now',
          })),
          limit: 50,
          offset: 0,
          total: resourceIds.length,
        },
      };
    if (request === 'getConnections')
      return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
    return { ok: false, error: new Error('unexpected') };
  });
  startInterface.mockResolvedValue({
    close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
  });
}

it('explains that the manager must be opened in Deploy Commander when visited directly', () => {
  render(<App embedded={false} />);
  expect(screen.getByText(/open this manager inside Deploy Commander/i)).toBeTruthy();
  expect(createWire).not.toHaveBeenCalled();
});

it('defaults to PostgreSQL manager configuration with a bare create action', async () => {
  mockAvailablePostgres();
  render(<App embedded />);
  await screen.findByRole('option', { name: 'postgres' });
  expect(screen.queryByLabelText('Database')).toBeNull();
  expect(screen.queryByLabelText('Username (optional)')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: { action: 'create-connection', resource: 'pg-1' },
    }),
  );
});

it('collects request values inside the connection block only in prompt mode', async () => {
  mockAvailablePostgres();
  render(<App embedded />);
  fireEvent.change(await screen.findByLabelText('Request mode'), {
    target: { value: 'prompt' },
  });
  await screen.findByRole('option', { name: 'postgres' });
  const database = await screen.findByLabelText('Database');
  const username = screen.getByLabelText('Username (optional)');
  const create = screen.getByRole('button', { name: 'Create PostgreSQL connection' });
  expect(database.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(username.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  fireEvent.change(database, { target: { value: 'orders' } });
  fireEvent.change(screen.getByLabelText('Username (optional)'), {
    target: { value: 'orders_app' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create PostgreSQL connection' }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
      },
    }),
  );
});

it('supplies a manager-owned request without rendering the block prompt and blocks an empty database', async () => {
  mockAvailablePostgres();
  render(<App embedded />);
  fireEvent.change(await screen.findByLabelText('Request mode'), {
    target: { value: 'manager' },
  });
  const database = await screen.findByLabelText('Database');
  fireEvent.change(database, { target: { value: 'orders' } });
  fireEvent.change(screen.getByLabelText('Username (optional)'), {
    target: { value: 'orders_app' },
  });
  await screen.findByRole('option', { name: 'postgres' });
  expect(screen.queryByLabelText('Username (optional)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
      },
    }),
  );
  fireEvent.change(database, { target: { value: ' ' } });
  expect(screen.getByText(/enter a database name/i)).toBeTruthy();
  expect(startInterface).toHaveBeenCalledOnce();
});

it('shows where to configure each request and keeps the chosen server when switching modes', async () => {
  mockAvailablePostgres(['pg-1', 'pg-2']);
  startInterface.mockResolvedValue({
    close: Promise.resolve({ ok: false, error: { status: 499, message: 'Cancelled' } }),
  });
  render(<App embedded />);
  const mode = screen.getByLabelText('Request mode');
  const picker = await screen.findByLabelText<HTMLSelectElement>('PostgreSQL resource');
  const createButton = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: 'Create PostgreSQL connection' });
  const expectReadyOnSecond = () =>
    waitFor(() => {
      expect(picker.value).toBe('pg-2');
      expect(createButton().disabled).toBe(false);
    });
  await waitFor(() => expect(picker.value).toBe('pg-1'));
  fireEvent.change(picker, { target: { value: 'pg-2' } });

  expect(
    screen.getByText(
      'Choose access in the PostgreSQL manager. For a new database, you can also set a username.',
    ),
  ).toBeTruthy();
  fireEvent.change(mode, { target: { value: 'prompt' } });
  expect(
    screen.getByText('Database and optional username fields appear above Create in the block.'),
  ).toBeTruthy();
  expect(screen.getByLabelText('Database')).toBeTruthy();
  expect(screen.getByLabelText('Username (optional)')).toBeTruthy();
  expect(createButton().disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: 'orders' } });
  await expectReadyOnSecond();
  fireEvent.click(createButton());
  await waitFor(() =>
    expect(startInterface).toHaveBeenNthCalledWith(1, {
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-2',
        scope: 'database',
        operation: 'create',
        database: 'orders',
      },
    }),
  );

  fireEvent.change(mode, { target: { value: 'manager' } });
  expect(
    screen.getByText(
      'Create sends the database and optional username above to PostgreSQL for approval.',
    ),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: ' ' } });
  expect(screen.getByRole('alert').textContent).toMatch(/enter a database name/i);
  expect(screen.queryByRole('button', { name: 'Create PostgreSQL connection' })).toBeNull();
  expect(startInterface).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: 'ledger' } });
  fireEvent.change(screen.getByLabelText('Username (optional)'), {
    target: { value: 'ledger_app' },
  });
  await expectReadyOnSecond();
  fireEvent.click(createButton());
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() =>
    expect(startInterface).toHaveBeenNthCalledWith(2, {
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

  fireEvent.change(mode, { target: { value: 'owner' } });
  expect(
    screen.getByText(
      'Choose access in the PostgreSQL manager. For a new database, you can also set a username.',
    ),
  ).toBeTruthy();
  await expectReadyOnSecond();
  expect(screen.queryByLabelText('Database')).toBeNull();
  fireEvent.click(createButton());
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() =>
    expect(startInterface).toHaveBeenNthCalledWith(3, {
      manager: 'owner',
      metadata: { action: 'create-connection', resource: 'pg-2' },
    }),
  );
});

it('defaults to PostgreSQL owner configuration and opens its approval flow', async () => {
  sendRPC.mockImplementation(async ({ request }) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' };
    if (request === 'getResources')
      return {
        ok: true,
        result: {
          items: [
            {
              id: 'pg-1',
              manager: 'owner',
              agent: 'agent',
              type: 'postgres',
              name: 'postgres',
              external: false,
              created_at: 'now',
              updated_at: 'now',
            },
          ],
          limit: 50,
          offset: 0,
          total: 1,
        },
      };
    if (request === 'getConnections')
      return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
    return { ok: false, error: new Error('unexpected') };
  });
  startInterface.mockResolvedValue({
    close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
  });
  const view = render(<App embedded />);
  expect((screen.getByLabelText('Request mode') as HTMLSelectElement).value).toBe('owner');
  expect(screen.queryByLabelText('Database')).toBeNull();
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
      },
    }),
  );
  view.unmount();
  expect(mockWire.end).toHaveBeenCalledOnce();
});

it('allows changing the fixed database and blocks an empty name', async () => {
  sendRPC.mockImplementation(async ({ request }) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' };
    if (request === 'getResources')
      return {
        ok: true,
        result: {
          items: [
            {
              id: 'pg-1',
              manager: 'owner',
              agent: 'agent',
              type: 'postgres',
              name: 'postgres',
              external: false,
              created_at: 'now',
              updated_at: 'now',
            },
          ],
          limit: 50,
          offset: 0,
          total: 1,
        },
      };
    if (request === 'getConnections')
      return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
    return { ok: false, error: new Error('unexpected') };
  });
  startInterface.mockResolvedValue({
    close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
  });
  render(<App embedded />);
  fireEvent.change(screen.getByLabelText('Request mode'), { target: { value: 'manager' } });
  expect((screen.getByLabelText('Database') as HTMLInputElement).value).toBe(
    'connection_block_test',
  );
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: 'ledger' } });
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: {
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'ledger',
      },
    }),
  );
  fireEvent.change(screen.getByLabelText('Database'), { target: { value: ' ' } });
  expect(screen.getByText(/enter a database name/i)).toBeTruthy();
});

it('allows selecting owner-configured access', async () => {
  sendRPC.mockImplementation(async ({ request }) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' };
    if (request === 'getResources')
      return {
        ok: true,
        result: {
          items: [
            {
              id: 'pg-1',
              manager: 'owner',
              agent: 'agent',
              type: 'postgres',
              name: 'postgres',
              external: false,
              created_at: 'now',
              updated_at: 'now',
            },
          ],
          limit: 50,
          offset: 0,
          total: 1,
        },
      };
    if (request === 'getConnections')
      return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
    return { ok: false, error: new Error('unexpected') };
  });
  startInterface.mockResolvedValue({
    close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
  });
  render(<App embedded />);
  expect((screen.getByLabelText('Request mode') as HTMLSelectElement).value).toBe('owner');
  expect(screen.queryByLabelText('Database')).toBeNull();
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await waitFor(() =>
    expect(startInterface).toHaveBeenCalledWith({
      manager: 'owner',
      metadata: { action: 'create-connection', resource: 'pg-1' },
    }),
  );
});

it('shows a created connection and removes it from selection without deleting it', async () => {
  let connectionExists = false;
  sendRPC.mockImplementation(async ({ request }) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' };
    if (request === 'getResources')
      return {
        ok: true,
        result: {
          items: [
            {
              id: 'pg-1',
              manager: 'owner',
              agent: 'agent',
              type: 'postgres',
              name: 'postgres',
              external: false,
              created_at: 'now',
              updated_at: 'now',
            },
          ],
          limit: 50,
          offset: 0,
          total: 1,
        },
      };
    if (request === 'getConnections')
      return {
        ok: true,
        result: {
          items: connectionExists
            ? [
                {
                  id: 'connection-1',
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
          total: connectionExists ? 1 : 0,
        },
      };
    return { ok: false, error: new Error('unexpected') };
  });
  startInterface.mockImplementation(async () => {
    connectionExists = true;
    return {
      close: Promise.resolve({
        ok: true,
        result: { connection: { id: 'connection-1', resource: 'pg-1' } },
      }),
    };
  });
  render(<App embedded />);
  await screen.findByRole('option', { name: 'postgres' });
  fireEvent.click(screen.getByRole('button', { name: /create postgresql connection/i }));
  await screen.findByText('Selected connection: connection-1');
  fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(screen.getByText('Selected connection: None')).toBeTruthy());
  expect(sendRPC.mock.calls.some(([call]) => call.request === 'deleteConnection')).toBe(false);
});
