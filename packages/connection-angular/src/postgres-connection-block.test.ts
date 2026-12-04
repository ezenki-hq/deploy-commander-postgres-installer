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
function fakeWire(resources = [resource], connections = [connection]) {
  const wire = {
    sendRPC: vi.fn(async ({ request }: { request: string }) => {
      if (request === 'getManager') return { ok: true, result: 'consumer' };
      if (request === 'getResource')
        return { ok: false, error: new Error('private getResource is forbidden') };
      if (request === 'getResources')
        return {
          ok: true,
          result: { items: resources, limit: 50, offset: 0, total: resources.length },
        };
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
        action: 'create-connection',
        resource: 'pg-1',
        scope: 'database',
        operation: 'create',
        database: 'orders',
        username: 'orders_app',
      }),
    }),
  );
  expect(
    vi.mocked(wire.sendRPC).mock.calls.filter(([call]) => call.request === 'getResource'),
  ).toEqual([]);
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
  created = true;
  resolveChild({
    ok: true,
    result: { connection: { id: 'late', resource: 'pg-1' } },
  });
  await pending;
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-1', loading: false }),
  );
  expect(onChange).not.toHaveBeenCalled();
  fixture.destroy();
});

it('keeps the second resource selected after the request changes', async () => {
  await TestBed.configureTestingModule({ imports: [PostgresConnectionBlock] }).compileComponents();
  const fixture = TestBed.createComponent(PostgresConnectionBlock);
  const wire = fakeWire([resource, { ...resource, id: 'pg-2' }], []);
  fixture.componentRef.setInput('wire', wire);
  fixture.componentRef.setInput('data', { connectionIds: [] });
  fixture.detectChanges(false);
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-1', loading: false }),
  );
  fixture.detectChanges(false);
  const root: HTMLElement = fixture.nativeElement;
  const picker = root.querySelector<HTMLSelectElement>('select')!;
  expect(Array.from(picker.options, (option) => option.value)).toContain('pg-2');
  picker.value = 'pg-2';
  picker.dispatchEvent(new Event('change'));
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-2', loading: false }),
  );
  fixture.componentRef.setInput('settings', {
    mode: 'simple',
    database: 'ledger',
    username: 'ledger_app',
  });
  fixture.detectChanges(false);
  expect(picker.value).toBe('pg-2');
  root.querySelector('button')!.click();
  await vi.waitFor(() =>
    expect(wire.startInterface).toHaveBeenCalledWith({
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
  fixture.destroy();
});

it('shows inline prompt fields above create after request changes and creates for the selected resource', async () => {
  await TestBed.configureTestingModule({ imports: [PostgresConnectionBlock] }).compileComponents();
  const fixture = TestBed.createComponent(PostgresConnectionBlock);
  const wire = fakeWire([resource, { ...resource, id: 'pg-2', manager: 'owner-2' }], []);
  fixture.componentRef.setInput('wire', wire);
  fixture.componentRef.setInput('data', { connectionIds: [] });
  fixture.detectChanges(false);
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-1', loading: false }),
  );
  fixture.detectChanges(false);

  const root: HTMLElement = fixture.nativeElement;
  const picker = root.querySelector<HTMLSelectElement>('select')!;
  picker.value = 'pg-2';
  picker.dispatchEvent(new Event('change'));
  await vi.waitFor(() =>
    expect(fixture.componentInstance.state).toMatchObject({ resourceId: 'pg-2', loading: false }),
  );
  fixture.componentRef.setInput('request', 'prompt');
  fixture.detectChanges(false);

  const database = root.querySelector<HTMLInputElement>('input[aria-label="Database"]');
  const username = root.querySelector<HTMLInputElement>('input[aria-label="Username (optional)"]');
  const connectionPicker = root.querySelectorAll('select')[1];
  let create = Array.from(root.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('Create PostgreSQL connection'),
  )!;
  expect(database).toBeTruthy();
  expect(username).toBeTruthy();
  expect(
    connectionPicker.compareDocumentPosition(database!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(database!.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(username!.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(
    Array.from(root.querySelectorAll('button')).some((button) =>
      button.textContent?.includes('Cancel'),
    ),
  ).toBe(false);
  expect(picker.value).toBe('pg-2');
  expect(create.disabled).toBe(true);
  database!.value = 'ledger';
  database!.dispatchEvent(new Event('input'));
  username!.value = 'ledger_app';
  username!.dispatchEvent(new Event('input'));
  fixture.detectChanges(false);
  create = Array.from(root.querySelectorAll('button')).find((button) =>
    button.textContent?.includes('Create PostgreSQL connection'),
  )!;
  expect(create.disabled).toBe(false);
  create.click();
  await vi.waitFor(() => expect(wire.startInterface).toHaveBeenCalledOnce());
  expect(wire.startInterface).toHaveBeenCalledWith({
    manager: 'owner-2',
    metadata: {
      action: 'create-connection',
      resource: 'pg-2',
      scope: 'database',
      operation: 'create',
      database: 'ledger',
      username: 'ledger_app',
    },
  });
  fixture.componentRef.setInput('request', undefined);
  fixture.detectChanges(false);
  expect(root.querySelector('input[aria-label="Database"]')).toBeNull();
  fixture.destroy();
});
