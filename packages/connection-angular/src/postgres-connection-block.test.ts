// @vitest-environment jsdom
import 'zone.js';
import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from '@angular/platform-browser-dynamic/testing';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { PostgresConnectionBlock } from './postgres-connection-block.js';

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
function fakeWire() {
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResource')
        return {
          ok: true,
          result: {
            resource,
            config: {
              id: 'pg-1',
              manager: 'owner',
              agent: 'agent',
              resource_type: 'postgres',
              name: 'postgres',
              metadata: {},
            },
          },
        };
      if (request === 'getResources')
        return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } };
      if (request === 'getConnections')
        return { ok: true, result: { items: [connection], limit: 50, offset: 0, total: 1 } };
      return { ok: false, error: new Error('unexpected') };
    }),
    startInterface: vi.fn(async () => ({
      wire: {} as Wire,
      close: Promise.resolve({ ok: true, result: { kind: 'cancelled' } }),
    })),
    sendToParent: vi.fn(),
    sendToChild: vi.fn(),
    close: vi.fn(),
    end: vi.fn(),
  } as unknown as Wire;
  return wire;
}

beforeAll(() =>
  TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()),
);
afterAll(() => TestBed.resetTestEnvironment());
afterEach(() => TestBed.resetTestingModule());

it('creates the standalone native component and calls the configured manager', async () => {
  await TestBed.configureTestingModule({ imports: [PostgresConnectionBlock] }).compileComponents();
  const fixture: ComponentFixture<PostgresConnectionBlock> =
    TestBed.createComponent(PostgresConnectionBlock);
  const wire = fakeWire();
  const onChange = vi.fn();
  fixture.componentRef.setInput('wire', wire);
  fixture.componentRef.setInput('settings', {
    mode: 'simple',
    database: 'orders',
    username: 'orders_app',
  });
  fixture.componentRef.setInput('data', { connectionIds: [] });
  fixture.componentInstance.dataChange.subscribe(onChange);
  fixture.detectChanges(false);
  await fixture.whenStable();
  await vi.waitFor(() => {
    fixture.detectChanges(false);
    expect(fixture.componentInstance.state).toMatchObject({
      loading: false,
      resourceId: 'pg-1',
      canAdd: true,
    });
  });
  fixture.detectChanges(false);
  const root: HTMLElement = fixture.nativeElement;
  expect(
    root.querySelector('select[aria-label="PostgreSQL resource"]') ?? root.querySelector('label'),
  ).toBeTruthy();
  expect(root.querySelector('button')?.textContent).toContain('Create PostgreSQL connection');
  await fixture.componentInstance.controller.create();
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  fixture.detectChanges(false);
  expect(wire.startInterface).toHaveBeenCalledWith(
    expect.objectContaining({
      manager: 'owner',
      metadata: expect.objectContaining({
        purpose: 'createConnection',
        settings: { mode: 'simple', database: 'orders', username: 'orders_app' },
      }),
    }),
  );
  fixture.destroy();
});

it('ignores a pending owner response after settings change', async () => {
  await TestBed.configureTestingModule({ imports: [PostgresConnectionBlock] }).compileComponents();
  const fixture = TestBed.createComponent(PostgresConnectionBlock);
  const wire = fakeWire();
  let resolveChild!: (value: any) => void;
  const childClose = new Promise<any>((resolve) => (resolveChild = resolve));
  let created = false;
  const onChange = vi.fn();
  vi.mocked(wire.sendRPC).mockImplementation(async ({ request }: any) => {
    if (request === 'getManager') return { ok: true, result: 'consumer' } as any;
    if (request === 'getResources')
      return { ok: true, result: { items: [resource], limit: 50, offset: 0, total: 1 } } as any;
    if (request === 'getConnections')
      return {
        ok: true,
        result: {
          items: created ? [{ ...connection, id: 'late' }] : [],
          limit: 50,
          offset: 0,
          total: created ? 1 : 0,
        },
      } as any;
    return { ok: false, error: new Error('unexpected') } as any;
  });
  vi.mocked(wire.startInterface).mockImplementation(
    async () => ({ wire: {} as Wire, close: childClose }) as any,
  );
  fixture.componentRef.setInput('wire', wire);
  fixture.componentRef.setInput('settings', { mode: 'simple', database: 'orders' });
  fixture.componentRef.setInput('data', { connectionIds: [] });
  fixture.componentInstance.dataChange.subscribe(onChange);
  fixture.detectChanges(false);
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({
      resourceId: 'pg-1',
      loading: false,
      canAdd: true,
    }),
  );
  const pending = fixture.componentInstance.controller.create();
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  fixture.componentRef.setInput('settings', { mode: 'simple', database: 'ledger' });
  fixture.detectChanges(false);
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-1', loading: false }),
  );
  created = true;
  resolveChild({ ok: true, result: { kind: 'created', resourceId: 'pg-1', connectionId: 'late' } });
  await pending;
  expect(onChange).not.toHaveBeenCalled();
  fixture.destroy();
});
