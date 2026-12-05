import {
  DEFAULT_TARGET_HIGH_MGDL,
  DEFAULT_TARGET_LOW_MGDL,
  MGDL_PER_MMOL,
  classify,
  displayValue,
  type DisplayUnit,
  type GlucoseReading,
} from '../lib/glucose.ts';

interface ChartPoint {
  reading: GlucoseReading;
  time: number;
  value: number;
}

export interface Distribution {
  low: number;
  inRange: number;
  high: number;
  total: number;
}

const DATE_LABEL = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

const TIME_LABEL = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function targetRange(unit: DisplayUnit): { low: number; high: number } {
  return unit === 'mg/dL'
    ? { low: DEFAULT_TARGET_LOW_MGDL, high: DEFAULT_TARGET_HIGH_MGDL }
    : {
        low: Math.round((DEFAULT_TARGET_LOW_MGDL / MGDL_PER_MMOL) * 10) / 10,
        high: Math.round((DEFAULT_TARGET_HIGH_MGDL / MGDL_PER_MMOL) * 10) / 10,
      };
}

export function computeDistribution(readings: GlucoseReading[]): Distribution {
  const distribution: Distribution = { low: 0, inRange: 0, high: 0, total: 0 };
  for (const reading of readings) {
    const bucket = classify(reading);
    if (bucket === 'unknown') continue;
    distribution.total += 1;
    if (bucket === 'low') distribution.low += 1;
    else if (bucket === 'high') distribution.high += 1;
    else distribution.inRange += 1;
  }
  return distribution;
}

function axisLabel(value: number, unit: DisplayUnit): string {
  return unit === 'mg/dL' ? String(Math.round(value)) : value.toFixed(1);
}

function chartPoints(readings: GlucoseReading[], unit: DisplayUnit): ChartPoint[] {
  return readings
    .filter((reading) => reading.measuredAt !== null && displayValue(reading, unit) !== null)
    .map((reading) => ({
      reading,
      time: Date.parse(reading.measuredAt as string),
      value: displayValue(reading, unit) as number,
    }))
    .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value))
    .sort((a, b) => a.time - b.time);
}

export function renderGlucoseChart(readings: GlucoseReading[], unit: DisplayUnit): string {
  const points = chartPoints(readings, unit);
  if (points.length === 0) return '';

  const width = 900;
  const height = 300;
  const margin = { top: 24, right: 18, bottom: 40, left: 54 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  const target = targetRange(unit);
  const values = points.map((point) => point.value);
  const rawMin = Math.min(...values, target.low);
  const rawMax = Math.max(...values, target.high);
  const pad = Math.max((rawMax - rawMin) * 0.12, unit === 'mg/dL' ? 12 : 0.7);
  const yMin = Math.max(0, rawMin - pad);
  const yMax = rawMax + pad;

  const firstTime = points[0]?.time ?? 0;
  const lastTime = points[points.length - 1]?.time ?? 0;
  const timeSpan = lastTime - firstTime || 3_600_000;

  const x = (time: number): number =>
    margin.left + ((time - firstTime) / timeSpan) * plotWidth;
  const y = (value: number): number =>
    margin.top + (1 - (value - yMin) / (yMax - yMin)) * plotHeight;

  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) =>
    yMin + ((yMax - yMin) * index) / tickCount,
  );

  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.time).toFixed(1)} ${y(point.value).toFixed(1)}`)
    .join(' ');
  const baseline = margin.top + plotHeight;
  const areaPath = `${linePath} L${x(lastTime).toFixed(1)} ${baseline} L${x(firstTime).toFixed(1)} ${baseline} Z`;

  const gridlines = ticks
    .map((tick) => {
      const position = y(tick).toFixed(1);
      return `<line class="chart-grid" x1="${margin.left}" y1="${position}" x2="${width - margin.right}" y2="${position}" />
        <text class="chart-axis" x="${margin.left - 12}" y="${position}" text-anchor="end" dominant-baseline="middle">${axisLabel(tick, unit)}</text>`;
    })
    .join('');

  const bandTop = y(target.high);
  const bandBottom = y(target.low);

  const labelIndices = new Set<number>([
    0,
    Math.floor((points.length - 1) / 2),
    points.length - 1,
  ]);

  const xLabels = [...labelIndices]
    .filter((index) => index >= 0 && index < points.length)
    .map((index) => {
      const point = points[index];
      if (!point) return '';
      const date = new Date(point.time);
      const anchor = index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle';
      return `<text class="chart-axis" x="${x(point.time).toFixed(1)}" y="${height - 22}" text-anchor="${anchor}">${DATE_LABEL.format(date)}</text>
        <text class="chart-axis" x="${x(point.time).toFixed(1)}" y="${height - 9}" text-anchor="${anchor}" opacity="0.72">${TIME_LABEL.format(date)}</text>`;
    })
    .join('');

  const dots =
    points.length <= 160
      ? points
          .map((point) => {
            const bucket = classify(point.reading);
            const label = `${DATE_LABEL.format(new Date(point.time))} ${TIME_LABEL.format(
              new Date(point.time),
            )} — ${axisLabel(point.value, unit)} ${unit}`;
            return `<circle class="chart-dot${bucket === 'low' ? ' is-low' : bucket === 'high' ? ' is-high' : ''}" cx="${x(point.time).toFixed(1)}" cy="${y(point.value).toFixed(1)}" r="3.4"><title>${label}</title></circle>`;
          })
          .join('')
      : '';

  const summary = `${points.length} readings from ${DATE_LABEL.format(
    new Date(firstTime),
  )} to ${DATE_LABEL.format(new Date(lastTime))}`;

  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Glucose trend, ${summary}">
    <defs>
      <linearGradient id="chart-gradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0f5f4e" stop-opacity="0.16" />
        <stop offset="100%" stop-color="#0f5f4e" stop-opacity="0" />
      </linearGradient>
    </defs>
    <rect class="chart-band" x="${margin.left}" y="${bandTop.toFixed(1)}" width="${plotWidth}" height="${Math.max(0, bandBottom - bandTop).toFixed(1)}" rx="3" />
    <text class="chart-band-label" x="${margin.left + 8}" y="${(bandTop + 14).toFixed(1)}">Target ${axisLabel(target.low, unit)}–${axisLabel(target.high, unit)}</text>
    ${gridlines}
    <path class="chart-area" d="${areaPath}" />
    <path class="chart-line" d="${linePath}" />
    ${dots}
    ${xLabels}
  </svg>`;
}
