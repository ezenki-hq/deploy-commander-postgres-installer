import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
  PostgresDatabaseRequest,
} from '@ezenki/deploy-commander-postgres-connection-core';
import type { ConnectionSelectionState } from '@ezenki/deploy-commander-manager-sdk-core';
@Component({
  selector: 'dc-postgres-connection-block',
  standalone: true,
  imports: [CommonModule],
  template: `<section class="dcmsdk-section" aria-label="PostgreSQL connection">
    <label class="dcmsdk-field"
      ><span class="dcmsdk-label">PostgreSQL resource</span
      ><select
        class="dcmsdk-input"
        [value]="state.resourceId || ''"
        [disabled]="state.loading || !!resourceId"
        (change)="chooseResource($any($event.target).value)"
      >
        <option value="">Select a PostgreSQL resource</option>
        <option *ngFor="let resource of state.resources" [value]="resource.id">
          {{ resource.name }}
        </option>
      </select></label
    ><label class="dcmsdk-field"
      ><span class="dcmsdk-label">Connection</span
      ><select
        class="dcmsdk-input"
        [value]="state.connectionIds[0] || ''"
        [disabled]="state.loading"
        (change)="chooseConnection($any($event.target).value)"
      >
        <option value="">Select a connection</option>
        <option *ngFor="let connection of state.connections" [value]="connection.id">
          {{ connection.id }}
        </option>
      </select></label
    ><ng-container *ngIf="promptMode">
      <label class="dcmsdk-field"
        ><span class="dcmsdk-label">Database</span>
        <input
          class="dcmsdk-input"
          aria-label="Database"
          [value]="draft.database"
          (input)="draft.database = $any($event.target).value"
        />
      </label>
      <label class="dcmsdk-field"
        ><span class="dcmsdk-label">Username (optional)</span>
        <input
          class="dcmsdk-input"
          aria-label="Username (optional)"
          [value]="draft.username"
          (input)="draft.username = $any($event.target).value"
        />
      </label> </ng-container
    ><button
      class="dcmsdk-button"
      type="button"
      [disabled]="
        state.loading ||
        !state.resourceId ||
        !state.canAdd ||
        (promptMode && !draft.database.trim()) ||
        missingFixedDatabase
      "
      (click)="create()"
    >
      Create PostgreSQL connection</button
    ><button
      *ngIf="state.connectionIds[0]"
      class="dcmsdk-button"
      type="button"
      (click)="controller.remove(state.connectionIds[0])"
    >
      Remove
    </button>
    <p *ngIf="missingFixedDatabase" role="alert">Database is required for a fixed request.</p>
    <p *ngIf="state.status.kind === 'error'" role="alert">Unable to load PostgreSQL connections.</p>
  </section>`,
})
export class PostgresConnectionBlock implements OnChanges, OnDestroy {
  @Input({ required: true }) wire!: Wire;
  @Input() resourceId?: string;
  @Input() settings?: PostgresConnectionOptions['settings'];
  @Input() request?: 'prompt' | PostgresDatabaseRequest;
  @Input({ required: true }) data!: PostgresConnectionBlockData;
  @Output() dataChange = new EventEmitter<PostgresConnectionBlockData>();
  state: ConnectionSelectionState = {
    resources: [],
    resourceId: undefined,
    connections: [],
    selected: [],
    connectionIds: [],
    canAdd: false,
    loading: true,
    status: { kind: 'loading' },
  };
  private readonly changeDetector = inject(ChangeDetectorRef);
  draft = { database: '', username: '' };
  get promptMode() {
    return this.request === 'prompt';
  }
  get missingFixedDatabase() {
    const database =
      (this.request && typeof this.request === 'object' ? this.request.database : undefined) ??
      (this.settings?.mode === 'simple' ? this.settings.database : undefined);
    return !this.promptMode && database !== undefined && !database.trim();
  }
  controller = createPostgresConnectionBlockController((next) => {
    if (this.state.resourceId !== next.resourceId) {
      this.draft = { database: '', username: '' };
    }
    this.state = next;
    this.changeDetector.markForCheck();
  });
  ngOnChanges(changes: SimpleChanges) {
    if (changes['wire'] || changes['resourceId'] || changes['request']) {
      this.draft = { database: '', username: '' };
    }
    const settings =
      this.request === 'prompt'
        ? undefined
        : this.request
          ? { mode: 'simple' as const, ...this.request }
          : this.settings;
    this.controller.configure({
      wire: this.wire,
      resourceId: this.resourceId,
      settings,
      data: this.data,
      onDataChange: (next) => this.dataChange.emit(next),
    });
  }
  chooseResource(id: string) {
    if (id !== this.state.resourceId) this.draft = { database: '', username: '' };
    this.controller.chooseResource(id);
  }
  create() {
    if (this.promptMode) {
      if (!this.state.resourceId || !this.draft.database.trim()) return;
      const request: PostgresDatabaseRequest = {
        database: this.draft.database.trim(),
        ...(this.draft.username.trim() ? { username: this.draft.username } : {}),
      };
      this.draft = { database: '', username: '' };
      void this.controller.create(request);
    } else {
      void this.controller.create(
        this.request && typeof this.request === 'object' ? this.request : undefined,
      );
    }
  }
  ngOnDestroy() {
    this.controller.dispose();
  }
  chooseConnection(id: string) {
    if (id) this.controller.select(id);
    else if (this.state.connectionIds[0]) this.controller.remove(this.state.connectionIds[0]);
  }
}
