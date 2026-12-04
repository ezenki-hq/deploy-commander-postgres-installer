import type { Wire, RPC } from '@ezenki/deploy-commander-installer-interface';
import {
  createCoreActions,
  createConnectionSelectionController,
} from '@ezenki/deploy-commander-manager-sdk-core';
import type {
  ConnectionConsumerActions,
  ConnectionResourceQuery,
  ConnectionSelectionController,
  ConnectionSelectionState,
  ConnectionSummary,
} from '@ezenki/deploy-commander-manager-sdk-core';

export type PostgresDatabaseRequest = {
  database: string;
  username?: string;
  labels?: Record<string, string>;
};
export type PostgresConnectionSettings = PostgresDatabaseRequest & { mode: 'simple' };
export type PostgresConnectionRequestResult =
  | { kind: 'cancelled' }
  | { kind: 'created'; connection: ConnectionSummary; connections: ConnectionSummary[] };
export type PostgresConnectionOptions = {
  resourceId?: string;
  settings?: PostgresConnectionSettings;
};

const PAGE_SIZE = 50;
export type PostgresConnectionBlockData = { connectionIds: readonly string[] };
export type PostgresConnectionBlockController = Omit<
  ConnectionSelectionController,
  'configure' | 'create'
> & {
  configure(configuration: PostgresConnectionBlockConfiguration): void;
  create(request?: PostgresDatabaseRequest): Promise<void>;
};
export type PostgresConnectionBlockConfiguration = PostgresConnectionOptions & {
  wire: Wire;
  data: PostgresConnectionBlockData;
  onDataChange(next: PostgresConnectionBlockData): void;
};

export function createPostgresConnectionActions(
  wire: Wire,
  options: PostgresConnectionOptions = {},
  getRequestOverride: () => PostgresDatabaseRequest | undefined = () => undefined,
): ConnectionConsumerActions & {
  requestConnection(
    resourceId: string,
    request?: PostgresDatabaseRequest,
  ): Promise<PostgresConnectionRequestResult>;
} {
  const core = createCoreActions(wire);
  async function resources(
    query: ConnectionResourceQuery,
  ): Promise<Awaited<ReturnType<ConnectionConsumerActions['getResources']>>> {
    const filters = 'filters' in query ? (query.filters ?? {}) : undefined;
    const queryResourceId = 'resourceId' in query ? query.resourceId : undefined;
    if (options.resourceId && queryResourceId && options.resourceId !== queryResourceId) return [];
    const requiredId = options.resourceId ?? queryResourceId;
    const rows: RPC.ResourceItem[] = [];
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const page = await core.getResources({
        ...filters,
        type: 'postgres',
        limit: PAGE_SIZE,
        offset,
      });
      if (
        page.offset !== offset ||
        !Number.isSafeInteger(page.total) ||
        page.total < offset ||
        (page.items.length === 0 && page.total > offset)
      )
        throw new Error('Malformed PostgreSQL resource response');
      const eligiblePageItems = page.items.filter(
        (item) => item.type === 'postgres' && !item.external,
      );
      if (requiredId) {
        const match = eligiblePageItems.find((item) => item.id === requiredId);
        if (match) return [match];
      }
      rows.push(...eligiblePageItems);
      total = page.total;
      offset += page.items.length;
    }
    return rows.filter((item) => !requiredId || item.id === requiredId);
  }
  async function currentManager(): Promise<string> {
    const result = await wire.sendRPC({ request: 'getManager', payload: {} });
    if (!result.ok || typeof result.result !== 'string' || !result.result.trim())
      throw new Error('Unable to verify consumer manager');
    return result.result;
  }
  async function allConnections(resourceId: string, manager: string) {
    const rows: ConnectionSummary[] = [];
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const page = await core.getConnections({
        resource: resourceId,
        manager,
        limit: PAGE_SIZE,
        offset,
      });
      if (
        page.offset !== offset ||
        !Number.isSafeInteger(page.total) ||
        page.total < offset ||
        (page.items.length === 0 && page.total > offset)
      )
        throw new Error('Malformed PostgreSQL connection response');
      rows.push(
        ...page.items.filter((item) => item.resource === resourceId && item.manager === manager),
      );
      total = page.total;
      offset += page.items.length;
    }
    return rows;
  }
  return {
    async getResources(query) {
      const manager = await currentManager();
      return (await resources(query)).filter(
        (item) =>
          item.type === 'postgres' &&
          item.name === 'postgres' &&
          !item.external &&
          item.manager !== manager,
      );
    },
    async getConnections(resourceId: string) {
      const manager = await currentManager();
      if (options.resourceId) {
        if (options.resourceId !== resourceId) return [];
        const resource = (await resources({ resourceId })).find(
          (item) =>
            item.type === 'postgres' &&
            item.name === 'postgres' &&
            !item.external &&
            item.manager !== manager,
        );
        if (!resource) return [];
      }
      return allConnections(resourceId, manager);
    },
    async getConnection(id: string) {
      const manager = await currentManager();
      const connection = (await core.getConnection(id)).connection;
      if (connection.manager !== manager || !connection.resource)
        throw new Error('PostgreSQL connection is not authorized');
      if (options.resourceId && options.resourceId !== connection.resource)
        throw new Error('PostgreSQL resource is unavailable');
      const resource = (await resources({ resourceId: connection.resource })).find(
        (item) => item.id === connection.resource && item.name === 'postgres',
      );
      if (!resource || resource.manager === manager)
        throw new Error('PostgreSQL resource is unavailable');
      return connection;
    },
    async requestConnection(resourceId: string, request?: PostgresDatabaseRequest) {
      if (options.resourceId && options.resourceId !== resourceId)
        throw new Error('PostgreSQL resource is not available');
      const resource = (await resources({ resourceId })).find(
        (row) =>
          row.id === resourceId &&
          row.type === 'postgres' &&
          row.name === 'postgres' &&
          !row.external,
      );
      if (!resource) throw new Error('PostgreSQL resource is not available');
      const manager = await currentManager();
      if (resource.manager === manager)
        throw new Error('Cannot request a connection to a resource owned by this manager');
      const requestSettings = request ?? getRequestOverride() ?? options.settings;
      if (requestSettings && !requestSettings.database.trim())
        throw new Error('A PostgreSQL database name is required');
      const metadata = {
        action: 'create-connection',
        resource: resourceId,
        ...(requestSettings
          ? {
              scope: 'database',
              operation: 'create',
              database: requestSettings.database,
              ...(requestSettings.username !== undefined
                ? { username: requestSettings.username }
                : {}),
              ...(requestSettings.labels ? { labels: requestSettings.labels } : {}),
            }
          : {}),
      };
      const child = await wire.startInterface({ manager: resource.manager, metadata });
      const response = await child.close;
      if (!response.ok && response.error?.status === 499) return { kind: 'cancelled' as const };
      if (!response.ok)
        throw new Error(response.error?.message ?? 'PostgreSQL connection request failed');
      const result = response.result as {
        connection?: ConnectionSummary;
      };
      const connectionId =
        result.connection?.resource === resourceId ? result.connection.id : undefined;
      if (!connectionId) throw new Error('PostgreSQL manager returned an invalid connection');
      const connections = await allConnections(resourceId, manager);
      const connection = connections.find((item) => item.id === connectionId);
      if (!connection) throw new Error('Created PostgreSQL connection is not authorized');
      return { kind: 'created' as const, connection, connections };
    },
    async deleteConnection() {
      throw new Error('Connection blocks remove selection without deleting owner data');
    },
  };
}

