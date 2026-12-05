/**
 * Bluetooth SIG Glucose Service (GLS 1.0.1) — constants, decoders and encoders.
 *
 * Everything here is pure: a DataView in, a typed record out. No DOM, no
 * Bluetooth objects, so the protocol layer can be exercised in isolation.
 *
 * Reference: Glucose Service 1.0.1, characteristics 0x2A18 (Measurement),
 * 0x2A34 (Measurement Context), 0x2A51 (Feature), 0x2A52 (RACP).
 */

export const GLUCOSE_SERVICE = 0x1808;
export const CHAR_GLUCOSE_MEASUREMENT = 0x2a18;
export const CHAR_GLUCOSE_CONTEXT = 0x2a34;
export const CHAR_GLUCOSE_FEATURE = 0x2a51;
export const CHAR_RECORD_ACCESS = 0x2a52;

export const BATTERY_SERVICE = 0x180f;
export const CHAR_BATTERY_LEVEL = 0x2a19;

export const DEVICE_INFORMATION_SERVICE = 0x180a;
export const CHAR_MANUFACTURER_NAME = 0x2a29;
export const CHAR_MODEL_NUMBER = 0x2a24;
export const CHAR_FIRMWARE_REVISION = 0x2a26;

export type DisplayUnit = 'mg/dL' | 'mmol/L';
export type BaseUnit = 'kg/L' | 'mol/L';
export type Severity = 'info' | 'warn' | 'critical';

export const MGDL_PER_MMOL = 18.0182;
export const DEFAULT_TARGET_LOW_MGDL = 70;
export const DEFAULT_TARGET_HIGH_MGDL = 180;

/* -------------------------------------------------------------------------- */
/* Labels                                                                      */
/* -------------------------------------------------------------------------- */

/** Sample type nibble (bits 7..4 of the type/location octet). */
const SAMPLE_TYPE_LABELS: Record<number, string> = {
  1: 'Capillary whole blood',
  2: 'Capillary plasma',
  3: 'Venous whole blood',
  4: 'Venous plasma',
  5: 'Arterial whole blood',
  6: 'Arterial plasma',
  7: 'Undetermined whole blood',
  8: 'Undetermined plasma',
  9: 'Interstitial fluid',
  10: 'Control solution',
};

/** Sample location nibble (bits 3..0 of the type/location octet). */
const SAMPLE_LOCATION_LABELS: Record<number, string> = {
  1: 'Finger',
  2: 'Alternate site',
  3: 'Earlobe',
  4: 'Control solution',
  5: 'Not available',
};

const MEAL_LABELS: Record<number, string> = {
  1: 'Preprandial',
  2: 'Postprandial',
  3: 'Fasting',
  4: 'Casual',
  5: 'Bedtime',
};

const TESTER_LABELS: Record<number, string> = {
  1: 'Self',
  2: 'Health care professional',
  3: 'Laboratory',
  4: 'Not available',
};

const HEALTH_LABELS: Record<number, string> = {
  1: 'Minor health issues',
  2: 'Major health issues',
  3: 'During menses',
  4: 'Under stress',
  5: 'No health issues',
};

const CARBOHYDRATE_LABELS: Record<number, string> = {
  1: 'Breakfast',
  2: 'Lunch',
  3: 'Dinner',
  4: 'Snack',
  5: 'Drink',
  6: 'Supper',
  7: 'Brunch',
};

const MEDICATION_LABELS: Record<number, string> = {
  1: 'Rapid acting insulin',
  2: 'Short acting insulin',
  3: 'Intermediate acting insulin',
  4: 'Long acting insulin',
  5: 'Pre-mixed insulin',
};

