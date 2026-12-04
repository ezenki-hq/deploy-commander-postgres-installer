import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import type { Wire } from '@ezenki/deploy-commander-installer-interface';
import { createPostgresConnectionBlockController } from '@ezenki/deploy-commander-postgres-connection-core';
import type {
  PostgresConnectionBlockData,
  PostgresConnectionOptions,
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
        (change)="controller.chooseResource($any($event.target).value)"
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
    ><button
      class="dcmsdk-button"
      type="button"
      [disabled]="state.loading || !state.resourceId || !state.canAdd"
      (click)="controller.create()"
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
    <p *ngIf="state.status.kind === 'error'" role="alert">Unable to load PostgreSQL connections.</p>
  </section>`,
})
export class PostgresConnectionBlock implements OnChanges, OnDestroy {
  @Input({ required: true }) wire!: Wire;
  @Input() resourceId?: string;
  @Input() settings?: PostgresConnectionOptions['settings'];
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
  controller = createPostgresConnectionBlockController((next) => {
    this.state = next;
    this.changeDetector.markForCheck();
  });
  ngOnChanges() {
    this.controller.configure({
      wire: this.wire,
      resourceId: this.resourceId,
      settings: this.settings,
      data: this.data,
      onDataChange: (next) => this.dataChange.emit(next),
    });
  }
  ngOnDestroy() {
    this.controller.dispose();
  }
  chooseConnection(id: string) {
    if (id) this.controller.select(id);
    else if (this.state.connectionIds[0]) this.controller.remove(this.state.connectionIds[0]);
  }
}
