import { useEffect, useState } from 'react';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createWire } from '@ezenki/deploy-commander-installer-interface';
import { ConfigurationSection } from '@ezenki/deploy-commander-manager-sdk-react';
import { PostgresConnectionBlock } from '@ezenki/deploy-commander-postgres-connection-react';
import type {
  PostgresConnectionBlockData,
  PostgresDatabaseRequest,
} from '@ezenki/deploy-commander-postgres-connection-react';

type Props = { embedded: boolean };
type Settings = { mode: 'owner' | 'prompt' | 'manager'; database: string; username: string };
const requestDescriptions: Record<Settings['mode'], string> = {
  owner:
    'Choose access in the PostgreSQL manager. For a new database, you can also set a username.',
  prompt: 'Database and optional username fields appear above Create in the block.',
  manager: 'Create sends the database and optional username above to PostgreSQL for approval.',
};

export default function App({ embedded }: Props) {
  const [wire, setWire] = useState<Wire>();
  const [data, setData] = useState<PostgresConnectionBlockData>({ connectionIds: [] });
  const [settings, setSettings] = useState<Settings>({
    mode: 'owner',
    database: 'connection_block_test',
    username: '',
  });

  useEffect(() => {
    if (!embedded) return;
    const activeWire = createWire(async () => ({
      ok: false,
      error: { message: 'Unsupported manager request' },
    }));
    setWire(activeWire);
    return () => activeWire.end();
  }, [embedded]);

  if (!embedded)
    return (
      <main className="dcmsdk-installer-shell">
        <div className="dcmsdk-installer-content">
          <h1>PostgreSQL connection test</h1>
          <p>Open this manager inside Deploy Commander to connect to a PostgreSQL resource.</p>
        </div>
      </main>
    );

  const { mode } = settings;
  const database = settings.database.trim();
  const missingDatabase = mode === 'manager' && !database;
  const request: 'prompt' | PostgresDatabaseRequest | undefined =
    mode === 'prompt'
      ? 'prompt'
      : mode === 'manager'
        ? {
            database,
            ...(settings.username.trim() ? { username: settings.username } : {}),
          }
        : undefined;

  return (
    <main className="dcmsdk-installer-shell">
      <div className="dcmsdk-installer-content">
        <h1 className="dcmsdk-installer-title">PostgreSQL connection test</h1>
        <ConfigurationSection<Settings>
          title="Connection request"
          data={settings}
          onDataChange={setSettings}
        >
          {({ data: form, setData: setForm }) => (
            <div className="dcmsdk-field">
              <label className="dcmsdk-label" htmlFor="request-mode">
                Request mode
              </label>
              <select
                id="request-mode"
                className="dcmsdk-input"
                value={form.mode}
                onChange={(event) =>
                  setForm({ ...form, mode: event.currentTarget.value as Settings['mode'] })
                }
              >
                <option value="owner">Configure in PostgreSQL manager</option>
                <option value="prompt">Ask in the connection block</option>
                <option value="manager">Supply values from this manager</option>
              </select>
              {form.mode === 'manager' && (
                <>
                  <label className="dcmsdk-label" htmlFor="database">
                    Database
                  </label>
                  <input
                    id="database"
                    className="dcmsdk-input"
                    value={form.database}
                    onChange={(event) => setForm({ ...form, database: event.currentTarget.value })}
                  />
                  <label className="dcmsdk-label" htmlFor="username">
                    Username (optional)
                  </label>
                  <input
                    id="username"
                    className="dcmsdk-input"
                    value={form.username}
                    onChange={(event) => setForm({ ...form, username: event.currentTarget.value })}
                  />
                </>
              )}
            </div>
          )}
        </ConfigurationSection>
        <p>{requestDescriptions[mode]}</p>
        {missingDatabase && <p role="alert">Enter a database name to request a connection.</p>}
        {wire && (
          <div hidden={missingDatabase}>
            <PostgresConnectionBlock
              wire={wire}
              request={request}
              data={data}
              onDataChange={setData}
            />
          </div>
        )}
        <p>Selected connection: {data.connectionIds[0] ?? 'None'}</p>
      </div>
    </main>
  );
}
