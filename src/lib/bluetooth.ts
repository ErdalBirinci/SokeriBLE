import {
  BATTERY_SERVICE,
  CHAR_BATTERY_LEVEL,
  CHAR_FIRMWARE_REVISION,
  CHAR_GLUCOSE_CONTEXT,
  CHAR_GLUCOSE_FEATURE,
  CHAR_GLUCOSE_MEASUREMENT,
  CHAR_MANUFACTURER_NAME,
  CHAR_MODEL_NUMBER,
  CHAR_RECORD_ACCESS,
  DEVICE_INFORMATION_SERVICE,
  GLUCOSE_SERVICE,
  RACP_OPCODE,
  REPORT_ALL_RECORDS,
  parseGlucoseContext,
  parseGlucoseFeature,
  parseGlucoseMeasurement,
  parseRacpResponse,
  type GlucoseReading,
  type ParsedFeature,
  type RacpResponse,
} from './glucose.ts';
import type { DeviceSummary } from './export.ts';

export type MeterStatus = 'idle' | 'connecting' | 'connected' | 'syncing' | 'error';

export interface SyncResult {
  completed: boolean;
  reason: 'complete' | 'timeout' | 'error';
  response: RacpResponse | null;
  message: string;
}

export interface MeterHooks {
  onReading: (reading: GlucoseReading) => void;
  onDevice: (device: DeviceSummary, feature: ParsedFeature | null) => void;
  onStatus: (status: MeterStatus) => void;
  onDisconnect: () => void;
  onDiagnostic: (line: string) => void;
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.bluetooth) &&
    (typeof window === 'undefined' || window.isSecureContext)
  );
}

export function describeBluetoothError(error: unknown): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotFoundError':
        return 'No meter was selected. Press Connect again and choose your meter in the browser dialog.';
      case 'SecurityError':
        return 'Bluetooth access was blocked. Allow Bluetooth for this site and make sure the page is served over HTTPS.';
      case 'NetworkError':
        return 'The link was lost or the meter rejected it. Pair the meter once in your operating system Bluetooth settings, wake it, then try again.';
      case 'NotSupportedError':
        return 'This Bluetooth adapter or browser does not support the required GATT feature.';
      case 'InvalidStateError':
        return 'Bluetooth is not available right now. Check that the adapter is on and try again.';
      case 'AbortError':
        return 'The Bluetooth request was cancelled.';
      default:
        return `${error.name}: ${error.message || 'the Bluetooth request failed.'}`;
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return 'The Bluetooth request failed for an unknown reason.';
}

const OPTIONAL_SERVICES = [
  GLUCOSE_SERVICE,
  BATTERY_SERVICE,
  DEVICE_INFORMATION_SERVICE,
];

/**
 * A single GLS collector session: request a device, walk the GATT tree, read
 * static metadata, then stream records through the Record Access Control Point.
 */
export class GlucoseMeterSession {
  private hooks: MeterHooks;
  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private measurement: BluetoothRemoteGATTCharacteristic | null = null;
  private contextChar: BluetoothRemoteGATTCharacteristic | null = null;
  private racp: BluetoothRemoteGATTCharacteristic | null = null;
  private feature: ParsedFeature | null = null;
  private summary: DeviceSummary | null = null;
  private pendingMeasurement: { reading: GlucoseReading; timer: number } | null = null;
  private finishingSync: ((response: RacpResponse) => void) | null = null;
  private touchSync: (() => void) | null = null;
  private syncing = false;

  constructor(hooks: MeterHooks) {
    this.hooks = hooks;
  }

  get isConnected(): boolean {
    return Boolean(this.server?.connected);
  }

  get isSyncing(): boolean {
    return this.syncing;
  }

  get deviceSummary(): DeviceSummary | null {
    return this.summary;
  }

  async requestDevice(mode: 'filtered' | 'all'): Promise<void> {
    if (!isWebBluetoothSupported() || !navigator.bluetooth) {
      throw new Error('Web Bluetooth is not available in this browser.');
    }

    this.hooks.onStatus('connecting');
    const options: RequestDeviceOptions =
      mode === 'filtered'
        ? {
            filters: [{ services: [GLUCOSE_SERVICE] }],
            optionalServices: OPTIONAL_SERVICES,
          }
        : {
            acceptAllDevices: true,
            optionalServices: OPTIONAL_SERVICES,
          };

    const device = await navigator.bluetooth.requestDevice(options);
    await this.attach(device);
  }

  async attach(device: BluetoothDevice): Promise<void> {
    this.hooks.onStatus('connecting');
    this.resetConnectionState();

    this.device = device;
    device.addEventListener('gattserverdisconnected', this.handleDisconnected);

    const server = await device.gatt?.connect();
    if (!server) {
      this.resetConnectionState();
      throw new Error('This device does not expose a GATT server.');
    }
    this.server = server;

    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(GLUCOSE_SERVICE);
    } catch {
      this.hooks.onDiagnostic('No Glucose Service (0x1808) on this device.');
      this.disconnect();
      throw new Error(
        'This device does not publish the Bluetooth Glucose Service (0x1808). SokeriBLE only speaks the standard profile.',
      );
    }

