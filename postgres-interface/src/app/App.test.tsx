import type { RPC } from '@ezenki/deploy-commander-installer-interface';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AppServices } from './App';
import App from './App';
import { PostgresRequestError } from '../domain/errors';
import type { DashboardProjection } from '../platform/dashboardProjection';
import type { InstallationProjection } from '../platform/resources';
import { deferred, fakeCaller, testEventSource } from '../test/fakes';
import type { InterfaceClient } from '../platform/interfaceClient';
import type { CreateApprovalContext } from '../workflows/createConnection';
import type { DeleteApprovalContext } from '../workflows/deleteConnection';

const resource: RPC.ResourceItem = {
  id: 'resource-1',
  manager: 'postgres-manager',
  agent: 'agent-1',
  type: 'postgres',
  name: 'postgres',
  external: false,
  created_at: '2026-09-20T00:00:00Z',
  updated_at: '2026-09-20T00:00:00Z',
};
const notInstalled: DashboardProjection = {
  installation: { kind: 'not-installed' },
  connectionCount: 0,
};
const installed: InstallationProjection = { kind: 'installed', resource };
const installedDashboard: DashboardProjection = { installation: installed, connectionCount: 2 };

function rootClient(): InterfaceClient {
  const caller = fakeCaller({
    getManager: vi.fn().mockResolvedValue('postgres-manager'),
    getCallingManager: vi.fn().mockResolvedValue(null),
    getMetadata: vi.fn().mockResolvedValue({}),
  });
  return {
    caller,
    wire: { close: vi.fn() },
    events: testEventSource(),
    dispose: vi.fn(),
  } as unknown as InterfaceClient;
}

function appServices(overrides: Partial<AppServices> = {}): AppServices {
  return {
    createConnection: vi.fn(),
    deleteConnection: vi.fn(),
    install: vi.fn().mockResolvedValue({ kind: 'not-installed' }),
    teardown: vi.fn().mockResolvedValue(installed),
    ...overrides,
  } as unknown as AppServices;
}

const createContext: CreateApprovalContext = {
  callingManagerId: 'consumer-1',
  requestedAccess: { scope: 'database', operation: 'create', database: 'orders' },
  callerLabels: {},
  databaseNames: ['orders'],
};
const deleteContext: DeleteApprovalContext = {
  callingManagerId: 'consumer-1',
  requestedConnectionId: 'connection-1',
  choices: [
    {
      id: 'connection-1',
      access: { scope: 'database', operation: 'create', database: 'orders' },
      authority: { access: 'database', database: 'orders', origin: 'managed' },
      effect: 'role-and-database',
    },
  ],
};

function childClient(metadata: Record<string, unknown>): InterfaceClient {
  const caller = fakeCaller({
    getManager: vi.fn().mockResolvedValue('postgres-manager'),
    getCallingManager: vi.fn().mockResolvedValue('consumer-1'),
    getMetadata: vi.fn().mockResolvedValue(metadata),
  });
  return {
    caller,
    wire: { close: vi.fn() },
    events: testEventSource(),
    dispose: vi.fn(),
  } as unknown as InterfaceClient;
}

describe('root App', () => {
  it('transitions from Install to Teardown after install returns an installed projection', async () => {
    const services = appServices({ install: vi.fn().mockResolvedValue(installed) });
    const loadDashboard = vi
      .fn()
      .mockResolvedValueOnce(notInstalled)
      .mockResolvedValueOnce({ installation: installed, connectionCount: 0 });
    render(<App client={rootClient()} services={services} loadDashboard={loadDashboard} />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /install postgresql/i }));
    expect(services.install).toHaveBeenCalledOnce();
    expect(await screen.findByRole('button', { name: /teardown postgresql/i })).toBeVisible();
  });

  it('opens an in-app teardown dialog and cancellation starts no run', async () => {
    const client = rootClient();
    const services = appServices({
      teardown: vi.fn(async (deps) => {
        const confirmed = await deps.requestConfirmation('Teardown PostgreSQL?');
        if (!confirmed) return installed;
        deps.onProgress({ phase: 'starting', runId: null });
        return { kind: 'not-installed' as const };
      }),
    });
    render(
      <App
        client={client}
        services={services}
        loadDashboard={vi.fn().mockResolvedValue(installedDashboard)}
      />,
    );
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /teardown postgresql/i }));
    expect(screen.getByRole('dialog', { name: /teardown postgresql/i })).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /cancel/i }));
    expect(client.caller.start).not.toHaveBeenCalled();
  });

  it('never calls browser confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(
      <App
        client={rootClient()}
        services={appServices()}
        loadDashboard={vi.fn().mockResolvedValue(installedDashboard)}
      />,
    );
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /teardown postgresql/i }));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('does not refresh a disposed client after unmounting pending teardown', async () => {
    const client = rootClient();
    const loadDashboard = vi.fn().mockResolvedValue(installedDashboard);
    const services = appServices({
      teardown: vi.fn(async (deps) => {
        const confirmed = await deps.requestConfirmation('Teardown PostgreSQL?');
        return confirmed ? { kind: 'not-installed' as const } : installed;
      }),
    });
    const view = render(<App client={client} services={services} loadDashboard={loadDashboard} />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: /teardown postgresql/i }));
    view.unmount();
    await waitFor(() => expect(client.dispose).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadDashboard).toHaveBeenCalledOnce();
  });

  it('offers retry when the initial dashboard projection fails', async () => {
    const loadDashboard = vi
      .fn()
      .mockRejectedValueOnce(new PostgresRequestError(500, 'Unable to load PostgreSQL connections'))
      .mockResolvedValue(installedDashboard);
    render(<App client={rootClient()} services={appServices()} loadDashboard={loadDashboard} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to load PostgreSQL connections',
    );
    await userEvent.setup().click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByRole('button', { name: /teardown postgresql/i })).toBeVisible();
  });
});

