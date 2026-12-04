import { randomUUID } from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXACT_DATABASE_PROVISION_SCRIPT, ROLE_CLEANUP_SCRIPT } from './plans';

const enabled = process.env.POSTGRES_EXACT_ROLE_TEST === '1';
const container = `postgres-exact-${randomUUID().slice(0, 8)}`;
const network = `postgres-exact-net-${randomUUID().slice(0, 8)}`;
const adminPassword = `admin-${randomUUID()}`;
const databaseOwner = `dc_db_${randomUUID().replace(/-/g, '').slice(0, 32)}`;

function docker(args: string[], options: { encoding?: 'utf8'; allowFailure?: boolean } = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (!options.allowFailure && result.status !== 0) {
    throw new Error(`docker ${args[0]} failed: ${result.stderr || result.stdout}`);
  }
  return result;
}

function sql(query: string): string {
  return execFileSync(
    'docker',
    ['exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'postgres', '-c', query],
    { encoding: 'utf8' },
  ).trim();
}

function provisionArgs(input: {
  username: string;
  password: string;
  claim: string;
  reservation: string;
  database?: string;
}) {
  return [
    'exec',
    '-i',
    '-e',
    `PGHOST=127.0.0.1`,
    '-e',
    'PGPORT=5432',
    '-e',
    'PGUSER=postgres',
    '-e',
    `PGPASSWORD=${adminPassword}`,
    '-e',
    'PGDATABASE=postgres',
    '-e',
    'PGCONNECT_TIMEOUT=5',
    '-e',
    `TARGET_DATABASE=${input.database ?? 'orders'}`,
    '-e',
    `TARGET_USERNAME=${input.username}`,
    '-e',
    `TARGET_PASSWORD=${input.password}`,
    '-e',
    `DATABASE_OWNER=${databaseOwner}`,
    '-e',
    `CLAIM_KEY=${input.claim}`,
    '-e',
    `RESERVATION=${input.reservation}`,
    container,
    'sh',
    '-ceu',
    EXACT_DATABASE_PROVISION_SCRIPT,
  ];
}

function runProvision(input: {
  username: string;
  password: string;
  claim: string;
  reservation: string;
  database?: string;
}) {
  return spawnSync('docker', provisionArgs(input), { encoding: 'utf8' });
}

function runProvisionAsync(input: {
  username: string;
  password: string;
  claim: string;
  reservation: string;
  database?: string;
}) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>(
    (resolve, reject) => {
      const child = spawn('docker', provisionArgs(input));
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (data: Buffer) => {
        stdout += data.toString();
      });
      child.stderr.on('data', (data: Buffer) => {
        stderr += data.toString();
      });
      child.on('error', reject);
      child.on('close', (status) => resolve({ status, stdout, stderr }));
    },
  );
}

function auth(username: string, password: string, database = 'orders') {
  return spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      network,
      '-e',
      `PGPASSWORD=${password}`,
      'postgres:15',
      'psql',
      '-XAt',
      '-h',
      'postgres',
      '-U',
      username,
      '-d',
      database,
      '-c',
      'select current_database()',
    ],
    { encoding: 'utf8' },
  );
}

function runRoleCleanup(username: string) {
  return spawnSync(
    'docker',
    [
      'exec',
      '-i',
      '-e',
      'PGHOST=127.0.0.1',
      '-e',
      'PGPORT=5432',
      '-e',
      'PGUSER=postgres',
      '-e',
      `PGPASSWORD=${adminPassword}`,
      '-e',
      'PGDATABASE=postgres',
      '-e',
      'PGCONNECT_TIMEOUT=5',
      '-e',
      `TARGET_USERNAME=${username}`,
      container,
      'sh',
      '-ceu',
      ROLE_CLEANUP_SCRIPT,
    ],
    { encoding: 'utf8' },
  );
}

