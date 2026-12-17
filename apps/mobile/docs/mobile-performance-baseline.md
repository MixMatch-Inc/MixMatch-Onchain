# Mobile performance baseline and budget (issue #1682)

Startup and bundle size were never measured for the restored payments app.
This document records the measurement method, the budgets to enforce, and the
placeholder baseline rows that must be filled from a real run before the
budgets are enforced in CI.

## Method

- Cold start: instrument `index.js` with a module-evaluation timestamp and log
  `js-to-interactive` once the first screen renders; run ten cold starts on a
  mid-tier Android device and an iPhone from the same EAS preview build, take
  the median. Record device model and OS in the table below.
- Bundle size: `pnpm --filter mobile bundle:analyze` (`expo export --platform
  ios --output-dir dist-analysis --dev false`) and the android twin script,
  then read `dist-analysis/_expo/static/js/*.js` total bytes; record the sum
  per platform. Hermes bytecode and source-map sizes are recorded alongside
  when available.
- Eager-module audit: list top-level imports in `index.js`/`App.tsx` (camera,
  QR/SVG, shared barrel) and confirm which are lazy candidates; the shared
  package's subpath exports exist precisely so the barrel import can be
  narrowed.

## Budgets

| Metric | Budget |
| --- | --- |
| Cold start, js-to-interactive (Android median) | ≤ 2,500 ms |
| Cold start, js-to-interactive (iOS median) | ≤ 2,000 ms |
| iOS JS bundle (expo export, non-dev) | ≤ 5 MB |
| Android JS bundle (expo export, non-dev) | ≤ 5 MB |

Regressions beyond a budget should fail a CI job; wiring that job is the
follow-up once real numbers exist.

## Baseline (TO BE MEASURED — placeholders)

| Metric | Value |
| --- | --- |
| Cold start, Android median | _not measured_ |
| Cold start, iOS median | _not measured_ |
| iOS JS bundle bytes | _not measured_ |
| Android JS bundle bytes | _not measured_ |
| Measurement environment | _device model/OS to record_ |

## Status

Nothing has been measured by this change: no install, build or profiling was
run. The scripts, budgets and method are the deliverable; filling the
baseline rows and enabling the CI gate are follow-ups.
