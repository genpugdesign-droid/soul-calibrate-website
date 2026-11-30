#!/usr/bin/env node
// Requires Node 22.19+, npm, and Chrome. Reports stay outside the checkout.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: 'string', default: '3' },
    output: { type: 'string' },
    compare: { type: 'string' },
    help: { type: 'boolean' }
  }
});
if (values.help) {
  console.log('node scripts/measure-performance.mjs [URL] [--runs 3] [--output DIR] [--compare OLD/summary.json]');
  process.exit(0);
}
const url = new URL(positionals[0] || 'https://magivision.io/');
if (!['http:', 'https:'].includes(url.protocol) || positionals.length > 1) {
  throw new Error('Supply one HTTP or HTTPS URL.');
}
const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1 || runs > 10) {
  throw new Error('--runs must be an integer from 1 to 10.');
}
const baseline = values.compare ? JSON.parse(readFileSync(values.compare, 'utf8')) : null;
const output = values.output ? resolve(values.output) : mkdtempSync(join(tmpdir(), 'magi-performance-'));
if (values.output) mkdirSync(output);
const results = [];
const reports = [];
for (let run = 1; run <= runs; run++) {
  const prefix = join(output, `run-${run}`);
  console.log(`Mobile Lighthouse run ${run}/${runs} for ${url.href}`);
  const child = spawnSync('npx', [
    '--yes', 'lighthouse@13.6.0', url.href,
    '--only-categories=performance',
    '--output=json', '--output=html', `--output-path=${prefix}`,
    `--chrome-flags=${process.env.CHROME_FLAGS || '--headless=new'}`,
    '--quiet'
  ], { stdio: 'inherit' });
  if (child.error || child.status !== 0) {
    throw child.error || new Error(`Lighthouse run ${run} failed with status ${child.status}.`);
  }
  const report = JSON.parse(readFileSync(`${prefix}.report.json`, 'utf8'));
  if (report.runtimeError) throw new Error(JSON.stringify(report.runtimeError));
  const audits = report.audits;
  const metrics = {
    score: report.categories.performance.score * 100,
    fcpMs: audits['first-contentful-paint'].numericValue,
    lcpMs: audits['largest-contentful-paint'].numericValue,
    speedIndexMs: audits['speed-index'].numericValue,
    blockingMs: audits['total-blocking-time'].numericValue,
    layoutShift: audits['cumulative-layout-shift'].numericValue,
    transferredBytes: audits['total-byte-weight'].numericValue,
    nonMediaTransferredBytes: audits['network-requests'].details.items
      .filter(request => request.resourceType !== 'Media')
      .reduce((total, request) => total + (request.transferSize || 0), 0)
  };
  if (!Object.values(metrics).every(Number.isFinite)) throw new Error('A required metric is unavailable.');
  results.push(metrics);
  reports.push(report);
}
const medians = {};
for (const key of Object.keys(results[0])) {
  const sorted = results.map(result => result[key]).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  medians[key] = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const summary = {
  url: url.href,
  measuredAt: new Date().toISOString(),
  lighthouseVersion: reports[0].lighthouseVersion,
  browser: reports[0].environment.hostUserAgent,
  settings: reports[0].configSettings,
  runs: results,
  medians,
  warnings: reports.map(report => report.runWarnings)
};
writeFileSync(join(output, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
if (baseline) {
  if (baseline.runs.length !== runs) throw new Error('Comparison run counts differ.');
  for (const key of ['formFactor', 'throttlingMethod', 'throttling', 'screenEmulation']) {
    if (JSON.stringify(baseline.settings[key]) !== JSON.stringify(summary.settings[key])) {
      throw new Error(`Comparison settings differ for ${key}. Reports were saved without a comparison.`);
    }
  }
  if (baseline.lighthouseVersion !== summary.lighthouseVersion || baseline.browser !== summary.browser) {
    throw new Error('Browser or Lighthouse versions differ. Reports were saved without a comparison.');
  }
}
const rows = Object.entries(medians).map(([metric, value]) => {
  const row = { metric, median: Number(value.toFixed(3)) };
  if (baseline) {
    const before = baseline.medians[metric];
    if (!Number.isFinite(before)) throw new Error(`Baseline is missing ${metric}.`);
    row.before = Number(before.toFixed(3));
    row.change = Number((value - before).toFixed(3));
  }
  return row;
});
console.table(rows);
console.log(`Reports and summary saved in ${output}`);