export function createPostgresConnectionBlockController(
  onStateChange: (state: ConnectionSelectionState) => void,
): PostgresConnectionBlockController {
  let active: ConnectionSelectionController | undefined;
  let activeWire: Wire | undefined;
  let activePin: string | undefined;
  let configuredSettings: PostgresConnectionSettings | undefined;
  let settingsKey: string | undefined;
  let settingsRevision = 0;
  let generation = 0;
  let attempt:
    | { request: PostgresDatabaseRequest | undefined; revision: number; generation: number }
    | undefined;
  return {
    configure(configuration: PostgresConnectionBlockConfiguration) {
      configuredSettings = configuration.settings;
      const labels = configuredSettings?.labels ?? {};
      const key = configuredSettings
        ? JSON.stringify([
            configuredSettings.database,
            configuredSettings.username,
            Object.keys(labels)
              .sort()
              .map((name) => [name, labels[name]]),
          ])
        : undefined;
      if (settingsKey !== key) {
        settingsKey = key;
        settingsRevision++;
      }
      if (!active || activeWire !== configuration.wire || activePin !== configuration.resourceId) {
        active?.dispose();
        attempt = undefined;
        generation++;
        activeWire = configuration.wire;
        activePin = configuration.resourceId;
        const activeGeneration = generation;
        const actions = createPostgresConnectionActions(configuration.wire, {
          resourceId: activePin,
        });
        active = createConnectionSelectionController(
          {
            ...actions,
            async requestConnection(resourceId) {
              const submitted = attempt;
              if (!submitted || submitted.generation !== activeGeneration)
                return { kind: 'cancelled' };
              try {
                const result = await actions.requestConnection(resourceId, submitted.request);
                if (submitted.revision === settingsRevision) return result;
              } catch (error) {
                if (submitted.revision === settingsRevision) throw error;
              }
              // The child used older settings. Keep the picker and discard its result.
              return { kind: 'cancelled' };
            },
          },
          onStateChange,
        );
      }
      active.configure({
        resource: configuration.resourceId
          ? { resourceId: configuration.resourceId }
          : { filters: { type: 'postgres' } },
        data: configuration.data,
        onDataChange: configuration.onDataChange,
        autoSelectSingleConnection: true,
      });
    },
    chooseResource(id) {
      active?.chooseResource(id);
    },
    select(id) {
      active?.select(id);
    },
    remove(id) {
      active?.remove(id);
    },
    create(request) {
      if (!active || attempt) return Promise.resolve();
      const controller = active;
      const values = request ?? configuredSettings;
      const submitted = {
        request: values
          ? { ...values, ...(values.labels ? { labels: { ...values.labels } } : {}) }
          : undefined,
        revision: settingsRevision,
        generation,
      };
      attempt = submitted;
      return Promise.resolve(controller.create()).finally(() => {
        if (attempt === submitted) attempt = undefined;
      });
    },
    delete(id) {
      return active?.delete(id) ?? Promise.resolve();
    },
    dispose() {
      active?.dispose();
      attempt = undefined;
      generation++;
      active = undefined;
      activeWire = undefined;
      activePin = undefined;
      configuredSettings = undefined;
      settingsKey = undefined;
    },
  };
}