/** Sensor Status Annunciation bits (16-bit field). */
export const SENSOR_STATUS_FLAGS: { bit: number; label: string; severity: Severity }[] = [
  { bit: 0, label: 'Low battery at time of measurement', severity: 'warn' },
  { bit: 1, label: 'Sensor malfunction or fault', severity: 'critical' },
  { bit: 2, label: 'Insufficient sample size', severity: 'critical' },
  { bit: 3, label: 'Strip insertion error', severity: 'critical' },
  { bit: 4, label: 'Incorrect strip type', severity: 'critical' },
  { bit: 5, label: 'Result higher than device can process', severity: 'warn' },
  { bit: 6, label: 'Result lower than device can process', severity: 'warn' },
  { bit: 7, label: 'Temperature too high', severity: 'warn' },
  { bit: 8, label: 'Temperature too low', severity: 'warn' },
  { bit: 9, label: 'Read interrupted — strip pulled too soon', severity: 'critical' },
  { bit: 10, label: 'General device fault', severity: 'critical' },
  { bit: 11, label: 'Time fault — timestamp may be inaccurate', severity: 'warn' },
];

/** Glucose Feature characteristic bits. */
const FEATURE_LABELS: string[] = [
  'Low battery detection',
  'Sensor malfunction detection',
  'Sample size detection',
  'Strip insertion error detection',
  'Strip type error detection',
  'High result detection',
  'Low result detection',
  'High temperature detection',
  'Low temperature detection',
  'Read interrupt detection',
  'General device fault',
  'Time fault',
  'Multiple bond support',
];

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export interface SensorFlag {
  bit: number;
  label: string;
  severity: Severity;
}

export interface GlucoseContext {
  carbohydrateId: number | null;
  carbohydrateLabel: string | null;
  carbohydrateGrams: number | null;
  meal: number | null;
  mealLabel: string | null;
  tester: number | null;
  testerLabel: string | null;
  health: number | null;
  healthLabel: string | null;
  exerciseSeconds: number | null;
  exerciseIntensity: number | null;
  medicationId: number | null;
  medicationLabel: string | null;
  medicationUnit: 'mg' | 'mL' | null;
  medicationAmount: number | null;
  hba1cPercent: number | null;
  rawHex: string;
}

export interface GlucoseReading {
  id: string;
  sequence: number;
  /** Meter wall-clock time, encoded as ISO with a `Z` suffix but never zone-shifted. */
  measuredAt: string | null;
  offsetMinutes: number;
  /** Concentration exactly as stored in the profile's base unit. */
  valueBase: number | null;
  baseUnit: BaseUnit;
  mgdl: number | null;
  mmol: number | null;
  type: number | null;
  typeLabel: string | null;
  sampleLocation: number | null;
  sampleLocationLabel: string | null;
  sensorStatus: number;
  sensorFlags: SensorFlag[];
  contextFollows: boolean;
  flags: number;
  rawHex: string;
  context?: GlucoseContext;
}

export interface ParsedFeature {
  raw: number;
  supported: string[];
}

export interface SfloatValue {
  value: number | null;
  special: 'NaN' | 'NRes' | 'Infinity' | '-Infinity' | 'Reserved' | null;
}

/* -------------------------------------------------------------------------- */
/* Short float (IEEE 11073-20601 SFLOAT)                                       */
/* -------------------------------------------------------------------------- */

const SFLOAT_SPECIAL: Record<number, SfloatValue['special']> = {
  0x07ff: 'NaN',
  0x0800: 'NRes',
  0x07fe: 'Infinity',
  0x0802: '-Infinity',
  0x0801: 'Reserved',
};

export function decodeSfloat(raw: number): SfloatValue {
  const special = SFLOAT_SPECIAL[raw];
  if (special) return { value: null, special };

  let exponent = (raw >> 12) & 0x000f;
  if (exponent >= 0x8) exponent -= 0x10;

  let mantissa = raw & 0x0fff;
  if (mantissa >= 0x800) mantissa -= 0x1000;

  return { value: mantissa * 10 ** exponent, special: null };
}

/**
 * Build an SFLOAT from its mantissa and power-of-ten exponent
 * (value = mantissa × 10^exponent). Callers pass a mantissa that already fits
 * the 12-bit signed field, which is how meters encode base units such as kg/L.
 */
