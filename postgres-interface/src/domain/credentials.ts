import type { AccessRequest } from './requests';

export type AdminCredentials = {
  username: string;
  password: string;
};

export type LoginCredentials = {
  username: string;
  password: string;
};

export type LoginIdentity = {
  callerId: string;
  resourceId: string;
  groupId?: string;
  access: AccessRequest;
};

export type ExactLoginIdentity = { fingerprint: string; claimKey: string; reservation: string };

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
}

function accessIdentity(access: AccessRequest): string {
  return access.scope === 'database'
    ? [access.scope, access.database].join('|')
    : [access.scope, String(access.superuser)].join('|');
}

function canonicalIdentity(parts: string[]): Uint8Array {
  return new TextEncoder().encode(parts.map((part) => `${part.length}:${part}`).join('|'));
}

async function identityDigest(parts: string[], bytesToKeep = 16): Promise<string> {
  const bytes = canonicalIdentity(parts);
  const input = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest).slice(0, bytesToKeep), (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('');
}

export function generateAdminCredentials(): AdminCredentials {
  return {
    username: `dc_admin_${randomHex(16)}`,
    password: randomHex(32),
  };
}

export async function generateLoginCredentials(identity: LoginIdentity): Promise<LoginCredentials> {
  const identityParts = [identity.callerId, identity.resourceId, accessIdentity(identity.access)];
  if (identity.groupId !== undefined) identityParts.push(identity.groupId);
  const suffix = await identityDigest(identityParts);
  return {
    username: `dc_user_${suffix}`,
    password: randomHex(32),
  };
}

export async function databaseOwnerRole(resourceId: string, database: string): Promise<string> {
  return `dc_db_${await identityDigest([resourceId, database])}`;
}

export async function exactLoginIdentity(
  identity: LoginIdentity,
  username: string,
  labels: Readonly<Record<string, string>>,
): Promise<ExactLoginIdentity> {
  const access = accessIdentity(identity.access);
  const group = identity.groupId ?? '';
  const claimKey = await identityDigest(
    ['postgres-exact-claim-v1', identity.resourceId, identity.callerId, access, group],
    32,
  );
  const fingerprint = await identityDigest(['postgres-exact-login-v1', claimKey, username], 32);
  const labelIdentity = Object.entries(labels)
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([key, value]) => [key, value]);
  const reservation = await identityDigest(
    ['postgres-exact-reservation-v1', fingerprint, ...labelIdentity],
    32,
  );
  return { fingerprint, claimKey, reservation };
}
