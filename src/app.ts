import {
  MGDL_PER_MMOL,
  classify,
  formatGlucose,
  parseGlucoseFeature,
  type DisplayUnit,
  type GlucoseReading,
  type ParsedFeature,
} from './lib/glucose.ts';
import type { DeviceSummary } from './lib/export.ts';
import { copyText, downloadFile, exportFilename, toCsv, toJson } from './lib/export.ts';
import {
  GlucoseMeterSession,
  describeBluetoothError,
  isWebBluetoothSupported,
  type MeterStatus,
} from './lib/bluetooth.ts';
import { createDemoReadings } from './lib/demo.ts';
import {
  escapeHtml,
  formatMeterDate,
  formatMeterTime,
  formatMeterWeekday,
  formatNumber,
  plural,
  relativeDay,
} from './lib/format.ts';
import { computeDistribution, renderGlucoseChart, targetRange } from './ui/chart.ts';
import { showToast } from './ui/toast.ts';

type SortMode = 'newest' | 'oldest' | 'highest' | 'lowest';
type MessageKind = 'info' | 'warn' | 'error';

interface Message {
  kind: MessageKind;
  text: string;
}

interface State {
  support: boolean;
  status: MeterStatus;
  device: DeviceSummary | null;
  feature: ParsedFeature | null;
  records: GlucoseReading[];
  unit: DisplayUnit;
  sort: SortMode;
  query: string;
  expandedSequence: number | null;
  syncing: boolean;
  demo: boolean;
  message: Message | null;
  lastSync: Date | null;
  diagnostics: string[];
}

const ICONS = {
  bluetooth: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 7.5 10 9V7.5l-10 9M12 3v18" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  sync: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.2-4.6M4 4v4h4M4 13a8 8 0 0 0 14.2 4.6M20 20v-4h-4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8.2v.2" stroke-linecap="round"/></svg>`,
  warn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 4.5 21 20H3L12 4.5Z" stroke-linejoin="round"/><path d="M12 10v4M12 17.2v.2" stroke-linecap="round"/></svg>`,
  error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6" stroke-linecap="round"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4" stroke-linecap="round"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3.5 5 6.5v5c0 4.2 3 7.4 7 8.9 4-1.5 7-4.7 7-8.9v-5L12 3.5Z" stroke-linejoin="round"/><path d="m9.2 12 2 2 3.6-3.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

const SORT_LABELS: Record<SortMode, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  highest: 'Highest first',
  lowest: 'Lowest first',
};

export class ReaderApp {
  private root: HTMLElement;
  private toolbar: HTMLElement;
  private session: GlucoseMeterSession;
  private state: State;
  private suppressDisconnectNotice = false;
  private frame: number | null = null;

  constructor(root: HTMLElement, toolbar: HTMLElement) {
    this.root = root;
    this.toolbar = toolbar;

    this.state = {
      support: isWebBluetoothSupported(),
      status: 'idle',
      device: null,
      feature: null,
      records: [],
      unit: 'mg/dL',
      sort: 'newest',
      query: '',
      expandedSequence: null,
      syncing: false,
      demo: false,
      message: null,
      lastSync: null,
      diagnostics: [],
    };

    this.session = new GlucoseMeterSession({
      onReading: (reading) => this.handleReading(reading),
      onDevice: (device, feature) => this.handleDevice(device, feature),
      onStatus: (status) => this.handleStatus(status),
      onDisconnect: () => this.handleDisconnect(),
      onDiagnostic: (line) => this.log(line),
    });
  }

  start(): void {
    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('change', this.handleChange);
    this.root.addEventListener('input', this.handleInput);
    this.render();
  }

  /* --------------------------------------------------------------------- */
  /* Actions                                                                */
  /* --------------------------------------------------------------------- */

