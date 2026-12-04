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

export type PostgresConnectionSettings = {
  mode: 'simple';
  database: string;
  username?: string;
  labels?: Record<string, string>;
};
export type PostgresConnectionOptions = {
  resourceId?: string;
  settings?: PostgresConnectionSettings;
};

const PAGE_SIZE = 50;
export type PostgresConnectionBlockData = { connectionIds: readonly string[] };
export type PostgresConnectionBlockController = Omit<ConnectionSelectionController, 'configure'> & {
  configure(configuration: PostgresConnectionBlockConfiguration): void;
};
export type PostgresConnectionBlockConfiguration = PostgresConnectionOptions & {
  wire: Wire;
  data: PostgresConnectionBlockData;
  onDataChange(next: PostgresConnectionBlockData): void;
};

export function createPostgresConnectionActions(
  wire: Wire,
  options: PostgresConnectionOptions = {},
): ConnectionConsumerActions {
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
    async requestConnection(resourceId: string) {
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
      const metadata = {
        action: 'create-connection',
        resource: resourceId,
        ...(options.settings
          ? {
              scope: 'database',
              operation: 'create',
              database: options.settings.database,
              ...(options.settings.username !== undefined
                ? { username: options.settings.username }
                : {}),
              ...(options.settings.labels ? { labels: options.settings.labels } : {}),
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
  let activeKey = '';
  return {
    configure(configuration: PostgresConnectionBlockConfiguration) {
      const key = JSON.stringify({
        resourceId: configuration.resourceId,
        settings: configuration.settings,
      });
      if (!active || activeWire !== configuration.wire || activeKey !== key) {
        active?.dispose();
        activeWire = configuration.wire;
        activeKey = key;
        active = createConnectionSelectionController(
          createPostgresConnectionActions(configuration.wire, configuration),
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
    create() {
      return active?.create() ?? Promise.resolve();
    },
    delete(id) {
      return active?.delete(id) ?? Promise.resolve();
    },
    dispose() {
      active?.dispose();
      active = undefined;
      activeWire = undefined;
      activeKey = '';
    },
  };
}
