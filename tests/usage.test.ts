import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cleanUsage,
  summarize,
  compareService,
  validDate,
} from "../lib/usage.ts";

const comparisonRows = (beforeErrors: number, recentErrors: number) =>
  Array.from({ length: 14 }, (_, index) => ({
    date: `2026-10-${String(index + 1).padStart(2, "0")}`,
    service: "test-service",
    region: "test-region",
    requests: 100_000,
    errors: index < 7 ? beforeErrors : recentErrors,
    p95_ms: 100,
    cost_usd: 1,
  }));

test("real dataset: deduplicate, quarantine conflict, and preserve valid fields", () => {
  const raw = JSON.parse(
    readFileSync(
      new URL("../data/service-usage.json", import.meta.url),
      "utf8",
    ),
  );
  const data = cleanUsage(raw);
  assert.equal(data.quality.sourceRows, 241);
  assert.equal(data.rows.length, 239);
  assert.equal(data.services.length, 8);
  assert.equal(data.quality.duplicates, 1);
  assert.equal(data.quality.conflicts, 1);
  assert.equal(data.quality.missingLatency, 2);
  assert.equal(data.quality.excludedCosts, 1);
  assert.equal(
    data.rows.find(
      (r) => r.service === "payments-api" && r.date === "2026-10-19",
    )?.requests,
    95398,
  );
  assert.equal(
    data.rows.some(
      (r) => r.service === "web-gateway" && r.date === "2026-10-19",
    ),
    false,
  );
  const negative = data.rows.find(
    (r) => r.service === "search" && r.date === "2026-10-09",
  );
  assert.equal(negative?.cost_usd, null);
  assert.equal(negative?.requests, 273809);
});

test("summary uses weighted error rate and excludes unknown measurements", () => {
  const template = {
    date: "2026-10-01",
    service: "auth-api",
    region: "ap-south-1",
  };
  const result = summarize([
    { ...template, requests: 100, errors: 10, p95_ms: null, cost_usd: null },
    { ...template, requests: 900, errors: 9, p95_ms: 200, cost_usd: 10.5 },
  ]);
  assert.equal(result.requests, 1000);
  assert.equal(result.errorRate, 1.9);
  assert.equal(result.cost, 10.5);
  assert.equal(result.medianP95, 200);
  assert.equal(summarize([]).errorRate, null);
  assert.equal(summarize([]).cost, null);
});

test("real dataset: search is worsening; insufficient coverage does not trigger a warning", () => {
  const raw = JSON.parse(
    readFileSync(
      new URL("../data/service-usage.json", import.meta.url),
      "utf8",
    ),
  );
  const data = cleanUsage(raw);
  const search = data.rows.filter((r) => r.service === "search");
  assert.equal(compareService(search, data.maxDate)?.worsening, true);
  assert.equal(compareService(search.slice(-7), data.maxDate), null);
});

test("alert thresholds require the absolute and relative boundaries", () => {
  assert.equal(
    compareService(comparisonRows(500, 750), "2026-10-14")?.worsening,
    true,
  );
  assert.equal(
    compareService(comparisonRows(600, 850), "2026-10-14")?.worsening,
    false,
  );
  assert.equal(
    compareService(comparisonRows(100, 349), "2026-10-14")?.worsening,
    false,
  );
});

test("a zero baseline uses only the absolute increase threshold", () => {
  assert.equal(
    compareService(comparisonRows(0, 250), "2026-10-14")?.worsening,
    true,
  );
  assert.equal(
    compareService(comparisonRows(0, 249), "2026-10-14")?.worsening,
    false,
  );
});

test("conflicting normalized records prefer one canonical spelling", () => {
  const template = {
    date: "2026-10-01",
    region: "ap-south-1",
    errors: 1,
    p95_ms: 100,
    cost_usd: 1,
  };
  const data = cleanUsage([
    { ...template, service: "payments-api", requests: 100 },
    { ...template, service: "Payments-API", requests: 900 },
  ]);
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].requests, 100);
  assert.equal(data.quality.conflicts, 1);
  assert.equal(data.quality.normalizedNames, 1);
});

test("missing measurements do not discard otherwise valid traffic", () => {
  const data = cleanUsage([
    {
      date: "2026-10-01",
      service: "test",
      region: "test-region",
      requests: 100,
      errors: 2,
      p95_ms: null,
      cost_usd: null,
    },
  ]);
  const result = summarize(data.rows);
  assert.equal(data.rows.length, 1);
  assert.equal(result.requests, 100);
  assert.equal(result.errorRate, 2);
  assert.equal(result.medianP95, null);
  assert.equal(result.cost, null);
  assert.equal(data.quality.missingLatency, 1);
  assert.equal(data.quality.excludedCosts, 1);
});

test("reject impossible dates and invalid counts", () => {
  assert.equal(validDate("2026-02-30"), false);
  assert.equal(validDate("2026-10-01"), true);
  const data = cleanUsage([
    {
      date: "2026-10-01",
      service: "test",
      region: "ap-south-1",
      requests: 10,
      errors: 11,
      p95_ms: 100,
      cost_usd: 1,
    },
  ]);
  assert.equal(data.quality.invalidRows, 1);
  assert.equal(data.rows.length, 0);
});
