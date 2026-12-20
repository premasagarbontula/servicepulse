# ServicePulse

An operations dashboard for the supplied October 1–30, 2026 service usage dataset. Built with Next.js App Router, TypeScript and plain CSS. No database, credentials or third-party API are required.

## Run locally

Prerequisites: Node.js 20.19.5 or newer and npm.

After cloning the repository, run this single command:

```bash
npm ci && npm run dev
```

Open http://localhost:3000.

```bash
npm test          # Data cleaning and aggregation tests
npm run check     # TypeScript
npm run build     # Production build
npm start         # Run the production build
```

## What the operations lead sees

- **Observed Requests**: accepted traffic records over the selected period.
- **Observed Error Rate**: total observed errors divided by total observed requests, not an average of per-row percentages.
- **Recorded spend**: sum of valid costs; marked partial when values are excluded.
- Daily error rate chart, service comparison table, and an automated reliability flag.
- Service/date filters and text search by service or region. The selected date range is shown in the header, and an empty selection presents a single reset action. All summaries, chart, table and alerts change with the selection.
- A service is flagged if its error rate in the last seven calendar days rises by at least 0.25 percentage points and 50% relative compared with the previous seven days (at least five observed days per window). When the previous error rate is zero, only the 0.25 percentage-point absolute threshold is used. This is a simple triage heuristic, not an SLA or an anomaly detection model. The default view is the entire dataset; the comparison is anchored to the last selected data date, not today's date.
- The service table exposes column headers and the active descending sort order to assistive technology.

## Data cleaning

The original JSON is included unchanged in `data/service-usage.json`. The API applies pure cleaning functions before returning records. The source contains 241 records; 239 are accepted across eight services.

| Issue                                     | Handling                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate payments-api record on Oct 12   | Keep one identical normalized record per date/service/region.                                                                                                                                  |
| Conflicting Payments-API record on Oct 19 | Normalize case and whitespace, keep the uniquely canonical payments-api record, exclude the conflicting variant. Its measurements resemble web-gateway, but we cannot verify that attribution. |
| Missing web-gateway on Oct 19             | Leave missing; do not impute or treat as zero. Surface service-day coverage.                                                                                                                   |
| Two null p95 values                       | Keep valid requests, errors and spend; exclude missing latency when computing median daily p95.                                                                                                |
| Negative search cost on Oct 9             | Treat cost as unknown; keep valid traffic and latency. Recorded spend is therefore incomplete, not a confirmed billing total.                                                                  |
| Invalid dates/counts, if encountered      | Reject impossible dates, negative/noninteger counts, counts where errors exceed requests, and missing service or region.                                                                       |

Median daily p95 is the median of available reported daily p95 values (equally weighted by row), not an aggregate request-level percentile. Missing denominators produce no rate, not 0%. No corrections are guessed.

## Small API

`GET /api/usage` returns cleaned rows, source-wide quality counters, available services, and the dataset date bounds.

Query parameters are optional:

- `service`: exact normalized service name
- `from`, `to`: inclusive YYYY-MM-DD endpoints within the dataset
- `search`: case-insensitive service or region substring

Example: http://localhost:3000/api/usage?service=search&from=2026-10-24&to=2026-10-30

Invalid service or date parameters give HTTP 400. The dashboard fetches the small dataset once and filters locally for instant interaction. No server requests are needed for filter changes.

## Structure

- `app/api/usage/route.ts` – API, validation and server-side filtering
- `app/page.tsx` – dashboard page
- `components/dashboard.tsx` – client dashboard and filters
- `lib/usage.ts` – shared pure data cleaning, summaries and comparison functions
- `tests/usage.test.ts` – tests using fixtures and the original dataset

Tests cover the supplied data issues, weighted summaries, alert thresholds including a zero baseline, conflicting normalized records, missing measurements and invalid input.

## What I would change with more time

Add service-specific reliability thresholds or agreed SLOs instead of one generic alert rule, with explicit baseline and minimum observation requirements.

## Dataset

Supplied by the take-home assignment: https://hiring.id8devhub.com/datasets/service-usage.json.
This project includes only assignment data and original project code.
