// Unit tests for the in-house Prometheus metrics registry.
// Based on goldbergyoni/nodejs-testing-best-practices:
// - "Design for lean testing": no shared fixtures, each test arranges its own series
// - Assert on the public contract (Prometheus text exposition), not internals

import {
  incCounter,
  observeHistogram,
  renderMetrics,
  renderGauges,
  resetMetrics,
  HTTP_DURATION_BUCKETS,
  WAIT_MINUTES_BUCKETS,
} from '../metrics';

beforeEach(() => {
  resetMetrics();
});

describe('metrics: counters', () => {
  test('renders a counter with HELP, TYPE and its current value', () => {
    incCounter('tickets_created_total', 'Tickets created', { service: 'svc_info' });

    const text = renderMetrics();

    expect(text).toContain('# HELP tickets_created_total Tickets created');
    expect(text).toContain('# TYPE tickets_created_total counter');
    expect(text).toContain('tickets_created_total{service="svc_info"} 1');
  });

  test('accumulates repeated increments for the same label set', () => {
    incCounter('tickets_called_total', 'Tickets called', { service: 'svc_info', counter: 'Taquilla 1' });
    incCounter('tickets_called_total', 'Tickets called', { service: 'svc_info', counter: 'Taquilla 1' });
    incCounter('tickets_called_total', 'Tickets called', { service: 'svc_info', counter: 'Taquilla 1' }, 3);

    expect(renderMetrics()).toContain('tickets_called_total{counter="Taquilla 1",service="svc_info"} 5');
  });

  test('keeps separate series per label set and sorts labels alphabetically', () => {
    incCounter('http_requests_total', 'HTTP requests', { route: '/healthz', method: 'GET', status: 200 });
    incCounter('http_requests_total', 'HTTP requests', { route: '/healthz', method: 'GET', status: 500 });

    const text = renderMetrics();

    expect(text).toContain('http_requests_total{method="GET",route="/healthz",status="200"} 1');
    expect(text).toContain('http_requests_total{method="GET",route="/healthz",status="500"} 1');
  });

  test('drops undefined/null labels instead of rendering empty values', () => {
    incCounter('notifications_sent_total', 'Notifications sent', { type: 'NEAR', channel: undefined });

    expect(renderMetrics()).toContain('notifications_sent_total{type="NEAR"} 1');
  });

  test('rejects negative increments: counters are monotonic', () => {
    expect(() => incCounter('bad_counter', 'Invalid', {}, -1)).toThrow('cannot decrease');
  });
});

describe('metrics: histograms', () => {
  test('exposes cumulative buckets, +Inf, sum and count', () => {
    observeHistogram('tickets_wait_minutes', 'Wait minutes', 2, { service: 'svc_info' }, [1, 5, 10]);

    const text = renderMetrics();

    expect(text).toContain('# TYPE tickets_wait_minutes histogram');
    expect(text).toContain('tickets_wait_minutes_bucket{service="svc_info",le="1"} 0');
    expect(text).toContain('tickets_wait_minutes_bucket{service="svc_info",le="5"} 1');
    expect(text).toContain('tickets_wait_minutes_bucket{service="svc_info",le="10"} 1');
    expect(text).toContain('tickets_wait_minutes_bucket{service="svc_info",le="+Inf"} 1');
    expect(text).toContain('tickets_wait_minutes_sum{service="svc_info"} 2');
    expect(text).toContain('tickets_wait_minutes_count{service="svc_info"} 1');
  });

  test('accumulates observations across buckets and sorts supplied bounds', () => {
    observeHistogram('test_histogram', 'Test histogram', 2, {}, [10, 1, 5]);
    observeHistogram('test_histogram', 'Test histogram', 7, {}, [10, 1, 5]);

    const text = renderMetrics();

    expect(text).toContain('test_histogram_bucket{le="1"} 0');
    expect(text).toContain('test_histogram_bucket{le="5"} 1');
    expect(text).toContain('test_histogram_bucket{le="10"} 2');
    expect(text).toContain('test_histogram_bucket{le="+Inf"} 2');
    expect(text).toContain('test_histogram_sum 9');
    expect(text).toContain('test_histogram_count 2');
  });

  test('keeps separate series per label set', () => {
    observeHistogram('tickets_wait_minutes', 'Wait minutes', 1, { service: 'svc_a' }, [1, 5]);
    observeHistogram('tickets_wait_minutes', 'Wait minutes', 3, { service: 'svc_b' }, [1, 5]);

    const text = renderMetrics();

    expect(text).toContain('tickets_wait_minutes_count{service="svc_a"} 1');
    expect(text).toContain('tickets_wait_minutes_sum{service="svc_b"} 3');
  });

  test('ignores non-finite observations', () => {
    observeHistogram('ignored_histogram', 'Ignored', Number.NaN);
    observeHistogram('ignored_histogram', 'Ignored', Number.POSITIVE_INFINITY);

    expect(renderMetrics()).not.toContain('ignored_histogram');
  });

  test('exports default bucket presets suitable for SLOs', () => {
    expect(HTTP_DURATION_BUCKETS).toContain(0.25);
    expect(WAIT_MINUTES_BUCKETS).toContain(15);
  });
});

describe('metrics: exposition format', () => {
  test('returns an empty string when nothing was recorded', () => {
    expect(renderMetrics()).toBe('');
  });

  test('escapes backslashes, quotes and newlines in label values', () => {
    // Rendered: label{path="a\"b\\c\nd"} 1
    incCounter('escape_test', 'Escape test', { path: 'a"b\\c\nd' });

    expect(renderMetrics()).toContain('escape_test{path="a\\"b\\\\c\\nd"} 1');
  });

  test('resetMetrics clears counters and histograms', () => {
    incCounter('before_reset', 'Before reset');
    observeHistogram('before_reset_histogram', 'Before reset', 1);

    resetMetrics();

    expect(renderMetrics()).toBe('');
  });
});

describe('metrics: gauges', () => {
  test('renders point-in-time gauges from scrape-time samples', () => {
    const text = renderGauges([
      { name: 'tickets_total', help: 'Total tickets stored', value: 5 },
      { name: 'queue_length', help: 'Tickets waiting per service', value: 2, labels: { service: 'svc_docs' } },
    ]);

    expect(text).toContain('# HELP tickets_total Total tickets stored');
    expect(text).toContain('# TYPE tickets_total gauge');
    expect(text).toContain('tickets_total 5');
    expect(text).toContain('queue_length{service="svc_docs"} 2');
  });

  test('groups samples sharing a metric name under one HELP/TYPE block', () => {
    const text = renderGauges([
      { name: 'queue_length', help: 'Tickets waiting per service', value: 1, labels: { service: 'svc_a' } },
      { name: 'queue_length', help: 'Tickets waiting per service', value: 4, labels: { service: 'svc_b' } },
    ]);

    expect(text.match(/# TYPE queue_length gauge/g)).toHaveLength(1);
    expect(text).toContain('queue_length{service="svc_a"} 1');
    expect(text).toContain('queue_length{service="svc_b"} 4');
  });

  test('returns an empty string when there are no samples', () => {
    expect(renderGauges([])).toBe('');
  });
});