    const measurement = await this.getCharacteristic(service, CHAR_GLUCOSE_MEASUREMENT);
    if (!measurement) {
      this.disconnect();
      throw new Error('The meter exposes 0x1808 but has no Glucose Measurement characteristic.');
    }
    this.measurement = measurement;
    this.contextChar = await this.getCharacteristic(service, CHAR_GLUCOSE_CONTEXT);
    this.racp = await this.getCharacteristic(service, CHAR_RECORD_ACCESS);

    this.feature = await this.readFeature(service);
    const battery = await this.readBattery(server);
    const identity = await this.readDeviceInformation(server);

    this.summary = {
      name: device.name || 'Glucose meter',
      id: device.id || 'unknown',
      battery,
      manufacturer: identity.manufacturer,
      model: identity.model,
      firmware: identity.firmware,
      features: this.feature?.supported ?? [],
    };

    this.hooks.onStatus('connected');
    this.hooks.onDevice(this.summary, this.feature);
    this.hooks.onDiagnostic(
      `Connected to ${this.summary.name} · service 0x1808 · ${
        this.feature ? `${this.feature.supported.length} features` : 'feature value unreadable'
      }`,
    );

    if (!this.racp) {
      this.hooks.onDiagnostic('Record Access Control Point missing — history sync unavailable.');
    }
  }

  /**
   * Subscribe to measurement/context notifications and ask for every stored
   * record. Resolves when the meter answers on RACP, when it goes quiet, or on
   * error. Records themselves arrive through `hooks.onReading` as they stream.
   */
  async syncAll(): Promise<SyncResult> {
    if (!this.measurement) {
      throw new Error('No Glucose Measurement characteristic is available.');
    }
    if (!this.racp) {
      throw new Error(
        'This meter has no Record Access Control Point, so it cannot report stored history. Live readings may still appear during a test.',
      );
    }
    if (this.syncing) {
      throw new Error('A sync is already in progress.');
    }

    this.syncing = true;
    this.hooks.onStatus('syncing');

    await this.subscribe(this.measurement);
    if (this.contextChar) {
      await this.subscribe(this.contextChar).catch(() => {
        this.hooks.onDiagnostic('Measurement Context notifications were refused; continuing without tags.');
      });
    }
    await this.subscribe(this.racp).catch(() => {
      this.hooks.onDiagnostic('RACP indications were refused; falling back to idle timeout.');
    });

    return new Promise<SyncResult>((resolve) => {
      let settled = false;
      let idleTimer: number | undefined;

      const totalTimer = window.setTimeout(() => {
        finish({
          completed: false,
          reason: 'timeout',
          response: null,
          message: 'The meter did not finish reporting within 30 seconds.',
        });
      }, 30_000);

      const finish = (result: SyncResult): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(totalTimer);
        window.clearTimeout(idleTimer);
        this.finishingSync = null;
        this.touchSync = null;
        this.syncing = false;
        this.flushPending();
        this.hooks.onStatus('connected');
        resolve(result);
      };

      const armIdle = (): void => {
        window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          finish({
            completed: true,
            reason: 'timeout',
            response: null,
            message: 'The meter went quiet before confirming the report.',
          });
        }, 5_000);
      };

      this.finishingSync = (response: RacpResponse) => {
        finish({
          completed: response.success,
          reason: 'complete',
          response,
          message: response.label,
        });
      };
      this.touchSync = armIdle;
      armIdle();

      void this.writeRacp(REPORT_ALL_RECORDS).catch((error: unknown) => {
        finish({
          completed: false,
          reason: 'error',
          response: null,
          message: describeBluetoothError(error),
        });
      });
    });
  }

  disconnect(): void {
    this.flushPending();
    const server = this.server;
    const device = this.device;
    this.resetConnectionState();
    try {
      server?.disconnect();
    } catch {
      /* already gone */
    }
    device?.removeEventListener('gattserverdisconnected', this.handleDisconnected);
    this.hooks.onStatus('idle');
  }

  /* --------------------------------------------------------------------- */

  private handleDisconnected = (): void => {
    this.hooks.onDiagnostic('The meter disconnected.');
    this.resetConnectionState();
    this.hooks.onStatus('idle');
    this.hooks.onDisconnect();
  };

  private handleMeasurement = (event: Event): void => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;

    try {
      const reading = parseGlucoseMeasurement(value);
      this.hooks.onDiagnostic(
        `Measurement #${reading.sequence} · ${reading.rawHex}`,
      );
      this.touchSync?.();

      if (reading.contextFollows) {
        this.flushPending();
        const timer = window.setTimeout(() => this.flushPending(), 1_200);
        this.pendingMeasurement = { reading, timer };
      } else {
        this.emit(reading);
      }
    } catch (error) {
      this.hooks.onDiagnostic(
        `Could not decode a measurement: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  };

  private handleContext = (event: Event): void => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    try {
      const context = parseGlucoseContext(value);
      const pending = this.pendingMeasurement;
      if (pending) {
        window.clearTimeout(pending.timer);
        this.pendingMeasurement = null;
        this.emit({ ...pending.reading, context });
      }
      this.hooks.onDiagnostic(`Context · ${context.rawHex}`);
    } catch (error) {
      this.hooks.onDiagnostic(
        `Could not decode measurement context: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  };

  private handleRacp = (event: Event): void => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    const response = parseRacpResponse(value);
    this.hooks.onDiagnostic(`RACP · ${response ? response.label : 'unrecognised response'}`);
    if (response && response.requestOpcode === RACP_OPCODE.REPORT_STORED) {
      this.finishingSync?.(response);
    }
  };

  private emit(reading: GlucoseReading): void {
    this.hooks.onReading(reading);
  }

  private flushPending(): void {
    if (!this.pendingMeasurement) return;
    const { reading, timer } = this.pendingMeasurement;
    this.pendingMeasurement = null;
    window.clearTimeout(timer);
    this.emit(reading);
  }

  private async writeRacp(command: Uint8Array): Promise<void> {
    const characteristic = this.racp;
    if (!characteristic) throw new Error('Record Access Control Point is unavailable.');

    // Fresh, right-sized ArrayBuffer: some stacks reject a view with a longer buffer.
    const payload = new Uint8Array(command.byteLength);
    payload.set(command);

    if (typeof characteristic.writeValueWithResponse === 'function') {
      try {
        await characteristic.writeValueWithResponse(payload);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'NotSupportedError') {
          // Fall through to the unqualified write, which older stacks only expose.
        } else {
          throw error;
        }
      }
    }
    await characteristic.writeValue(payload);
  }

  private async subscribe(
    characteristic: BluetoothRemoteGATTCharacteristic,
  ): Promise<BluetoothRemoteGATTCharacteristic> {
    const supported = characteristic.properties.notify || characteristic.properties.indicate;
    if (!supported) return characteristic;
    try {
      return await characteristic.startNotifications();
    } catch {
      // Already subscribed, or the meter refuses; callers tolerate both.
      return characteristic;
    }
  }

  private async getCharacteristic(
    service: BluetoothRemoteGATTService,
    uuid: number,
  ): Promise<BluetoothRemoteGATTCharacteristic | null> {
    try {
      return await service.getCharacteristic(uuid);
    } catch {
      return null;
    }
  }

  private async readFeature(service: BluetoothRemoteGATTService): Promise<ParsedFeature | null> {
    const characteristic = await this.getCharacteristic(service, CHAR_GLUCOSE_FEATURE);
    if (!characteristic) return null;
    try {
      const value = await characteristic.readValue();
      return parseGlucoseFeature(value);
    } catch {
      return null;
    }
  }

  private async readBattery(server: BluetoothRemoteGATTServer): Promise<number | null> {
    try {
      const service = await server.getPrimaryService(BATTERY_SERVICE);
      const characteristic = await service.getCharacteristic(CHAR_BATTERY_LEVEL);
      const value = await characteristic.readValue();
      return value.byteLength > 0 ? value.getUint8(0) : null;
    } catch {
      return null;
    }
  }

  private async readDeviceInformation(
    server: BluetoothRemoteGATTServer,
  ): Promise<{ manufacturer: string | null; model: string | null; firmware: string | null }> {
    const result = {
      manufacturer: null as string | null,
      model: null as string | null,
      firmware: null as string | null,
    };
    let service: BluetoothRemoteGATTService;
    try {
      service = await server.getPrimaryService(DEVICE_INFORMATION_SERVICE);
    } catch {
      return result;
    }

    const decoder = new TextDecoder();
    const read = async (uuid: number): Promise<string | null> => {
      try {
        const characteristic = await service.getCharacteristic(uuid);
        const value = await characteristic.readValue();
        return decoder.decode(value).replace(/\0+$/g, '').trim() || null;
      } catch {
        return null;
      }
    };

    result.manufacturer = await read(CHAR_MANUFACTURER_NAME);
    result.model = await read(CHAR_MODEL_NUMBER);
    result.firmware = await read(CHAR_FIRMWARE_REVISION);
    return result;
  }

  private resetConnectionState(): void {
    this.flushPending();
    this.finishingSync = null;
    this.touchSync = null;
    this.syncing = false;

    const measurement = this.measurement;
    const contextChar = this.contextChar;
    const racp = this.racp;

    measurement?.removeEventListener('characteristicvaluechanged', this.handleMeasurement);
    contextChar?.removeEventListener('characteristicvaluechanged', this.handleContext);
    racp?.removeEventListener('characteristicvaluechanged', this.handleRacp);

    this.server = null;
    this.device = null;
    this.measurement = null;
    this.contextChar = null;
    this.racp = null;
    this.feature = null;
    this.summary = null;
  }
}
