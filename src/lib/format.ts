/**
 * Formatting helpers. Meter timestamps are wall-clock values carried without a
 * timezone, so every formatter pins itself to UTC — otherwise a reading taken at
 * 08:12 on the meter would display as 11:12 for a reader in Istanbul.
 */

const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DATE_ONLY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const TIME_ONLY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const WEEKDAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
});

export function formatMeterDateTime(iso: string | null): string {
  if (!iso) return 'Unknown time';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return DATE_TIME.format(date);
}

export function formatMeterDate(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return DATE_ONLY.format(date);
}

export function formatMeterTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return TIME_ONLY.format(date);
}

export function formatMeterWeekday(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return WEEKDAY.format(date);
}

/** "Today", "Yesterday" or the recorded calendar date. */
export function relativeDay(iso: string | null): string {
  if (!iso) return 'Unknown date';
  const recorded = iso.slice(0, 10);
  if (recorded === localDateKey(new Date())) return 'Today';
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (recorded === localDateKey(yesterday)) return 'Yesterday';
  return formatMeterDate(iso);
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNumber(value: number, decimals = 0): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

export function formatOffset(minutes: number): string {
  if (minutes === 0) return '0 min';
  const sign = minutes > 0 ? '+' : '−';
  return `${sign}${Math.abs(minutes)} min`;
}

export function formatFeatureList(features: string[]): string {
  return features.length === 0 ? 'Not reported' : features.join(' · ');
}
