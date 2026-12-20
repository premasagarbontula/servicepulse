export type UsageRow = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
};
export type Quality = {
  sourceRows: number;
  acceptedRows: number;
  duplicates: number;
  conflicts: number;
  invalidRows: number;
  normalizedNames: number;
  missingLatency: number;
  excludedCosts: number;
};
export type Dataset = {
  rows: UsageRow[];
  quality: Quality;
  services: string[];
  minDate: string;
  maxDate: string;
};
const nonnegative = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;
export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function cleanUsage(raw: unknown[]): Dataset {
  const quality: Quality = {
    sourceRows: raw.length,
    acceptedRows: 0,
    duplicates: 0,
    conflicts: 0,
    invalidRows: 0,
    normalizedNames: 0,
    missingLatency: 0,
    excludedCosts: 0,
  };
  const groups = new Map<string, { row: UsageRow; canonical: boolean }[]>();
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      quality.invalidRows++;
      continue;
    }
    const x = item as Record<string, unknown>;
    if (
      !validDate(x.date) ||
      typeof x.service !== "string" ||
      !x.service.trim() ||
      typeof x.region !== "string" ||
      !x.region.trim() ||
      !nonnegative(x.requests) ||
      !Number.isInteger(x.requests) ||
      !nonnegative(x.errors) ||
      !Number.isInteger(x.errors) ||
      x.errors > x.requests
    ) {
      quality.invalidRows++;
      continue;
    }
    const service = x.service.trim().toLowerCase();
    const row: UsageRow = {
      date: x.date,
      service,
      region: x.region.trim().toLowerCase(),
      requests: x.requests,
      errors: x.errors,
      p95_ms: nonnegative(x.p95_ms) ? x.p95_ms : null,
      cost_usd: nonnegative(x.cost_usd) ? x.cost_usd : null,
    };
    const canonical = x.service === service;
    if (!canonical) quality.normalizedNames++;
    const key = [row.date, row.service, row.region].join("|");
    const group = groups.get(key) ?? [];
    group.push({ row, canonical });
    groups.set(key, group);
  }
  const rows: UsageRow[] = [];
  // Keep identical records once. For a conflict, prefer an unambiguous
  // canonical-spelling record; otherwise quarantine the whole conflicting key.
  for (const group of groups.values()) {
    const distinct = new Map<string, { row: UsageRow; canonical: boolean }>();
    for (const entry of group) {
      const key = JSON.stringify(entry.row);
      const previous = distinct.get(key);
      if (previous) {
        quality.duplicates++;
        entry.canonical ||= previous.canonical;
      }
      distinct.set(key, entry);
    }
    const candidates = [...distinct.values()];
    const canonical = candidates.filter((x) => x.canonical);
    const winner =
      candidates.length === 1
        ? candidates[0]
        : canonical.length === 1
          ? canonical[0]
          : undefined;
    quality.conflicts += candidates.length - (winner ? 1 : 0);
    if (winner) rows.push(winner.row);
  }
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.service.localeCompare(b.service),
  );
  quality.acceptedRows = rows.length;
  quality.missingLatency = rows.filter((r) => r.p95_ms === null).length;
  quality.excludedCosts = rows.filter((r) => r.cost_usd === null).length;
  return {
    rows,
    quality,
    services: [...new Set(rows.map((r) => r.service))].sort(),
    minDate: rows[0]?.date ?? "",
    maxDate: rows.at(-1)?.date ?? "",
  };
}

export function summarize(rows: UsageRow[]) {
  const requests = rows.reduce((n, r) => n + r.requests, 0);
  const errors = rows.reduce((n, r) => n + r.errors, 0);
  const costRows = rows.filter((r) => r.cost_usd !== null);
  const latency = rows
    .flatMap((r) => (r.p95_ms === null ? [] : [r.p95_ms]))
    .sort((a, b) => a - b);
  const mid = Math.floor(latency.length / 2);
  const medianP95 = latency.length
    ? (latency[mid] + latency[Math.floor((latency.length - 1) / 2)]) / 2
    : null;
  return {
    requests,
    errors,
    errorRate: requests ? (errors / requests) * 100 : null,
    cost: costRows.length
      ? costRows.reduce((n, r) => n + Math.round(r.cost_usd! * 100), 0) / 100
      : null,
    costMissing: rows.length - costRows.length,
    medianP95,
    latencyMissing: rows.length - latency.length,
  };
}

export function shiftDate(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function dateRange(from: string, to: string) {
  const days: string[] = [];
  for (let date = from; date <= to; date = shiftDate(date, 1)) days.push(date);
  return days;
}

export function compareService(rows: UsageRow[], end: string) {
  const recent = rows.filter(
    (r) => r.date >= shiftDate(end, -6) && r.date <= end,
  );
  const previous = rows.filter(
    (r) => r.date >= shiftDate(end, -13) && r.date <= shiftDate(end, -7),
  );
  const coverage = (r: UsageRow[]) => new Set(r.map((x) => x.date)).size;
  // Require at least five observations in each seven-calendar-day window.
  if (coverage(recent) < 5 || coverage(previous) < 5) return null;
  const now = summarize(recent).errorRate;
  const before = summarize(previous).errorRate;
  if (now === null || before === null) return null;
  const delta = now - before;
  const meetsRelativeThreshold = before === 0 || now >= before * 1.5;
  return {
    now,
    before,
    delta,
    worsening: delta >= 0.25 && meetsRelativeThreshold,
  };
}
