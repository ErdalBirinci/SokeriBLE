import type { GlucoseReading } from './glucose.ts';

export interface DeviceSummary {
  name: string;
  id: string;
  battery: number | null;
  manufacturer: string | null;
  model: string | null;
  firmware: string | null;
  features: string[];
}

export const CSV_COLUMNS = [
  'measured_at',
  'glucose',
  'unit',
  'glucose_mg_dl',
  'glucose_mmol_l',
  'sample_type',
  'sample_type_code',
  'sample_location',
  'sample_location_code',
  'meal',
  'meal_code',
  'tester',
  'health',
  'carbohydrate_g',
  'medication',
  'medication_unit',
  'hba1c_percent',
  'sensor_status',
  'sensor_flags',
  'sequence',
  'flags',
  'raw_measurement_hex',
  'raw_context_hex',
] as const;

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(readings: GlucoseReading[], unit: 'mg/dL' | 'mmol/L'): string {
  const lines = [CSV_COLUMNS.join(',')];

  for (const reading of readings) {
    const glucose = unit === 'mg/dL' ? (reading.mgdl === null ? '' : Math.round(reading.mgdl)) : reading.mmol;
    const row = [
      reading.measuredAt ?? '',
      glucose,
      unit,
      reading.mgdl === null ? '' : Math.round(reading.mgdl),
      reading.mmol,
      reading.typeLabel ?? '',
      reading.type ?? '',
      reading.sampleLocationLabel ?? '',
      reading.sampleLocation ?? '',
      reading.context?.mealLabel ?? '',
      reading.context?.meal ?? '',
      reading.context?.testerLabel ?? '',
      reading.context?.healthLabel ?? '',
      reading.context?.carbohydrateGrams ?? '',
      reading.context?.medicationAmount ?? '',
      reading.context?.medicationUnit ?? '',
      reading.context?.hba1cPercent ?? '',
      reading.sensorStatus,
      reading.sensorFlags.map((flag) => flag.label).join('; '),
      reading.sequence,
      `0x${reading.flags.toString(16).padStart(2, '0')}`,
      reading.rawHex,
      reading.context?.rawHex ?? '',
    ];
    lines.push(row.map(csvCell).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}

export function toJson(
  readings: GlucoseReading[],
  unit: 'mg/dL' | 'mmol/L',
  device: DeviceSummary | null,
): string {
  const sorted = [...readings].sort(sortByMeasuredAt);
  const values = sorted.map((reading) => {
    const value = unit === 'mg/dL' ? (reading.mgdl === null ? null : Math.round(reading.mgdl)) : reading.mmol;
    return {
      measured_at: reading.measuredAt,
      time_source: 'meter',
      time_offset_minutes: reading.offsetMinutes,
      glucose: value,
      unit,
      glucose_mg_dl: reading.mgdl === null ? null : Math.round(reading.mgdl),
      glucose_mmol_l: reading.mmol,
      concentration_base_value: reading.valueBase,
      concentration_base_unit: reading.baseUnit,
      sequence: reading.sequence,
      sample: {
        type: reading.typeLabel,
        type_code: reading.type,
        location: reading.sampleLocationLabel,
        location_code: reading.sampleLocation,
      },
      context: reading.context
        ? {
            meal: reading.context.mealLabel,
            meal_code: reading.context.meal,
            tester: reading.context.testerLabel,
            health: reading.context.healthLabel,
            carbohydrate_g: reading.context.carbohydrateGrams,
            medication: reading.context.medicationLabel,
            medication_amount: reading.context.medicationAmount,
            medication_unit: reading.context.medicationUnit,
            hba1c_percent: reading.context.hba1cPercent,
          }
        : null,
      sensor_status: reading.sensorStatus,
      sensor_flags: reading.sensorFlags.map((flag) => flag.label),
      flags: `0x${reading.flags.toString(16).padStart(2, '0')}`,
      raw_measurement_hex: reading.rawHex,
      raw_context_hex: reading.context?.rawHex ?? null,
    };
  });

  return JSON.stringify(
    {
      format: 'sokerible.readings',
      version: 1,
      exported_at: new Date().toISOString(),
      source: {
        app: 'SokeriBLE',
        service: '0x1808',
        profile: 'Bluetooth SIG Glucose Profile 1.0.1',
      },
      device,
      preferred_unit: unit,
      count: values.length,
      readings: values,
    },
    null,
    2,
  );
}

function sortByMeasuredAt(a: GlucoseReading, b: GlucoseReading): number {
  const left = a.measuredAt ?? '';
  const right = b.measuredAt ?? '';
  return left < right ? -1 : left > right ? 1 : a.sequence - b.sequence;
}

export function downloadFile(filename: string, mime: string, contents: string): void {
  const blob = new Blob(['\uFEFF', contents], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportFilename(extension: 'csv' | 'json', date = new Date()): string {
  const stamp = date.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  return `sokerible-${stamp}.${extension}`;
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}
