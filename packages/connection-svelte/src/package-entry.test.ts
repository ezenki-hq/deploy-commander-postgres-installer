// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { PostgresConnectionBlock } from '../dist/index.js';

afterEach(() => {
  document.body.innerHTML = '';
});

it('mounts the built public entry with the consumer Svelte runtime', async () => {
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
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getConnections')
        return { ok: true, result: { items: [], limit: 50, offset: 0, total: 0 } };
      throw new Error(`Unexpected request: ${request}`);
    }),
    startInterface: vi.fn(),
  } as unknown as Wire;
  let component: ReturnType<typeof mount>;
  expect(() => {
    component = mount(PostgresConnectionBlock, {
      target: document.body,
      props: { wire, data: { connectionIds: [] }, request: 'prompt', onDataChange: vi.fn() },
    });
  }).not.toThrow();
  await vi.waitFor(() => expect(document.querySelector('input')).toBeTruthy());
  expect(document.body.textContent).toContain('Create PostgreSQL connection');
  unmount(component!);
});