export function encodeSfloatMantissa(mantissa: number, exponent: number): number {
  return (Math.round(mantissa) & 0x0fff) | ((exponent & 0x000f) << 12);
}

/* -------------------------------------------------------------------------- */
/* Glucose Measurement (0x2A18)                                                */
/* -------------------------------------------------------------------------- */

export function parseGlucoseMeasurement(data: DataView): GlucoseReading {
  if (data.byteLength < 10) {
    throw new RangeError(`Glucose Measurement is too short: ${data.byteLength} bytes`);
  }

  let offset = 0;
  const flags = data.getUint8(offset);
  offset += 1;

  const timeOffsetPresent = (flags & 0x01) !== 0;
  const concentrationPresent = (flags & 0x02) !== 0;
  const molarUnit = (flags & 0x04) !== 0;
  const sensorStatusPresent = (flags & 0x08) !== 0;
  const contextFollows = (flags & 0x10) !== 0;

  const sequence = data.getUint16(offset, true);
  offset += 2;

  const year = data.getUint16(offset, true);
  const month = data.getUint8(offset + 2);
  const day = data.getUint8(offset + 3);
  const hour = data.getUint8(offset + 4);
  const minute = data.getUint8(offset + 5);
  const second = data.getUint8(offset + 6);
  offset += 7;

  let offsetMinutes = 0;
  if (timeOffsetPresent) {
    ensureBytes(data, offset, 2, 'time offset');
    offsetMinutes = data.getInt16(offset, true);
    offset += 2;
  }

  let valueBase: number | null = null;
  let type: number | null = null;
  let sampleLocation: number | null = null;

  if (concentrationPresent) {
    ensureBytes(data, offset, 3, 'glucose concentration');
    valueBase = decodeSfloat(data.getUint16(offset, true)).value;
    offset += 2;
    const typeAndLocation = data.getUint8(offset);
    offset += 1;
    type = (typeAndLocation >> 4) & 0x0f;
    sampleLocation = typeAndLocation & 0x0f;
  }

  let sensorStatus = 0;
  if (sensorStatusPresent) {
    ensureBytes(data, offset, 2, 'sensor status');
    sensorStatus = data.getUint16(offset, true);
    offset += 2;
  }

  const baseUnit: BaseUnit = molarUnit ? 'mol/L' : 'kg/L';
  const converted = convertConcentration(valueBase, baseUnit);
  const measuredAt = buildMeasuredAt({ year, month, day, hour, minute, second }, offsetMinutes);
  const sensorFlags =
    sensorStatus === 0
      ? []
      : SENSOR_STATUS_FLAGS.filter((flag) => (sensorStatus & (1 << flag.bit)) !== 0);

  return {
    id: `seq-${sequence}`,
    sequence,
    measuredAt,
    offsetMinutes,
    valueBase,
    baseUnit,
    mgdl: converted.mgdl,
    mmol: converted.mmol,
    type,
    typeLabel: type === null ? null : (SAMPLE_TYPE_LABELS[type] ?? `Unknown type 0x${type.toString(16)}`),
    sampleLocation,
    sampleLocationLabel:
      sampleLocation === null
        ? null
        : (SAMPLE_LOCATION_LABELS[sampleLocation] ??
          `Unknown location 0x${sampleLocation.toString(16)}`),
    sensorStatus,
    sensorFlags,
    contextFollows,
    flags,
    rawHex: toHex(data),
  };
}

export interface BaseTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * The profile carries no timezone: Base Time is the meter's wall clock and the
 * optional offset is a delta in minutes. We build the instant from UTC parts so
 * the rendered time is exactly what the meter recorded, independent of where
 * this browser happens to be.
 */
export function buildMeasuredAt(parts: BaseTimeParts, offsetMinutes: number): string | null {
  const { year, month, day, hour, minute, second } = parts;
  if (year < 1900 || year > 2200) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  const utc = Date.UTC(year, month - 1, day, hour, minute, second) + offsetMinutes * 60_000;
  if (!Number.isFinite(utc)) return null;
  return new Date(utc).toISOString();
}

