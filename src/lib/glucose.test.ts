import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REPORT_ALL_RECORDS,
  convertConcentration,
  decodeSfloat,
  encodeContext,
  encodeGlucoseMeasurement,
  encodeSfloatMantissa,
  parseGlucoseContext,
  parseGlucoseMeasurement,
  parseGlucoseFeature,
  parseRacpResponse,
} from './glucose.ts';

const PARTS = { year: 2026, month: 12, day: 5, hour: 8, minute: 12, second: 30 };

test('decodes a kg/L Glucose Measurement frame', () => {
  const bytes = encodeGlucoseMeasurement({
    sequence: 42,
    parts: PARTS,
    mgdl: 112,
    sensorStatus: 0x0001,
    contextFollows: true,
  });
  const reading = parseGlucoseMeasurement(
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  );

  assert.equal(reading.sequence, 42);
  assert.equal(reading.baseUnit, 'kg/L');
  assert.equal(Math.round(reading.mgdl ?? 0), 112);
  assert.equal(reading.mmol, 6.2);
  assert.equal(reading.typeLabel, 'Capillary whole blood');
  assert.equal(reading.sampleLocationLabel, 'Finger');
  assert.equal(reading.sensorFlags.length, 1);
  assert.equal(reading.sensorFlags[0]?.bit, 0);
  assert.equal(reading.contextFollows, true);
  assert.equal(reading.measuredAt, '2026-12-05T08:12:30.000Z');
  assert.equal(reading.flags, 0x1b);
});

test('keeps meter wall-clock time independent of the host timezone', () => {
  const bytes = encodeGlucoseMeasurement({
    sequence: 1,
    parts: { year: 2026, month: 1, day: 2, hour: 23, minute: 5, second: 0 },
    offsetMinutes: 60,
    mgdl: 100,
  });
  const reading = parseGlucoseMeasurement(
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  );
  assert.equal(reading.measuredAt, '2026-01-03T00:05:00.000Z');
  assert.equal(reading.offsetMinutes, 60);
});

test('decodes a mol/L frame into mmol/L and mg/dL', () => {
  const payload = new Uint8Array(10);
  const view = new DataView(payload.buffer);
  view.setUint8(0, 0x06); // concentration present + mol/L
  view.setUint16(1, 7, true);
  view.setUint16(3, 2026, true);
  view.setUint8(5, 6);
  view.setUint8(6, 1);
  view.setUint8(7, 9);
  view.setUint8(8, 30);
  view.setUint8(9, 0);
  // A molar frame needs the value and type octet; extend the buffer accordingly.
  const extended = new Uint8Array(13);
  extended.set(payload);
  const extendedView = new DataView(extended.buffer);
  extendedView.setUint16(10, encodeSfloatMantissa(55, -4), true);
  extendedView.setUint8(12, 0x11);

  const reading = parseGlucoseMeasurement(extendedView);
  assert.equal(reading.baseUnit, 'mol/L');
  assert.equal(reading.mmol, 5.5);
  assert.equal(reading.mgdl, 99.1);
  assert.equal(reading.measuredAt, '2026-06-01T09:30:00.000Z');
});

test('decodes SFLOAT special values and exponents', () => {
  assert.equal(decodeSfloat(0x07ff).special, 'NaN');
  assert.equal(decodeSfloat(0x07ff).value, null);
  assert.equal(decodeSfloat(0x0800).special, 'NRes');
  assert.equal(decodeSfloat(0x0802).special, '-Infinity');
  assert.equal(decodeSfloat(0xe113).value, 2.75);
  assert.equal(decodeSfloat(encodeSfloatMantissa(-55, -1)).value, -5.5);
});

test('decodes Measurement Context tags', () => {
  const bytes = encodeContext({
    sequence: 7,
    meal: 2,
    carbsGrams: 45,
    tester: 1,
    health: 5,
    hba1cPercent: 5.6,
  });
  const context = parseGlucoseContext(
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  );

  assert.equal(context.meal, 2);
  assert.equal(context.mealLabel, 'Postprandial');
  assert.equal(context.carbohydrateGrams, 45);
  assert.equal(context.testerLabel, 'Self');
  assert.equal(context.healthLabel, 'No health issues');
  assert.equal(context.hba1cPercent, 5.6);
});

test('reads the Feature bitfield', () => {
  const feature = parseGlucoseFeature(new DataView(new Uint8Array([0x03, 0x10]).buffer));
  assert.equal(feature.raw, 0x1003);
  assert.deepEqual(feature.supported, [
    'Low battery detection',
    'Sensor malfunction detection',
    'Multiple bond support',
  ]);
});

test('interprets RACP responses', () => {
  const success = parseRacpResponse(new DataView(new Uint8Array([0x06, 0x01, 0x01]).buffer));
  assert.equal(success?.success, true);
  assert.equal(success?.label, 'Success');

  const empty = parseRacpResponse(new DataView(new Uint8Array([0x06, 0x01, 0x06]).buffer));
  assert.equal(empty?.success, false);
  assert.equal(empty?.label, 'No records found');

  assert.equal(parseRacpResponse(new DataView(new Uint8Array([0x01, 0x01]).buffer)), null);
  assert.deepEqual([...REPORT_ALL_RECORDS], [0x01, 0x01]);
});

test('converts base units into display units', () => {
  const customary = convertConcentration(0.00112, 'kg/L');
  assert.equal(Math.round(customary.mgdl ?? 0), 112);
  assert.equal(customary.mmol, 6.2);

  const molar = convertConcentration(0.0055, 'mol/L');
  assert.equal(molar.mmol, 5.5);
  assert.equal(molar.mgdl, 99.1);
});

test('rejects truncated frames instead of inventing values', () => {
  const short = new DataView(new Uint8Array([0x02, 0x01, 0x00]).buffer);
  assert.throws(() => parseGlucoseMeasurement(short), /too short/);
});