describe.skipIf(!enabled)('PostgreSQL 15 exact login provision integration', () => {
  beforeAll(() => {
    execFileSync('docker', ['network', 'create', network], { encoding: 'utf8' });
    execFileSync(
      'docker',
      [
        'run',
        '--detach',
        '--rm',
        '--name',
        container,
        '--network',
        network,
        '--network-alias',
        'postgres',
        '-e',
        `POSTGRES_PASSWORD=${adminPassword}`,
        'postgres:15',
      ],
      { encoding: 'utf8' },
    );
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      const ready = spawnSync('docker', ['exec', container, 'pg_isready', '-U', 'postgres']);
      if (ready.status === 0) return;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
    throw new Error('PostgreSQL 15 container did not become ready');
  }, 90_000);

  afterAll(() => {
    docker(['rm', '--force', container], { allowFailure: true });
    docker(['network', 'rm', network], { allowFailure: true });
  });

  it('creates an authenticated fixed login with database and schema access', () => {
    const result = runProvision({
      username: 'orders_app',
      password: 'orders-secret-1',
      claim: 'a'.repeat(32),
      reservation: 'b'.repeat(32),
    });
    expect(result.status).toBe(0);
    const auth = spawnSync(
      'docker',
      [
        'exec',
        '-e',
        'PGPASSWORD=orders-secret-1',
        container,
        'psql',
        '-XAt',
        '-h',
        '127.0.0.1',
        '-U',
        'orders_app',
        '-d',
        'orders',
        '-c',
        'select current_database()',
      ],
      { encoding: 'utf8' },
    );
    expect(auth.status).toBe(0);
    expect(auth.stdout.trim()).toBe('orders');
    const replay = runProvision({
      username: 'orders_app',
      password: 'orders-secret-replay',
      claim: 'a'.repeat(32),
      reservation: 'b'.repeat(32),
    });
    expect(replay.status).toBe(48);
  });

  it('allows exactly one password when distinct claims race for the same role name', async () => {
    const inputs = [
      {
        username: 'race_login',
        password: 'race-secret-a',
        claim: '2'.repeat(64),
        reservation: '3'.repeat(64),
      },
      {
        username: 'race_login',
        password: 'race-secret-b',
        claim: '4'.repeat(64),
        reservation: '5'.repeat(64),
      },
    ];
    const results = await Promise.all(inputs.map(runProvisionAsync));
    expect(results.filter((result) => result.status === 0)).toHaveLength(1);
    expect(results.filter((result) => result.status === 48)).toHaveLength(1);
    const authResults = inputs.map((input) => auth(input.username, input.password).status === 0);
    expect(authResults.filter(Boolean)).toHaveLength(1);
  });

  it('allows one exact name to claim a logical identity when competing names race', async () => {
    const results = await Promise.all([
      runProvisionAsync({
        username: 'logical_name_a',
        password: 'logical-secret-a',
        claim: '1'.repeat(64),
        reservation: '2'.repeat(64),
      }),
      runProvisionAsync({
        username: 'logical_name_b',
        password: 'logical-secret-b',
        claim: '1'.repeat(64),
        reservation: '3'.repeat(64),
      }),
    ]);
    expect(results.filter((result) => result.status === 0)).toHaveLength(1);
    expect(results.filter((result) => result.status === 48)).toHaveLength(1);
    expect(
      ['logical_name_a', 'logical_name_b']
        .map((name) => sql(`SELECT rolname FROM pg_roles WHERE rolname='${name}' AND rolcanlogin`))
        .filter(Boolean),
    ).toHaveLength(1);
  });

  it('serializes two finalizations of the same claim so exactly one password works', async () => {
    const inputs = [
      {
        username: 'same_claim_login',
        password: 'same-secret-a',
        claim: '6'.repeat(64),
        reservation: '7'.repeat(64),
      },
      {
        username: 'same_claim_login',
        password: 'same-secret-b',
        claim: '6'.repeat(64),
        reservation: '7'.repeat(64),
      },
    ];
    const results = await Promise.all(inputs.map(runProvisionAsync));
    expect(results.filter((result) => result.status === 0)).toHaveLength(1);
    expect(results.filter((result) => result.status === 48)).toHaveLength(1);
    expect(
      inputs.map((input) => auth(input.username, input.password).status === 0).filter(Boolean),
    ).toHaveLength(1);
  });

  it('keeps peer logins and their shared managed database after role-only cleanup', () => {
    const one = runProvision({
      username: 'shared_peer_one',
      password: 'peer-one-secret',
      claim: '8'.repeat(64),
      reservation: '9'.repeat(64),
    });
    const two = runProvision({
      username: 'shared_peer_two',
      password: 'peer-two-secret',
      claim: 'a'.repeat(64),
      reservation: 'b'.repeat(64),
    });
    expect(one.status).toBe(0);
    expect(two.status).toBe(0);
    expect(runRoleCleanup('shared_peer_one').status).toBe(0);
    expect(auth('shared_peer_two', 'peer-two-secret').status).toBe(0);
    expect(sql("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname='orders')")).toBe('t');
  });

  it('preserves an unmanaged role and its known password on collision', () => {
    sql("CREATE ROLE unmanaged_login LOGIN CREATEDB PASSWORD 'unmanaged-known-password'");
    const result = runProvision({
      username: 'unmanaged_login',
      password: 'must-not-replace',
      claim: 'c'.repeat(32),
      reservation: 'd'.repeat(32),
    });
    expect(result.status).toBe(48);
    expect(`${result.stdout}${result.stderr}`).toContain('POSTGRES_MANAGER_ERROR: role-collision');
    expect(
      sql("SELECT rolcanlogin AND rolcreatedb FROM pg_roles WHERE rolname='unmanaged_login'"),
    ).toBe('t');
    const auth = spawnSync(
      'docker',
      [
        'exec',
        '-e',
        'PGPASSWORD=unmanaged-known-password',
        container,
        'psql',
        '-XAt',
        '-h',
        '127.0.0.1',
        '-U',
        'unmanaged_login',
        '-d',
        'postgres',
        '-c',
        'select 1',
      ],
      { encoding: 'utf8' },
    );
    expect(auth.status).toBe(0);
  });

  it('resumes an exact stamped NOLOGIN reservation and rejects another claimant', () => {
    const username = 'recover_login';
    const claim = 'e'.repeat(32);
    const reservation = 'f'.repeat(32);
    sql(
      `CREATE ROLE ${username} NOLOGIN; COMMENT ON ROLE ${username} IS 'dc-exact-v1:${claim}:${reservation}'`,
    );
    const recovered = runProvision({ username, password: 'recovered-secret', claim, reservation });
    expect(recovered.status).toBe(0);
    expect(sql(`SELECT rolcanlogin FROM pg_roles WHERE rolname='${username}'`)).toBe('t');
    const conflict = runProvision({
      username: 'different_login',
      password: 'other-secret',
      claim,
      reservation: '1'.repeat(32),
    });
    expect(conflict.status).toBe(48);
    expect(`${conflict.stdout}${conflict.stderr}`).toContain(
      'POSTGRES_MANAGER_ERROR: role-collision',
    );
  });

  it('leaves an unmanaged database owner and ACL unchanged when the name collides', () => {
    sql("CREATE ROLE outside_db_owner LOGIN PASSWORD 'outside-password'");
    sql('CREATE DATABASE outside_database OWNER outside_db_owner');
    const before = sql(
      "SELECT pg_get_userbyid(datdba) || '|' || coalesce(array_to_string(datacl, ','), '') FROM pg_database WHERE datname='outside_database'",
    );
    const result = runProvision({
      username: 'outside_db_client',
      password: 'client-secret',
      claim: 'c'.repeat(64),
      reservation: 'd'.repeat(64),
      database: 'outside_database',
    });
    expect(result.status).toBe(45);
    expect(`${result.stdout}${result.stderr}`).toContain(
      'POSTGRES_MANAGER_ERROR: database-collision',
    );
    const after = sql(
      "SELECT pg_get_userbyid(datdba) || '|' || coalesce(array_to_string(datacl, ','), '') FROM pg_database WHERE datname='outside_database'",
    );
    expect(after).toBe(before);
  });
});