describe('child App approval and failure states', () => {
  it.each([
    ['link-connection', 'linkConnection'],
    ['unlink-connection', 'unlinkConnection'],
  ] as const)('dispatches %s through the group workflow', async (action, serviceName) => {
    const client = childClient({
      action,
      resource: 'resource-1',
      connection: 'connection-1',
      ...(action === 'link-connection'
        ? {
            labels: {
              custom_deployer_group_id: 'group-a',
              custom_deployer_connection_origin: 'imported',
            },
          }
        : { group: 'group-a' }),
    });
    const result = { connection: { id: 'connection-1' } };
    const services = appServices({
      [serviceName]: vi.fn().mockResolvedValue(result),
    } as Partial<AppServices>);
    render(<App client={client} services={services} />);
    await waitFor(() =>
      expect(services[serviceName]).toHaveBeenCalledWith(
        client.caller,
        'postgres-manager',
        expect.objectContaining({ action }),
      ),
    );
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: true,
        result,
      }),
    );
  });

  it('renders create approval before progress and starts nothing before Approve', async () => {
    const completion = deferred<RPC.CreateConnection>();
    const client = childClient({
      action: 'create-connection',
      resource: 'resource-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
    });
    const services = appServices({
      createConnection: vi.fn(async (deps) => {
        const decision = await deps.requestApproval(createContext);
        if (!decision.allowed)
          throw new PostgresRequestError(499, 'PostgreSQL connection request was cancelled');
        deps.onProgress?.({ phase: 'starting', runId: null });
        return completion.promise;
      }),
    });
    render(<App client={client} services={services} />);
    expect(
      await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
    ).toBeVisible();
    expect(screen.queryByText(/starting postgresql operation/i)).not.toBeInTheDocument();
    expect(client.caller.start).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: /^approve$/i }));
    expect(await screen.findByText(/starting postgresql operation/i)).toBeVisible();
    const createdConnection = {
      connection: { id: 'connection-1' },
      config: {},
    } as RPC.CreateConnection;
    completion.resolve(createdConnection);
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: true,
        result: createdConnection,
      }),
    );
  });

  it('renders delete approval before progress and starts nothing before Reject', async () => {
    const client = childClient({ action: 'delete-connection', connection: 'connection-1' });
    const services = appServices({
      deleteConnection: vi.fn(async (deps) => {
        const decision = await deps.requestApproval(deleteContext);
        if (!decision.allowed)
          throw new PostgresRequestError(499, 'PostgreSQL connection deletion was cancelled');
        throw new Error('test must not approve');
      }),
    });
    render(<App client={client} services={services} />);
    expect(
      await screen.findByRole('dialog', { name: /approve postgresql connection deletion/i }),
    ).toBeVisible();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(client.caller.start).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: /^reject$/i }));
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith(
        expect.objectContaining({ ok: false, error: expect.objectContaining({ status: 499 }) }),
      ),
    );
  });

  it.each(['create-connection', 'delete-connection'] as const)(
    'rejects %s with 499 and zero starts',
    async (action) => {
      const client = childClient({
        action,
        ...(action === 'create-connection' ? { resource: 'resource-1' } : {}),
      });
      const services = appServices({
        createConnection:
          action === 'create-connection'
            ? vi.fn(async (deps) => {
                const decision = await deps.requestApproval(createContext);
                if (!decision.allowed)
                  throw new PostgresRequestError(
                    499,
                    'PostgreSQL connection approval was rejected',
                  );
                throw new Error('test must not approve');
              })
            : vi.fn(),
        deleteConnection:
          action === 'delete-connection'
            ? vi.fn(async (deps) => {
                const decision = await deps.requestApproval(deleteContext);
                if (!decision.allowed)
                  throw new PostgresRequestError(
                    499,
                    'PostgreSQL connection deletion was rejected',
                  );
                throw new Error('test must not approve');
              })
            : vi.fn(),
      });
      render(<App client={client} services={services} />);
      await userEvent.setup().click(await screen.findByRole('button', { name: /^reject$/i }));
      expect(client.caller.start).not.toHaveBeenCalled();
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: false,
        error: { message: expect.any(String), status: 499 },
      });
    },
  );

  it('shows a preflight failure dialog before closing the child request', async () => {
    const client = childClient({ action: 'create-connection', resource: 'resource-1' });
    render(
      <App
        client={client}
        services={appServices({
          createConnection: vi
            .fn()
            .mockRejectedValue(new PostgresRequestError(404, 'PostgreSQL is not installed')),
        })}
      />,
    );
    expect(
      await screen.findByRole('dialog', { name: /postgresql operation failed/i }),
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('PostgreSQL is not installed');
    expect(client.wire.close).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: /^close$/i }));
    expect(client.wire.close).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, error: expect.objectContaining({ status: 404 }) }),
    );
  });

  it('shows invalid child actions before closing with status 400', async () => {
    const client = childClient({ action: 'unsupported-action' });
    render(<App client={client} services={appServices()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported postgresql action/i);
    expect(client.wire.close).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: /^close$/i }));
    expect(client.wire.close).toHaveBeenCalledWith({
      manager: 'postgres-manager',
      ok: false,
      error: { message: 'Unsupported PostgreSQL action', status: 400 },
    });
  });

  it('closes a successful delete with only the deleted connection id', async () => {
    const client = childClient({ action: 'delete-connection', connection: 'connection-1' });
    const services = appServices({
      deleteConnection: vi.fn(async (deps) => {
        const decision = await deps.requestApproval(deleteContext);
        if (!decision.allowed)
          throw new PostgresRequestError(499, 'PostgreSQL connection deletion was rejected');
        return { connection: decision.connectionId };
      }),
    });
    render(<App client={client} services={services} />);
    await userEvent.setup().click(await screen.findByRole('button', { name: /^approve$/i }));
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: true,
        result: { connection: 'connection-1' },
      }),
    );
  });

  it('accepts a multi-connection delete request and closes with all deleted IDs', async () => {
    const ids = ['connection-1', 'connection-2'];
    const client = childClient({ action: 'delete-connection', connections: ids });
    const deleteConnection = vi.fn(async (_deps, request) => ({
      connections: request.metadata.connectionIds,
    }));
    render(<App client={client} services={appServices({ deleteConnection })} />);
    await waitFor(() => expect(deleteConnection).toHaveBeenCalledOnce());
    expect(deleteConnection.mock.calls[0][1].metadata).toEqual({
      action: 'delete-connection',
      connectionIds: ids,
    });
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: true,
        result: { connections: ids },
      }),
    );
  });

  it('creates an exact-username connection through the existing action and response', async () => {
    const client = childClient({
      action: 'create-connection',
      resource: 'resource-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
      username: 'orders_app',
    });
    const result = { connection: { id: 'connection-1' } } as RPC.CreateConnection;
    const createConnection = vi.fn(async (deps, request) => {
      const decision = await deps.requestApproval({
        ...createContext,
        requestedUsername: request.requestedUsername,
      });
      if (!decision.allowed)
        throw new PostgresRequestError(499, 'PostgreSQL connection approval was rejected');
      return result;
    });
    render(<App client={client} services={appServices({ createConnection })} />);
    expect(await screen.findByText('orders_app')).toBeVisible();
    expect(createConnection.mock.calls[0][1]).toMatchObject({ requestedUsername: 'orders_app' });
    await userEvent.setup().click(screen.getByRole('button', { name: /^approve$/i }));
    await waitFor(() =>
      expect(client.wire.close).toHaveBeenCalledWith({
        manager: 'postgres-manager',
        ok: true,
        result,
      }),
    );
  });

  it('lets the operator enter an optional username for an unconfigured create request', async () => {
    const client = childClient({ action: 'create-connection', resource: 'resource-1' });
    const createConnection = vi.fn(async (deps, request) => {
      const decision = await deps.requestApproval({
        callingManagerId: request.callingManagerId,
        requestedAccess: request.metadata.requestedAccess,
        callerLabels: request.metadata.labels,
        databaseNames: [],
      });
      expect(decision).toMatchObject({
        allowed: true,
        access: { scope: 'database', operation: 'create', database: 'orders' },
        requestedUsername: 'orders_app',
      });
      return { connection: { id: 'connection-1' } } as RPC.CreateConnection;
    });
    render(<App client={client} services={appServices({ createConnection })} />);
    const user = userEvent.setup();

    const database = await screen.findByLabelText('New database name');
    await user.type(database, 'orders');
    await user.type(screen.getByLabelText('PostgreSQL username (optional)'), 'orders_app');
    await user.click(screen.getByRole('button', { name: /^approve$/i }));

    await waitFor(() => expect(createConnection).toHaveBeenCalledOnce());
    expect(client.wire.close).toHaveBeenCalledWith({
      manager: 'postgres-manager',
      ok: true,
      result: { connection: { id: 'connection-1' } },
    });
  });

  it('clears the owner username draft when changing database access mode', async () => {
    const client = childClient({ action: 'create-connection', resource: 'resource-1' });
    const createConnection = vi.fn(async (deps) => {
      await deps.requestApproval({
        callingManagerId: 'consumer-1',
        requestedAccess: null,
        callerLabels: {},
        databaseNames: ['orders'],
      });
      return { connection: { id: 'connection-1' } } as RPC.CreateConnection;
    });
    render(<App client={client} services={appServices({ createConnection })} />);
    const user = userEvent.setup();

    const username = await screen.findByLabelText('PostgreSQL username (optional)');
    await user.type(username, 'orders_app');
    await user.selectOptions(screen.getByLabelText('Database action'), 'existing');
    await user.selectOptions(screen.getByLabelText('Database action'), 'create');
    expect(screen.getByLabelText('PostgreSQL username (optional)')).toHaveValue('');
  });

  it('closes a rejected exact-username create request with status 499 exactly once', async () => {
    const client = childClient({
      action: 'create-connection',
      resource: 'resource-1',
      scope: 'database',
      operation: 'create',
      database: 'orders',
      username: 'orders_app',
    });
    const createConnection = vi.fn(async (deps, request) => {
      const decision = await deps.requestApproval({
        ...createContext,
        requestedUsername: request.requestedUsername,
      });
      if (!decision.allowed)
        throw new PostgresRequestError(499, 'PostgreSQL connection approval was rejected');
      throw new Error('test must not approve');
    });
    render(<App client={client} services={appServices({ createConnection })} />);
    expect(await screen.findByText('orders_app')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: /^reject$/i }));
    await waitFor(() => expect(client.wire.close).toHaveBeenCalledOnce());
    expect(client.wire.close).toHaveBeenCalledWith({
      manager: 'postgres-manager',
      ok: false,
      error: {
        message: 'PostgreSQL connection approval was rejected',
        status: 499,
      },
    });
  });

  it('rejects the retired purpose-based create request envelope', async () => {
    const client = childClient({
      purpose: 'createConnection',
      resourceId: 'resource-1',
      settings: { mode: 'simple', database: 'orders' },
    });
    render(<App client={client} services={appServices()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported postgresql action/i);
    await userEvent.setup().click(screen.getByRole('button', { name: /^close$/i }));
    expect(client.wire.close).toHaveBeenCalledWith({
      manager: 'postgres-manager',
      ok: false,
      error: { message: 'Unsupported PostgreSQL action', status: 400 },
    });
  });

  it('sanitizes unknown child errors', async () => {
    const client = childClient({ action: 'create-connection', resource: 'resource-1' });
    render(
      <App
        client={client}
        services={appServices({
          createConnection: vi
            .fn()
            .mockRejectedValue(new Error('password=secret SELECT * FROM users')),
        })}
      />,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('PostgreSQL manager operation failed');
    expect(alert).not.toHaveTextContent(/secret|password|select/i);
    expect(client.wire.close).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: /^close$/i }));
    expect(client.wire.close).toHaveBeenCalledWith({
      manager: 'postgres-manager',
      ok: false,
      error: { message: 'PostgreSQL manager operation failed', status: 500 },
    });
  });

  it('turns null child metadata into a safe call failure without invoking a workflow', async () => {
    const client = childClient(null as unknown as Record<string, unknown>);
    const services = appServices();
    render(<App client={client} services={services} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid PostgreSQL manager request',
    );
    expect(services.createConnection).not.toHaveBeenCalled();
    expect(client.caller.start).not.toHaveBeenCalled();
  });

  it('disposes and resolves a pending approval on unmount', async () => {
    const client = childClient({ action: 'create-connection', resource: 'resource-1' });
    const services = appServices({
      createConnection: vi.fn(async (deps) => {
        const decision = await deps.requestApproval(createContext);
        if (!decision.allowed)
          throw new PostgresRequestError(499, 'PostgreSQL connection approval was rejected');
        throw new Error('test must not approve');
      }),
    });
    const view = render(<App client={client} services={services} />);
    expect(
      await screen.findByRole('dialog', { name: /approve postgresql connection/i }),
    ).toBeVisible();
    view.unmount();
    await waitFor(() => expect(client.wire.close).toHaveBeenCalled());
    expect(client.dispose).toHaveBeenCalledOnce();
  });
});
