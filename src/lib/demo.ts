import {
  encodeContext,
  encodeGlucoseMeasurement,
  parseGlucoseContext,
  parseGlucoseMeasurement,
  type GlucoseReading,
} from './glucose.ts';
import type { DeviceSummary } from './export.ts';

/**
 * Deterministic sample history for the "Try sample data" path.
 *
 * Values are encoded through the real GLS encoders and decoded through the real
 * parsers, so the demo exercises the same code path as a meter — including the
 * raw hex shown in the inspector.
 */

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY_PLAN = [
  { hour: 7, minute: 42, kind: 'fasting' as const },
  { hour: 12, minute: 38, kind: 'postprandial' as const },
  { hour: 21, minute: 6, kind: 'evening' as const },
];

const MEAL_BY_KIND = {
  fasting: 3,
  postprandial: 2,
  evening: 4,
} as const;

export function createDemoReadings(): { readings: GlucoseReading[]; device: DeviceSummary } {
  const random = mulberry32(20261205);
  const readings: GlucoseReading[] = [];
  const today = new Date();
  let sequence = 1;

  const dayCount = 13;
  const planned: { parts: { year: number; month: number; day: number; hour: number; minute: number; second: number }; kind: 'fasting' | 'postprandial' | 'evening' }[] = [];

  for (let back = dayCount; back >= 0; back -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    for (const slot of DAY_PLAN) {
      // Skip a couple of slots so the history looks lived-in rather than synthetic.
      if (back === 4 && slot.kind === 'evening') continue;
      if (back === 9 && slot.kind === 'postprandial') continue;
      if (back === 1 && slot.kind === 'fasting') continue;
      planned.push({
        parts: {
          year: date.getFullYear(),
          month: date.getMonth() + 1,
          day: date.getDate(),
          hour: slot.hour,
          minute: slot.minute,
          second: Math.floor(random() * 50),
        },
        kind: slot.kind,
      });
    }
  }

  const total = planned.length;
  planned.forEach((entry, index) => {
    const { kind } = entry;
    const phase = index / Math.max(1, total - 1);
    let mgdl: number;

    if (kind === 'fasting') {
      mgdl = 92 + Math.round(random() * 26) + Math.round(Math.sin(phase * 5.2) * 4);
    } else if (kind === 'postprandial') {
      mgdl = 128 + Math.round(random() * 52) + Math.round(Math.sin(phase * 4.1) * 8);
    } else {
      mgdl = 116 + Math.round(random() * 44) + Math.round(Math.cos(phase * 6.3) * 6);
    }

    // Two highs and one low, placed for a realistic spread.
    if (index === Math.round(total * 0.32)) mgdl = 206 + Math.round(random() * 12);
    if (index === Math.round(total * 0.68)) mgdl = 221 + Math.round(random() * 9);
    if (index === Math.round(total * 0.82)) mgdl = 61 + Math.round(random() * 5);

    const sensorStatus = index === Math.round(total * 0.45) ? 0x0001 : 0;
    const hasContext = kind !== 'fasting' || random() > 0.45;

    const measurement = encodeGlucoseMeasurement({
      sequence,
      parts: entry.parts,
      mgdl,
      type: 1,
      sampleLocation: 1,
      sensorStatus,
      contextFollows: hasContext,
    });

    const parsed = parseGlucoseMeasurement(
      new DataView(measurement.buffer, measurement.byteOffset, measurement.byteLength),
    );

    if (hasContext) {
      const contextBytes = encodeContext({
        sequence,
        meal: MEAL_BY_KIND[kind],
        carbsGrams: kind === 'fasting' ? 0 : 24 + Math.round(random() * 46),
        tester: 1,
        health: 5,
        hba1cPercent: sequence === 3 ? 5.6 : undefined,
      });
      parsed.context = parseGlucoseContext(
        new DataView(contextBytes.buffer, contextBytes.byteOffset, contextBytes.byteLength),
      );
    }

    readings.push(parsed);
    sequence += 1;
  });

  return {
    readings,
    device: {
      name: 'Sample meter',
      id: 'sokerible-demo',
      battery: 84,
      manufacturer: 'SokeriBLE demo',
      model: 'GLS reference',
      firmware: '1.0.1',
      features: [
        'Low battery detection',
        'Sensor malfunction detection',
        'Multiple bond support',
      ],
    },
  };
}