function ensureBytes(data: DataView, offset: number, length: number, field: string): void {
  if (offset + length > data.byteLength) {
    throw new RangeError(`Glucose Measurement ended before its ${field} field`);
  }
}

/* -------------------------------------------------------------------------- */
/* Glucose Measurement Context (0x2A34)                                        */
/* -------------------------------------------------------------------------- */

export function parseGlucoseContext(data: DataView): GlucoseContext {
  if (data.byteLength < 3) {
    throw new RangeError(`Glucose Measurement Context is too short: ${data.byteLength} bytes`);
  }

  let offset = 0;
  const flags = data.getUint8(offset);
  offset += 3; // flags + 16-bit sequence number

  if ((flags & 0x80) !== 0) {
    offset += 1; // extended flags are reserved and unused by this app
  }

  const context: GlucoseContext = {
    carbohydrateId: null,
    carbohydrateLabel: null,
    carbohydrateGrams: null,
    meal: null,
    mealLabel: null,
    tester: null,
    testerLabel: null,
    health: null,
    healthLabel: null,
    exerciseSeconds: null,
    exerciseIntensity: null,
    medicationId: null,
    medicationLabel: null,
    medicationUnit: null,
    medicationAmount: null,
    hba1cPercent: null,
    rawHex: toHex(data),
  };

  if ((flags & 0x01) !== 0 && offset + 3 <= data.byteLength) {
    context.carbohydrateId = data.getUint8(offset);
    context.carbohydrateLabel =
      CARBOHYDRATE_LABELS[context.carbohydrateId] ?? null;
    const kilograms = decodeSfloat(data.getUint16(offset + 1, true)).value;
    context.carbohydrateGrams = kilograms === null ? null : round(kilograms * 1000, 1);
    offset += 3;
  }

  if ((flags & 0x02) !== 0 && offset + 1 <= data.byteLength) {
    context.meal = data.getUint8(offset);
    context.mealLabel = MEAL_LABELS[context.meal] ?? null;
    offset += 1;
  }

  if ((flags & 0x04) !== 0 && offset + 1 <= data.byteLength) {
    const byte = data.getUint8(offset);
    context.tester = (byte >> 4) & 0x0f;
    context.health = byte & 0x0f;
    context.testerLabel = TESTER_LABELS[context.tester] ?? null;
    context.healthLabel = HEALTH_LABELS[context.health] ?? null;
    offset += 1;
  }

  if ((flags & 0x08) !== 0 && offset + 3 <= data.byteLength) {
    context.exerciseSeconds = data.getUint16(offset, true);
    context.exerciseIntensity = data.getUint8(offset + 2);
    offset += 3;
  }

  if ((flags & 0x10) !== 0 && offset + 3 <= data.byteLength) {
    context.medicationId = data.getUint8(offset);
    context.medicationLabel = MEDICATION_LABELS[context.medicationId] ?? null;
    const liters = (flags & 0x20) !== 0;
    const amount = decodeSfloat(data.getUint16(offset + 1, true)).value;
    if (amount !== null) {
      context.medicationUnit = liters ? 'mL' : 'mg';
      context.medicationAmount = round(liters ? amount * 1000 : amount * 1_000_000, liters ? 1 : 0);
    }
    offset += 3;
  }

  if ((flags & 0x40) !== 0 && offset + 2 <= data.byteLength) {
    const hba1c = decodeSfloat(data.getUint16(offset, true)).value;
    context.hba1cPercent = hba1c === null ? null : round(hba1c, 1);
  }

  return context;
}

/* -------------------------------------------------------------------------- */
/* Feature (0x2A51)                                                            */
/* -------------------------------------------------------------------------- */