  async connect(mode: 'filtered' | 'all' = 'filtered'): Promise<void> {
    if (!this.state.support) {
      this.state.message = {
        kind: 'error',
        text: window.isSecureContext
          ? 'Web Bluetooth is not available in this browser. Use Chrome or Edge on desktop, or Chrome on Android, then reload the page.'
          : 'Bluetooth needs a secure context. Open this page over HTTPS (GitHub Pages does this) or on localhost.',
      };
      this.render();
      return;
    }

    this.state.message = null;
    this.state.diagnostics = [];
    this.state.syncing = false;

    try {
      await this.session.requestDevice(mode);
      await this.runSync();
    } catch (error) {
      this.state.status = 'idle';
      this.state.syncing = false;
      if (error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'AbortError')) {
        this.state.message = {
          kind: 'info',
          text: 'No meter was selected. Press Connect when the meter is awake and nearby.',
        };
      } else {
        this.state.message = { kind: 'error', text: describeBluetoothError(error) };
      }
      this.render();
    }
  }

  async runSync(): Promise<void> {
    if (!this.session.isConnected || this.state.syncing) return;

    const before = this.state.records.length;
    this.state.message = null;
    this.state.syncing = true;
    this.render();

    try {
      const result = await this.session.syncAll();
      const received = this.state.records.length - before;
      this.state.lastSync = new Date();

      if (result.reason === 'error') {
        this.state.message = { kind: 'error', text: result.message };
      } else if (result.response?.code === 0x06) {
        this.state.message = {
          kind: 'warn',
          text: 'The meter reports no stored records. Run a test on the strip, then sync again.',
        };
      } else if (result.response && !result.response.success) {
        this.state.message = {
          kind: 'warn',
          text: `The meter answered “${result.response.label}”. Some firmware needs an OS-level pairing before it releases stored history.`,
        };
      } else if (received === 0) {
        this.state.message = {
          kind: 'warn',
          text:
            result.reason === 'timeout'
              ? 'No records arrived. The meter may need pairing first, or it may only expose the current reading.'
              : 'No new records arrived. The stored history may already be empty, or these records were reported before.',
        };
      } else {
        this.state.message = {
          kind: 'info',
          text: `Pulled ${plural(received, 'reading')} from ${this.state.device?.name ?? 'the meter'}.`,
        };
      }
    } catch (error) {
      this.state.message = { kind: 'error', text: describeBluetoothError(error) };
    } finally {
      this.state.syncing = false;
      this.render();
    }
  }

  loadDemo(scroll = false): void {
    this.suppressDisconnectNotice = true;
    this.session.disconnect();

    const demo = createDemoReadings();
    this.state.device = demo.device;
    this.state.feature = parseGlucoseFeature(new DataView(new Uint8Array([0x03, 0x10]).buffer));
    this.state.records = demo.readings;
    this.state.expandedSequence = null;
    this.state.demo = true;
    this.state.status = 'connected';
    this.state.syncing = false;
    this.state.lastSync = new Date();
    this.state.message = {
      kind: 'info',
      text: 'Sample data loaded. Every row was generated for the demo — connect your meter whenever you are ready.',
    };
    this.state.diagnostics = ['Sample dataset generated through the GLS encoders and parsers.'];
    this.render();
    if (scroll) {
      showToast('Sample data loaded');
      // The result is rendered synchronously, but the browser needs one frame to
      // lay it out before the scroll and focus land on the right boxes.
      window.requestAnimationFrame(() => {
        document.getElementById('reader')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const title = document.getElementById('reader-title');
        title?.focus({ preventScroll: true });
      });
    }
  }

  /* --------------------------------------------------------------------- */
  /* Session hooks                                                          */
  /* --------------------------------------------------------------------- */

  private handleDevice(device: DeviceSummary, feature: ParsedFeature | null): void {
    this.state.device = device;
    this.state.feature = feature;
    this.state.demo = false;
    this.state.records = [];
    this.state.expandedSequence = null;
    this.state.lastSync = null;
    this.state.message = null;
    this.log(`Device ready: ${device.name}`);
    this.render();
  }

  private handleStatus(status: MeterStatus): void {
    this.state.status = status;
    if (status === 'syncing') this.state.syncing = true;
    if (status === 'connected' || status === 'idle') this.state.syncing = false;
    this.render();
  }

  private handleDisconnect(): void {
    this.state.device = null;
    this.state.feature = null;
    this.state.syncing = false;
    this.state.status = 'idle';

    if (!this.suppressDisconnectNotice) {
      this.state.message = this.state.records.length
        ? {
            kind: 'info',
            text: `The meter disconnected. ${plural(this.state.records.length, 'reading')} stay in this tab until you close it.`,
          }
        : { kind: 'info', text: 'The meter disconnected.' };
    }
    this.suppressDisconnectNotice = false;
    this.render();
  }

  private handleReading(reading: GlucoseReading): void {
    const index = this.state.records.findIndex((item) => item.sequence === reading.sequence);
    if (index >= 0) this.state.records[index] = reading;
    else this.state.records.push(reading);
    this.scheduleRender();
  }

  private log(line: string): void {
    const stamp = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
    this.state.diagnostics.push(`${stamp}  ${line}`);
    if (this.state.diagnostics.length > 40) this.state.diagnostics.shift();
  }

  /* --------------------------------------------------------------------- */
  /* Events                                                                 */
  /* --------------------------------------------------------------------- */

  private handleClick = (event: Event): void => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action], [data-unit]');
    if (!target) return;

    const unit = target.dataset.unit as DisplayUnit | undefined;
    if (unit) {
      this.state.unit = unit;
      this.render();
      return;
    }

    const action = target.dataset.action;
    switch (action) {
      case 'connect':
        void this.connect('filtered');
        break;
      case 'scan-all':
        void this.connect('all');
        break;
      case 'sync':
        void this.runSync();
        break;
      case 'demo':
        this.loadDemo();
        break;
      case 'disconnect':
        this.disconnectFromMeter();
        break;
      case 'clear':
        this.clearSession();
        break;
      case 'export-csv':
        this.exportCsv();
        break;
      case 'export-json':
        this.exportJson();
        break;
      case 'copy-json':
        void this.copyJson();
        break;
      case 'toggle-frame': {
        const sequence = Number(target.dataset.sequence);
        this.state.expandedSequence =
          this.state.expandedSequence === sequence ? null : sequence;
        this.renderRecords();
        break;
      }
      case 'dismiss-message':
        this.state.message = null;
        this.render();
        break;
      default:
        break;
    }
  };

  private handleChange = (event: Event): void => {
    const select = event.target as HTMLSelectElement;
    if (select.matches('[data-sort]')) {
      this.state.sort = select.value as SortMode;
      this.renderRecords();
    }
  };

  private handleInput = (event: Event): void => {
    const input = event.target as HTMLInputElement;
    if (input.matches('[data-search]')) {
      this.state.query = input.value;
      this.renderRecords();
    }
  };

  private disconnectFromMeter(): void {
    this.suppressDisconnectNotice = true;
    this.session.disconnect();
    this.state.message = this.state.records.length
      ? {
          kind: 'info',
          text: `Meter disconnected. ${plural(this.state.records.length, 'reading')} stay in this tab and can still be exported.`,
        }
      : { kind: 'info', text: 'Meter disconnected.' };
    this.render();
  }

  private clearSession(): void {
    this.suppressDisconnectNotice = true;
    this.session.disconnect();
    const unit = this.state.unit;
    const sort = this.state.sort;
    this.state.device = null;
    this.state.feature = null;
    this.state.records = [];
    this.state.demo = false;
    this.state.status = 'idle';
    this.state.syncing = false;
    this.state.message = null;
    this.state.lastSync = null;
    this.state.diagnostics = [];
    this.state.query = '';
    this.state.expandedSequence = null;
    this.state.unit = unit;
    this.state.sort = sort;
    this.render();
    showToast('Session cleared');
  }

  private exportCsv(): void {
    const records = this.sortedRecordList();
    if (records.length === 0) return;
    downloadFile(exportFilename('csv'), 'text/csv', toCsv(records, this.state.unit));
    showToast(`CSV exported · ${plural(records.length, 'reading')}`);
  }

  private exportJson(): void {
    const records = this.sortedRecordList();
    if (records.length === 0) return;
    downloadFile(
      exportFilename('json'),
      'application/json',
      toJson(records, this.state.unit, this.state.device),
    );
    showToast('JSON exported');
  }

  private async copyJson(): Promise<void> {
    const records = this.sortedRecordList();
    if (records.length === 0) return;
    try {
      await copyText(toJson(records, this.state.unit, this.state.device));
      showToast('JSON copied to clipboard');
    } catch {
      showToast('Clipboard access was refused');
    }
  }

  /* --------------------------------------------------------------------- */
  /* Rendering                                                              */
  /* --------------------------------------------------------------------- */

  private scheduleRender(): void {
    if (this.frame !== null) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = null;
      this.render();
    });
  }

  private render(): void {
    const active = document.activeElement;
    const searchWasFocused = active instanceof HTMLInputElement && active.matches('[data-search]');
    const caret = searchWasFocused ? active.selectionStart : null;

    this.root.innerHTML = this.renderShell();
    this.renderToolbar();

    if (searchWasFocused) {
      const input = this.root.querySelector<HTMLInputElement>('[data-search]');
      input?.focus();
      if (caret !== null) input?.setSelectionRange(caret, caret);
    }
  }

  private renderToolbar(): void {
    const show = this.state.records.length > 0;
    this.toolbar.hidden = !show;
    if (!show) {
      this.toolbar.innerHTML = '';
      return;
    }

    this.toolbar.innerHTML = `
      <div class="segmented" role="group" aria-label="Glucose unit">
        <button type="button" data-unit="mg/dL" aria-pressed="${this.state.unit === 'mg/dL'}">mg/dL</button>
        <button type="button" data-unit="mmol/L" aria-pressed="${this.state.unit === 'mmol/L'}">mmol/L</button>
      </div>`;
  }

  private renderShell(): string {
    const parts: string[] = ['<div class="app-shell">'];

    if (this.state.message) parts.push(this.renderMessage(this.state.message));

    if (!this.state.device && !this.state.demo) {
      parts.push(this.renderConnectCard());
    } else {
      if (this.state.device) parts.push(this.renderDeviceCard());

      if (this.state.syncing) {
        parts.push(`
          <div class="sync-panel" role="status">
            <span class="spinner" aria-hidden="true"></span>
            <span>Requesting stored records from the meter — ${plural(this.state.records.length, 'reading')} received so far.</span>
          </div>`);
      }

      if (this.state.records.length > 0) {
        parts.push(this.renderSummary());
        parts.push(this.renderChartCard());
        parts.push(this.renderRecordsCard());
      } else if (!this.state.syncing) {
        parts.push(this.renderNoRecords());
      }
    }

    parts.push(this.renderStatusLine());
    parts.push('</div>');
    return parts.join('');
  }

  private renderConnectCard(): string {
    if (!this.state.support) {
      return `
        <section class="connect-card">
          <span class="connect-icon">${ICONS.bluetooth}</span>
          <div class="connect-body">
            <h3>This browser has no Web Bluetooth</h3>
            <p>
              ${window.isSecureContext
                ? 'SokeriBLE talks to the meter through the browser\'s GATT client. Chrome, Edge or Opera on desktop and Chrome on Android can do that; Safari and Firefox cannot yet.'
                : 'Bluetooth requires a secure context. Open this page over HTTPS — GitHub Pages already serves it that way — or on localhost.'}
            </p>
            <div class="connect-meta">
              <span>Chrome · Edge · Android Chrome</span>
              <span class="dot-sep"></span>
              <span>Requires HTTPS</span>
            </div>
          </div>
          <div class="connect-actions">
            <button class="btn btn-ghost" type="button" data-action="demo">Explore sample data</button>
          </div>
        </section>`;
    }

    return `
      <section class="connect-card">
        <span class="connect-icon">${ICONS.bluetooth}</span>
        <div class="connect-body">
          <h3>Connect a glucose meter</h3>
          <p>
            Wake the meter and keep it close. Your browser opens its Bluetooth chooser; SokeriBLE
            asks only for the standard Glucose Service and reads it without changing anything.
          </p>
          <div class="connect-meta">
            <span>${ICONS.shield.replace('<svg', '<svg style="width:13px;height:13px;display:inline-block;vertical-align:-2px;margin-right:4px"')} Read-only</span>
            <span class="dot-sep"></span>
            <span>No account</span>
            <span class="dot-sep"></span>
            <span>CSV + JSON</span>
          </div>
        </div>
        <div class="connect-actions">
          <button class="btn btn-primary" type="button" data-action="connect">Connect meter</button>
          <button class="scan-fallback" type="button" data-action="scan-all">Meter not listed? Scan all devices</button>
        </div>
      </section>`;
  }

  private renderDeviceCard(): string {
    const device = this.state.device;
    if (!device) return '';

    const features = this.state.feature?.supported ?? device.features ?? [];
    const featureChips = features
      .map((feature) => `<span class="tag">${escapeHtml(feature)}</span>`)
      .join('');

    const identity = [device.manufacturer, device.model, device.firmware ? `firmware ${device.firmware}` : null]
      .filter(Boolean)
      .join(' · ');

    const logLines = this.state.diagnostics.slice(-10).join('\n');

    return `
      <section class="device-card">
        <div class="device-head">
          <div class="device-identity">
            <span class="live-dot" aria-hidden="true"></span>
            <div>
              <div class="device-name">${escapeHtml(device.name)}</div>
              <div class="device-sub">${escapeHtml(identity || 'GATT device')}</div>
            </div>
            <span class="pill ${this.state.demo ? 'pill-muted' : 'pill-good'}">${this.state.demo ? 'Sample' : 'Connected'}</span>
          </div>
          <div class="device-actions">
            ${this.state.demo
              ? `<button class="btn btn-primary btn-sm" type="button" data-action="demo">${ICONS.sync} Regenerate sample</button>`
              : `<button class="btn btn-primary btn-sm" type="button" data-action="sync" ${this.state.syncing ? 'disabled' : ''}>${ICONS.sync} Sync stored records</button>
                 <button class="btn btn-quiet btn-sm btn-danger-quiet" type="button" data-action="disconnect">Disconnect</button>`}
            <button class="btn btn-quiet btn-sm" type="button" data-action="clear">Clear</button>
          </div>
        </div>

        <dl class="device-meta">
          <div>
            <dt>Battery</dt>
            <dd>${device.battery === null ? 'Not reported' : `${device.battery}%`}</dd>
          </div>
          <div>
            <dt>Service</dt>
            <dd class="mono">0x1808 · GLS</dd>
          </div>
          <div>
            <dt>Device features</dt>
            <dd>${features.length === 0 ? 'Unreadable' : `${features.length} reported`}</dd>
          </div>
          <div>
            <dt>In this session</dt>
            <dd>${plural(this.state.records.length, 'reading')}</dd>
          </div>
        </dl>

        ${featureChips ? `<div class="feature-list" aria-label="Glucose Feature flags">${featureChips}</div>` : ''}

        ${logLines ? `<details class="session-log"><summary>Session log <span>${this.state.diagnostics.length} events</span></summary><pre>${escapeHtml(logLines)}</pre></details>` : ''}
      </section>`;
  }

  private renderMessage(message: Message): string {
    const icon = message.kind === 'error' ? ICONS.error : message.kind === 'warn' ? ICONS.warn : ICONS.info;
    return `
      <div class="notice notice-${message.kind}" role="${message.kind === 'error' ? 'alert' : 'status'}">
        ${icon}
        <div>
          <span>${escapeHtml(message.text)}</span>
          <button class="btn btn-quiet btn-sm" type="button" data-action="dismiss-message" aria-label="Dismiss message" style="min-height:24px;padding:0 8px;margin-left:8px">×</button>
        </div>
      </div>`;
  }

  private renderNoRecords(): string {
    return `
      <section class="empty-state">
        <div class="empty-copy">
          <span class="empty-icon" aria-hidden="true">${ICONS.bluetooth}</span>
          <h3>No readings in this session yet</h3>
          <p>
            The meter is connected but has not reported stored records. Press
            <strong>Sync stored records</strong> again, keep the meter awake, and make sure it is
            not still connected to another app. Some firmware only answers after an OS-level
            pairing.
          </p>
        </div>
        <div class="empty-actions">
          <button class="btn btn-primary" type="button" data-action="sync">${ICONS.sync} Sync again</button>
          <button class="btn btn-ghost" type="button" data-action="demo">See how it looks</button>
        </div>
      </section>`;
  }

  private renderSummary(): string {
    const summary = this.summary();
    const target = targetRange(this.state.unit);

    const latestValue = summary.latest ? formatGlucose(summary.latest, this.state.unit) : '—';
    const latestNote = summary.latest
      ? `${relativeDay(summary.latest.measuredAt)} · ${formatMeterTime(summary.latest.measuredAt)}`
      : 'No timed reading';

    const average =
      summary.averageMgdl === null
        ? '—'
        : this.state.unit === 'mg/dL'
          ? String(Math.round(summary.averageMgdl))
          : (summary.averageMgdl / MGDL_PER_MMOL).toFixed(1);

    const inRange = summary.inRangePercent === null ? '—' : `${summary.inRangePercent}%`;

    const spanLabel = summary.spanDays === null ? '—' : `${summary.spanDays} ${summary.spanDays === 1 ? 'day' : 'days'}`;

    return `
      <section class="summary-grid" aria-label="Session summary">
        <article class="stat-card">
          <div class="stat-label">Latest</div>
          <div class="stat-value">${latestValue}<em>${this.state.unit}</em></div>
          <div class="stat-note">${latestNote}</div>
        </article>
        <article class="stat-card">
          <div class="stat-label">Average</div>
          <div class="stat-value">${average}<em>${this.state.unit}</em></div>
          <div class="stat-note">${plural(summary.count, 'reading')} with a value</div>
        </article>
        <article class="stat-card">
          <div class="stat-label">In range</div>
          <div class="stat-value">${inRange}</div>
          <div class="stat-note">${target.low}–${target.high} ${this.state.unit} · ${summary.inRangeCount} of ${summary.count}</div>
        </article>
        <article class="stat-card">
          <div class="stat-label">History span</div>
          <div class="stat-value">${spanLabel}</div>
          <div class="stat-note">${summary.spanLabel ?? 'No timed readings'}</div>
        </article>
      </section>`;
  }

  private renderChartCard(): string {
    const records = this.sortedRecordList('oldest');
    const target = targetRange(this.state.unit);
    const distribution = computeDistribution(this.state.records);
    const total = distribution.total;
    const percent = (count: number): number => (total === 0 ? 0 : Math.round((count / total) * 100));

    const svg = renderGlucoseChart(records, this.state.unit);
    if (!svg) return '';

    return `
      <section class="card">
        <div class="card-head">
          <div>
            <h3>Glucose trend</h3>
            <p>${plural(records.length, 'reading')} in ${this.state.unit}, in the order the meter recorded them.</p>
          </div>
          <div class="chart-legend">
            <span class="legend-item"><span class="legend-swatch"></span>Reading</span>
            <span class="legend-item"><span class="legend-band"></span>Target ${target.low}–${target.high} ${this.state.unit}</span>
          </div>
        </div>
        <div class="chart-wrap">${svg}</div>
        <div class="distribution">
          <div class="dist-bar" role="img" aria-label="Low ${percent(distribution.low)} percent, in range ${percent(distribution.inRange)} percent, high ${percent(distribution.high)} percent">
            <span class="dist-seg-low" style="width:${percent(distribution.low)}%"></span>
            <span class="dist-seg-in" style="width:${percent(distribution.inRange)}%"></span>
            <span class="dist-seg-high" style="width:${percent(distribution.high)}%"></span>
          </div>
          <div class="dist-legend">
            <span><span class="dist-key dist-seg-low"></span>Low &lt; ${target.low} · <strong>${percent(distribution.low)}%</strong></span>
            <span><span class="dist-key dist-seg-in"></span>In range · <strong>${percent(distribution.inRange)}%</strong></span>
            <span><span class="dist-key dist-seg-high"></span>High &gt; ${target.high} · <strong>${percent(distribution.high)}%</strong></span>
          </div>
        </div>
      </section>`;
  }

  private renderRecordsCard(): string {
    return `
      <section class="records-card" id="records-card">
        <div class="records-head">
          <div class="records-title">
            <h3>Readings</h3>
            <span class="records-count">${plural(this.state.records.length, 'reading')}</span>
          </div>
          <div class="records-tools">
            <label class="search-field">
              ${ICONS.search}
              <input type="search" data-search placeholder="Search readings" value="${escapeHtml(this.state.query)}" aria-label="Search readings" autocomplete="off" />
            </label>
            <span class="select-field">
              <select data-sort aria-label="Sort readings">
                ${(Object.keys(SORT_LABELS) as SortMode[])
                  .map(
                    (mode) =>
                      `<option value="${mode}" ${this.state.sort === mode ? 'selected' : ''}>${SORT_LABELS[mode]}</option>`,
                  )
                  .join('')}
              </select>
            </span>
            <button class="btn btn-quiet btn-sm" type="button" data-action="export-csv">Export CSV</button>
            <button class="btn btn-quiet btn-sm" type="button" data-action="export-json">Export JSON</button>
            <button class="btn btn-quiet btn-sm" type="button" data-action="copy-json">Copy JSON</button>
          </div>
        </div>
        <div id="records-body">${this.renderRecordsTable()}</div>
      </section>`;
  }

  private renderRecords(): void {
    const body = this.root.querySelector('#records-body');
    if (!body) {
      this.render();
      return;
    }
    body.innerHTML = this.renderRecordsTable();
  }

  private renderRecordsTable(): string {
    const records = this.visibleRecords();

    if (records.length === 0) {
      const filtered = this.state.query.trim().length > 0;
      return `
        <div class="empty-records">
          <strong>${filtered ? 'No readings match that search' : 'No readings in this session'}</strong>
          <span>${filtered ? `Nothing matched “${escapeHtml(this.state.query.trim())}”. Try a meal tag, a date or a value.` : 'Sync the meter to pull its stored history into this table.'}</span>
        </div>`;
    }

    return `
      <div class="table-wrap" role="region" aria-label="Stored readings" tabindex="0">
        <table class="records" role="table">
          <thead>
            <tr>
              <th scope="col">Recorded</th>
              <th scope="col">Glucose</th>
              <th scope="col">Sample</th>
              <th scope="col">Context</th>
              <th scope="col">Status</th>
              <th scope="col"><span class="visually-hidden">Frame details</span></th>
            </tr>
          </thead>
          <tbody>
            ${records.map((reading) => this.renderRow(reading)).join('')}
          </tbody>
        </table>
      </div>`;
  }

  private renderRow(reading: GlucoseReading): string {
    const bucket = classify(reading);
    const expanded = this.state.expandedSequence === reading.sequence;
    const value = formatGlucose(reading, this.state.unit);
    const contextTags: string[] = [];
    if (reading.context?.mealLabel) {
      contextTags.push(`<span class="tag tag-accent">${escapeHtml(reading.context.mealLabel)}</span>`);
    }
    if (reading.context?.carbohydrateGrams) {
      contextTags.push(`<span class="tag">${formatNumber(reading.context.carbohydrateGrams)} g carbs</span>`);
    }
    if (reading.context?.medicationLabel) {
      contextTags.push(
        `<span class="tag">${escapeHtml(reading.context.medicationLabel)}${reading.context.medicationAmount ? ` · ${formatNumber(reading.context.medicationAmount)} ${reading.context.medicationUnit}` : ''}</span>`,
      );
    }
    if (reading.context?.testerLabel === 'Health care professional') {
      contextTags.push('<span class="tag">Clinician</span>');
    }

    const statusTags = reading.sensorFlags.length
      ? reading.sensorFlags
          .slice(0, 2)
          .map(
            (flag) =>
              `<span class="tag ${flag.severity === 'critical' ? 'tag-danger' : 'tag-warn'}">${escapeHtml(flag.label)}</span>`,
          )
          .join('') +
        (reading.sensorFlags.length > 2
          ? `<span class="tag">+${reading.sensorFlags.length - 2}</span>`
          : '')
      : '<span class="tag">Clear</span>';

    return `
      <tr role="row">
        <td role="cell" class="cell-time">${escapeHtml(relativeDay(reading.measuredAt))}<small>${formatMeterTime(reading.measuredAt)} · ${escapeHtml(formatMeterWeekday(reading.measuredAt))}</small></td>
        <td role="cell"><span class="glucose-value is-${bucket}">${value}<em>${this.state.unit}</em></span></td>
        <td role="cell"><span class="tag">${escapeHtml(reading.typeLabel ?? 'Unknown')}</span></td>
        <td role="cell">
          <div class="cell-tags">${contextTags.length ? contextTags.join('') : '<span class="tag">No tags</span>'}</div>
        </td>
        <td role="cell"><div class="cell-tags">${statusTags}</div></td>
        <td role="cell">
          <button class="frame-toggle" type="button" data-action="toggle-frame" data-sequence="${reading.sequence}" aria-expanded="${expanded}" aria-controls="frame-${reading.sequence}">${expanded ? 'Hide' : 'Frame'}</button>
        </td>
      </tr>
      ${expanded ? `<tr role="row" class="detail-row"><td role="cell" colspan="6">${this.renderFrameDetails(reading)}</td></tr>` : ''}`;
  }

  private renderFrameDetails(reading: GlucoseReading): string {
    const flagNames: string[] = [];
    if (reading.flags & 0x01) flagNames.push('time offset');
    if (reading.flags & 0x02) flagNames.push('concentration');
    if (reading.flags & 0x04) flagNames.push('mol/L');
    if (reading.flags & 0x08) flagNames.push('sensor status');
    if (reading.flags & 0x10) flagNames.push('context follows');

    const baseValue =
      reading.valueBase === null ? '—' : `${reading.valueBase.toFixed(6)} ${reading.baseUnit}`;

    return `
      <div class="detail-panel" id="frame-${reading.sequence}">
        <dl class="detail-grid">
            <dt>Sequence</dt><dd class="mono">#${reading.sequence}</dd>
            <dt>Flags</dt><dd class="mono">0x${reading.flags.toString(16).padStart(2, '0')} · ${flagNames.join(', ') || 'none'}</dd>
            <dt>Base value</dt><dd class="mono">${baseValue}</dd>
            <dt>Time offset</dt><dd class="mono">${reading.offsetMinutes >= 0 ? '+' : '−'}${Math.abs(reading.offsetMinutes)} min</dd>
            <dt>Sensor status</dt><dd class="mono">0x${reading.sensorStatus.toString(16).padStart(4, '0')}</dd>
            <dt>Sample</dt><dd>${escapeHtml(reading.typeLabel ?? 'Unknown')} · ${escapeHtml(reading.sampleLocationLabel ?? 'Unknown')}</dd>
        </dl>
        <div class="detail-hex">
          <div>
            <div class="hex-label">Glucose Measurement · 0x2A18</div>
            <div class="hex-block">${reading.rawHex}</div>
          </div>
          ${reading.context ? `<div><div class="hex-label">Measurement Context · 0x2A34</div><div class="hex-block">${reading.context.rawHex}</div></div>` : ''}
        </div>
      </div>`;
  }

  private renderStatusLine(): string {
    const count = this.state.records.length;
    let text: string;

    if (this.state.syncing) {
      text = `Requesting stored records… ${plural(count, 'reading')} received.`;
    } else if (this.state.demo) {
      text = `Sample session · ${plural(count, 'reading')} · generated locally, not read from a meter.`;
    } else if (this.state.device) {
      text =
        count > 0
          ? `Listening for new tests. ${plural(count, 'reading')} in this tab · nothing leaves the browser.`
          : 'Connected. Sync to pull the stored history.';
    } else if (count > 0) {
      text = 'Meter disconnected. Readings stay in this tab until you close it.';
    } else {
      text = 'No meter connected · read-only · no account · no upload.';
    }

    return `<div class="status-line ${this.state.syncing ? 'is-busy' : ''}" role="status" aria-live="polite">
      <span class="live-dot" aria-hidden="true"></span><span>${escapeHtml(text)}</span>
    </div>`;
  }

  /* --------------------------------------------------------------------- */
  /* Derived data                                                           */
  /* --------------------------------------------------------------------- */

  private sortedRecordList(direction: SortMode = this.state.sort): GlucoseReading[] {
    const list = [...this.state.records];
    list.sort((a, b) => {
      switch (direction) {
        case 'oldest':
          return timeOf(a) - timeOf(b);
        case 'highest':
          return (b.mgdl ?? -1) - (a.mgdl ?? -1);
        case 'lowest':
          return (a.mgdl ?? Number.POSITIVE_INFINITY) - (b.mgdl ?? Number.POSITIVE_INFINITY);
        case 'newest':
        default:
          return timeOf(b) - timeOf(a);
      }
    });
    return list;
  }

  private visibleRecords(): GlucoseReading[] {
    const query = this.state.query.trim().toLowerCase();
    const list = this.sortedRecordList();
    if (!query) return list;
    return list.filter((reading) => this.matchesQuery(reading, query));
  }

  private matchesQuery(reading: GlucoseReading, query: string): boolean {
    const haystack = [
      reading.typeLabel,
      reading.sampleLocationLabel,
      reading.context?.mealLabel,
      reading.context?.testerLabel,
      reading.context?.healthLabel,
      reading.context?.medicationLabel,
      ...reading.sensorFlags.map((flag) => flag.label),
      `#${reading.sequence}`,
      formatGlucose(reading, 'mg/dL'),
      formatGlucose(reading, 'mmol/L'),
      formatMeterDate(reading.measuredAt),
      formatMeterTime(reading.measuredAt),
      relativeDay(reading.measuredAt),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  }

  private summary(): {
    latest: GlucoseReading | null;
    averageMgdl: number | null;
    inRangePercent: number | null;
    inRangeCount: number;
    count: number;
    spanDays: number | null;
    spanLabel: string | null;
  } {
    const valued = this.state.records.filter((reading) => reading.mgdl !== null);
    const latest = [...valued].sort((a, b) => timeOf(b) - timeOf(a))[0] ?? null;
    const averageMgdl = valued.length
      ? valued.reduce((sum, reading) => sum + (reading.mgdl as number), 0) / valued.length
      : null;

    const distribution = computeDistribution(this.state.records);
    const inRangePercent =
      distribution.total > 0 ? Math.round((distribution.inRange / distribution.total) * 100) : null;

    const timed = this.state.records
      .filter((reading) => reading.measuredAt !== null)
      .map((reading) => timeOf(reading))
      .filter((time) => Number.isFinite(time) && time > 0);

    let spanDays: number | null = null;
    let spanLabel: string | null = null;
    if (timed.length > 0) {
      const first = Math.min(...timed);
      const last = Math.max(...timed);
      spanDays = Math.max(1, Math.round((last - first) / 86_400_000));
      spanLabel = `${formatMeterDate(new Date(first).toISOString())} – ${formatMeterDate(new Date(last).toISOString())}`;
    }

    return {
      latest,
      averageMgdl,
      inRangePercent,
      inRangeCount: distribution.inRange,
      count: valued.length,
      spanDays,
      spanLabel,
    };
  }
}

function timeOf(reading: GlucoseReading): number {
  if (!reading.measuredAt) return 0;
  const parsed = Date.parse(reading.measuredAt);
  return Number.isFinite(parsed) ? parsed : 0;
}
