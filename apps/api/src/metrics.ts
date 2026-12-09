// Lightweight Prometheus metrics registry (no external dependencies).
// Supports counters and histograms with label sets, rendered in the
// Prometheus text exposition format v0.0.4.
// SRE / Observability-Driven Development: the /metrics endpoint exposes
// these series for scraping; see docs/observability.md for the contract.

export type Labels = Record<string, string | number | undefined>;

type LabelPairs = [string, string][];

type CounterSeries = { labels: LabelPairs; value: number };
type CounterEntry = { help: string; series: Map<string, CounterSeries> };

type HistogramSeries = {
  labels: LabelPairs;
  bucketCounts: number[];
  sum: number;
  count: number;
};
type HistogramEntry = { help: string; buckets: number[]; series: Map<string, HistogramSeries> };

const counters = new Map<string, CounterEntry>();
const histograms = new Map<string, HistogramEntry>();

/** Latency buckets (seconds) suitable for web request SLOs. */
export const HTTP_DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5];
/** Wait-time buckets (minutes) for queue analytics. */
export const WAIT_MINUTES_BUCKETS = [1, 2, 5, 10, 15, 30, 60];

function normalizeLabels(labels: Labels = {}): LabelPairs {
  return Object.entries(labels)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [k, String(v)] as [string, string])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function formatLabels(pairs: LabelPairs): string {
  if (pairs.length === 0) return '';
  return `{${pairs.map(([k, v]) => `${k}="${escapeLabelValue(v)}"`).join(',')}}`;
}

function seriesKey(pairs: LabelPairs): string {
  return pairs.map(([k, v]) => `${k}=${v}`).join('\u0000');
}

/** Increments a counter series. Counters are monotonic: negative values throw. */
export function incCounter(name: string, help: string, labels: Labels = {}, value = 1): void {
  if (value < 0) throw new Error(`counter ${name} cannot decrease`);
  let entry = counters.get(name);
  if (!entry) {
    entry = { help, series: new Map() };
    counters.set(name, entry);
  }
  const pairs = normalizeLabels(labels);
  const key = seriesKey(pairs);
  const current = entry.series.get(key);
  if (current) current.value += value;
  else entry.series.set(key, { labels: pairs, value });
}

/** Records an observation in a histogram series (cumulative buckets + sum + count). */
export function observeHistogram(
  name: string,
  help: string,
  value: number,
  labels: Labels = {},
  buckets: number[] = WAIT_MINUTES_BUCKETS
): void {
  if (!Number.isFinite(value)) return;
  let entry = histograms.get(name);
  if (!entry) {
    entry = { help, buckets: [...buckets].sort((a, b) => a - b), series: new Map() };
    histograms.set(name, entry);
  }
  const pairs = normalizeLabels(labels);
  const key = seriesKey(pairs);
  let series = entry.series.get(key);
  if (!series) {
    series = { labels: pairs, bucketCounts: new Array(entry.buckets.length).fill(0), sum: 0, count: 0 };
    entry.series.set(key, series);
  }
  entry.buckets.forEach((bound, i) => {
    if (value <= bound) series!.bucketCounts[i] += 1;
  });
  series.sum += value;
  series.count += 1;
}

/** Renders every counter and histogram as Prometheus text. */
export function renderMetrics(): string {
  const lines: string[] = [];
  for (const [name, entry] of counters) {
    lines.push(`# HELP ${name} ${entry.help}`, `# TYPE ${name} counter`);
    for (const series of entry.series.values()) {
      lines.push(`${name}${formatLabels(series.labels)} ${series.value}`);
    }
  }
  for (const [name, entry] of histograms) {
    lines.push(`# HELP ${name} ${entry.help}`, `# TYPE ${name} histogram`);
    for (const series of entry.series.values()) {
      entry.buckets.forEach((bound, i) => {
        lines.push(`${name}_bucket${formatLabels([...series.labels, ['le', String(bound)]])} ${series.bucketCounts[i]}`);
      });
      lines.push(`${name}_bucket${formatLabels([...series.labels, ['le', '+Inf']])} ${series.count}`);
      lines.push(`${name}_sum${formatLabels(series.labels)} ${series.sum}`);
      lines.push(`${name}_count${formatLabels(series.labels)} ${series.count}`);
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/**
 * Renders point-in-time gauges (e.g. derived from the DB at scrape time).
 * Samples sharing a name are grouped under a single HELP/TYPE block.
 */
export function renderGauges(
  samples: { name: string; help: string; value: number; labels?: Labels }[]
): string {
  const groups = new Map<string, { help: string; samples: { labels: LabelPairs; value: number }[] }>();
  for (const sample of samples) {
    let group = groups.get(sample.name);
    if (!group) {
      group = { help: sample.help, samples: [] };
      groups.set(sample.name, group);
    }
    group.samples.push({ labels: normalizeLabels(sample.labels), value: sample.value });
  }
  const lines: string[] = [];
  for (const [name, group] of groups) {
    lines.push(`# HELP ${name} ${group.help}`, `# TYPE ${name} gauge`);
    for (const sample of group.samples) {
      lines.push(`${name}${formatLabels(sample.labels)} ${sample.value}`);
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/** Clears all in-process series. Intended for tests. */
export function resetMetrics(): void {
  counters.clear();
  histograms.clear();
}