export function parseGlucoseFeature(data: DataView): ParsedFeature {
  if (data.byteLength < 2) {
    return { raw: 0, supported: [] };
  }
  const raw = data.getUint16(0, true);
  const supported = FEATURE_LABELS.filter((_, index) => (raw & (1 << index)) !== 0);
  return { raw, supported };
}

/* -------------------------------------------------------------------------- */
/* Record Access Control Point (0x2A52)                                        */
/* -------------------------------------------------------------------------- */

export const RACP_OPCODE = {
  REPORT_STORED: 0x01,
  DELETE_STORED: 0x02,
  ABORT: 0x03,
  REPORT_COUNT: 0x04,
  COUNT_RESPONSE: 0x05,
  RESPONSE: 0x06,
} as const;

export const RACP_OPERATOR = {
  NULL: 0x00,
  ALL: 0x01,
  LESS_OR_EQUAL: 0x02,
  GREATER_OR_EQUAL: 0x03,
  WITHIN_RANGE: 0x04,
  FIRST: 0x05,
  LAST: 0x06,
} as const;

export const RACP_RESPONSE_LABELS: Record<number, string> = {
  0x01: 'Success',
  0x02: 'Op code not supported',
  0x03: 'Invalid operator',
  0x04: 'Operator not supported',
  0x05: 'Invalid operand',
  0x06: 'No records found',
  0x07: 'Abort unsuccessful',
  0x08: 'Procedure not completed',
  0x09: 'Operand not supported',
};

export interface RacpCommand {
  opcode: number;
  operator: number;
  operand: Uint8Array;
}

export interface RacpResponse {
  opcode: number;
  requestOpcode: number;
  code: number;
  label: string;
  success: boolean;
}

/** `Report Stored Records` + `All records`, the 2-byte request every GLS meter understands. */
export const REPORT_ALL_RECORDS = new Uint8Array([RACP_OPCODE.REPORT_STORED, RACP_OPERATOR.ALL]);

export function parseRacpResponse(data: DataView): RacpResponse | null {
  if (data.byteLength < 3) return null;
  const opcode = data.getUint8(0);
  if (opcode !== RACP_OPCODE.RESPONSE) return null;
  const requestOpcode = data.getUint8(1);
  const code = data.getUint8(2);
  return {
    opcode,
    requestOpcode,
    code,
    label: RACP_RESPONSE_LABELS[code] ?? `Unknown response 0x${code.toString(16)}`,
    success: code === 0x01,
  };
}

/* -------------------------------------------------------------------------- */
/* Units & formatting helpers                                                  */
/* -------------------------------------------------------------------------- */

export interface Concentration {
  mgdl: number | null;
  mmol: number | null;
}

/** Base units are kg/L (customary mg/dL) and mol/L (molar mmol/L). */
export function convertConcentration(value: number | null, baseUnit: BaseUnit): Concentration {
  if (value === null || !Number.isFinite(value)) return { mgdl: null, mmol: null };
  const mgdl = baseUnit === 'kg/L' ? value * 100_000 : value * 1000 * MGDL_PER_MMOL;
  return { mgdl: round(mgdl, 1), mmol: round(mgdl / MGDL_PER_MMOL, 1) };
}

export function displayValue(reading: GlucoseReading, unit: DisplayUnit): number | null {
  if (unit === 'mg/dL') return reading.mgdl === null ? null : Math.round(reading.mgdl);
  return reading.mmol;
}

export function formatGlucose(reading: GlucoseReading, unit: DisplayUnit): string {
  const value = displayValue(reading, unit);
  if (value === null) return '—';
  return unit === 'mg/dL' ? String(value) : value.toFixed(1);
}

export function classify(
  reading: GlucoseReading,
  low = DEFAULT_TARGET_LOW_MGDL,
  high = DEFAULT_TARGET_HIGH_MGDL,
): 'low' | 'in' | 'high' | 'unknown' {
  if (reading.mgdl === null) return 'unknown';
  if (reading.mgdl < low) return 'low';
  if (reading.mgdl > high) return 'high';
  return 'in';
}

