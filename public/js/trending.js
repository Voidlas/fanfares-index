export const WINDOWS = { '24h': 86400, '7d': 604800, '30d': 2592000, '1y': 31536000 };
export const METRICS = ['sats', 'supporters', 'purchases', 'conversation', 'momentum'];

export function trendingOptions(params) {
  return {
    period: Object.hasOwn(WINDOWS, params.period) ? params.period : '7d',
    kind: params.kind === 'events' ? 'events' : 'creators',
    metric: METRICS.includes(params.metric) ? params.metric : 'sats',
    limit: Math.max(1, Math.min(50, Number.parseInt(params.limit, 10) || 10))
  };
}

export function rankTrending(snapshot, params, network = null) {
  const { period, kind, metric, limit } = trendingOptions(params);
  const compareId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const compareActive = (a, b) => b.value - a.value || b.latestAt - a.latestAt || compareId(a, b);
  const active = [];
  const earlier = [];
  for (const { windows, latest, ...item } of snapshot[kind]) {
    const data = windows[period];
    const value = data[metric];
    const latestAt = latest[metric === 'conversation' ? 'conversation' : 'payments'];
    const direct = network?.direct.includes(item.author.pubkey) || false;
    const via = network?.via[item.author.pubkey] || 0;
    const entry = { ...item, ...data, value, latestAt, direct, via, earlier: value <= 0 };
    // Momentum requires a positive change. Creators who received payment in this
    // window can still appear below the momentum leaders as active entries.
    if (value > 0 || (metric === 'momentum' && data.sats > 0)) {
      entry.earlier = false;
      active.push(entry);
    } else if (latestAt) {
      earlier.push(entry);
    }
  }
  active.sort(compareActive);
  if (network) {
    const affinity = (row) => (row.direct ? 0.3 : 0) + Math.min(row.via, 3) * 0.06;
    const scores = new Map(active.map((row, index) => [row.id, 1 - index / active.length + affinity(row)]));
    active.sort((a, b) => scores.get(b.id) - scores.get(a.id) || compareActive(a, b));
  }
  earlier.sort((a, b) => b.latestAt - a.latestAt || compareId(a, b));
  return {
    asOf: snapshot.asOf, period, kind, metric, activeCount: active.length,
    personalized: Boolean(network), items: [...active, ...earlier].slice(0, limit)
  };
}