export function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function toHex(data: DataView): string {
  const bytes: string[] = [];
  for (let index = 0; index < data.byteLength; index += 1) {
    bytes.push(data.getUint8(index).toString(16).padStart(2, '0'));
  }
  return bytes.join(' ');
}

export function formatByteOffset(index: number): string {
  return `0x${index.toString(16).padStart(2, '0')}`;
}

/* -------------------------------------------------------------------------- */
/* Demo encoder                                                                */
/* -------------------------------------------------------------------------- */

export interface EncodeMeasurementInput {
  sequence: number;
  parts: BaseTimeParts;
  offsetMinutes?: number;
  /** Glucose in mg/dL; encoded as kg/L with a −5 exponent, as real meters do. */
  mgdl: number;
  type?: number;
  sampleLocation?: number;
  sensorStatus?: number;
  contextFollows?: boolean;
}

export function encodeGlucoseMeasurement(input: EncodeMeasurementInput): Uint8Array {
  const offsetMinutes = input.offsetMinutes ?? 0;
  const contextFollows = input.contextFollows ?? false;
  const flags =
    0x01 | 0x02 | (input.sensorStatus ? 0x08 : 0) | (contextFollows ? 0x10 : 0);
  const bytes = new Uint8Array(17);
  const view = new DataView(bytes.buffer);
  let offset = 0;

  view.setUint8(offset, flags);
  offset += 1;
  view.setUint16(offset, input.sequence, true);
  offset += 2;

  view.setUint16(offset, input.parts.year, true);
  view.setUint8(offset + 2, input.parts.month);
  view.setUint8(offset + 3, input.parts.day);
  view.setUint8(offset + 4, input.parts.hour);
  view.setUint8(offset + 5, input.parts.minute);
  view.setUint8(offset + 6, input.parts.second);
  offset += 7;

  view.setInt16(offset, offsetMinutes, true);
  offset += 2;

  // kg/L base unit: 112 mg/dL is 112 × 10^-5 kg/L, exactly how a meter writes it.
  view.setUint16(offset, encodeSfloatMantissa(input.mgdl, -5), true);
  offset += 2;

  const type = input.type ?? 1;
  const location = input.sampleLocation ?? 1;
  view.setUint8(offset, ((type & 0x0f) << 4) | (location & 0x0f));
  offset += 1;

  view.setUint16(offset, input.sensorStatus ?? 0, true);

  return bytes;
}

export function encodeContext(input: {
  sequence: number;
  meal?: number;
  carbsGrams?: number;
  tester?: number;
  health?: number;
  hba1cPercent?: number;
}): Uint8Array {
  let flags = 0;
  if (input.carbsGrams !== undefined) flags |= 0x01;
  if (input.meal !== undefined) flags |= 0x02;
  if (input.tester !== undefined || input.health !== undefined) flags |= 0x04;
  if (input.hba1cPercent !== undefined) flags |= 0x40;

  const bytes = new Uint8Array(16);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  view.setUint8(offset, flags);
  offset += 1;
  view.setUint16(offset, input.sequence, true);
  offset += 2;

  if (input.carbsGrams !== undefined) {
    view.setUint8(offset, 3);
    // Carbohydrate is stored in kg: grams × 10^-3.
    view.setUint16(offset + 1, encodeSfloatMantissa(input.carbsGrams, -3), true);
    offset += 3;
  }
  if (input.meal !== undefined) {
    view.setUint8(offset, input.meal);
    offset += 1;
  }
  if (input.tester !== undefined || input.health !== undefined) {
    view.setUint8(offset, (((input.tester ?? 0) & 0x0f) << 4) | ((input.health ?? 0) & 0x0f));
    offset += 1;
  }
  if (input.hba1cPercent !== undefined) {
    view.setUint16(offset, encodeSfloatMantissa(input.hba1cPercent * 10, -1), true);
    offset += 2;
  }

  return bytes.slice(0, offset);
}
