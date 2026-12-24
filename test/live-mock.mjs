/**
 * live-mock.mjs — runs the whole Actor on its live path against a local mock of data.go.kr.
 * All product and company names in the mock data are fictional.
 * Run: node test/live-mock.mjs
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { startRegistryMock } from './registry-mock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE = path.join(ROOT, '.dry-run-storage');

function readJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort().map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
}

async function runActor(input, registry) {
  const kv = path.join(STORAGE, 'key_value_stores', 'default');
  fs.rmSync(STORAGE, { recursive: true, force: true });
  fs.mkdirSync(kv, { recursive: true });
  fs.writeFileSync(path.join(kv, 'INPUT.json'), JSON.stringify(input));
  registry.requests.length = 0;

  const child = spawn(process.execPath, ['src/main.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      CRAWLEE_STORAGE_DIR: STORAGE,
      CRAWLEE_PURGE_ON_START: 'false',
      APIFY_IS_AT_HOME: '',
      APIFY_TOKEN: '',
      DATA_GO_KR_API_KEY: 'test+secret/key==',
      MFDS_API_BASE: registry.baseUrl,
    },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exitCode = await new Promise((resolve) => child.on('close', resolve));
  const items = readJsonFiles(path.join(STORAGE, 'datasets', 'default'));
  const [summary] = [path.join(kv, 'RUN_SUMMARY.json')].filter(fs.existsSync).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
  return {
    exitCode,
    output,
    summary,
    records: items.filter((row) => row.recordType !== 'check_result'),
    checks: items.filter((row) => row.recordType === 'check_result'),
  };
}

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}

const registry = await startRegistryMock();
try {
  console.log('Live path against a mock registry');

  await check('an English word finds every Korean spelling, without duplicates', async () => {
    const run = await runActor({ queries: ['sunscreen'] }, registry);
    assert.equal(run.exitCode, 0, run.output);
    assert.deepEqual(run.records.map((row) => row.productNameKo).sort(), ['글로우랩 데일리 선크림', '퓨어리프 썬크림 SPF50']);
    assert.ok(run.records.every((row) => row.query === 'sunscreen' && row.isSample === false && row.sampleNotice === null));
    assert.equal(run.checks.length, 1);
    assert.equal(run.checks[0].status, 'records_found');
    assert.equal(run.checks[0].matchCount, 2);
    assert.deepEqual([...run.checks[0].matchedRecordIds].sort(), run.records.map((row) => row.recordId).sort());
  });

  await check('several words must all match', async () => {
    const run = await runActor({ queries: ['vitamin c serum'] }, registry);
    assert.deepEqual(run.records.map((row) => row.productNameKo), ['글로우랩 비타민C 세럼']);
  });

  await check('no match is an explicit answer, and unknown words are never searched', async () => {
    const run = await runActor({ queries: ['eyeliner', 'Zorblax serum'] }, registry);
    assert.equal(run.records.length, 0);
    assert.deepEqual(run.checks.map((row) => row.status), ['no_record_found', 'not_checked']);
    assert.ok(registry.requests.every((request) => !/세럼|Zorblax/i.test(request.ITEM_NAME ?? '')));
  });

  await check('a Korean company name typed as a search term finds that company', async () => {
    const run = await runActor({ queries: ['한빛뷰티'] }, registry);
    assert.equal(run.checks[0].status, 'records_found');
    assert.ok(run.records.length >= 2 && run.records.every((row) => row.companyNameKo === '한빛뷰티(주)'));
  });

  await check('a record found by two terms is returned once and counted for both', async () => {
    const run = await runActor({ queries: ['sunscreen', '글로우랩 데일리'] }, registry);
    assert.equal(run.records.filter((row) => row.productNameKo === '글로우랩 데일리 선크림').length, 1);
    assert.deepEqual(run.checks.map((row) => row.matchCount), [2, 1]);
  });

  await check('a registry error is reported as failed, not as "no record"', async () => {
    registry.failWhen = (params) => params.ITEM_NAME === '마스카라';
    const run = await runActor({ queries: ['mascara', 'lip balm'] }, registry);
    registry.failWhen = null;
    assert.equal(run.exitCode, 0);
    assert.deepEqual(run.checks.map((row) => row.status), ['check_failed', 'records_found']);
    assert.equal(run.summary.errors.length, 1);
    assert.ok(!run.output.includes('test+secret/key=='), 'the API key never reaches the log');
    assert.ok(!JSON.stringify(run.summary).includes('secret'), 'the API key never reaches the summary');
  });

  await check('when every registry call fails, the run fails', async () => {
    registry.failWhen = () => true;
    const run = await runActor({ queries: ['lip balm'] }, registry);
    registry.failWhen = null;
    assert.equal(run.exitCode, 1);
    assert.equal(run.checks[0].status, 'check_failed');
  });

  await check('maxResultsPerSource applies to each search term', async () => {
    const run = await runActor({ queries: ['serum', 'cream'], maxResultsPerSource: 1 }, registry);
    assert.deepEqual(run.checks.map((row) => row.matchCount), [1, 1]);
  });

  await check('ingredient lookups: server filter, full scan and partial scan', async () => {
    const run = await runActor({ mode: 'cosmetic_ingredients', queries: ['Niacinamide', 'Testextract-7', 'Testextract-1400'] }, registry);
    assert.deepEqual(run.checks.map((row) => row.status), ['records_found', 'records_found', 'not_fully_checked']);
    assert.equal(run.records[0].productNameKo, '나이아신아마이드');
  });

  await check('all_recalls searches both registries, and barcodes search foods imported into Korea', async () => {
    const both = await runActor({ mode: 'all_recalls', queries: ['mango'] }, registry);
    assert.deepEqual(both.records.map((row) => row.recordType), ['imported_food_recall']);
    assert.equal(both.checks[0].registriesChecked.length, 2);
    const barcode = await runActor({ mode: 'all_recalls', barcode: '880-1234567890' }, registry);
    assert.deepEqual(barcode.records.map((row) => row.barcode), ['8801234567890']);
    assert.equal(barcode.checks[0].query, '8801234567890');
  });

  await check('an empty input lists the latest records without a check row', async () => {
    const run = await runActor({}, registry);
    assert.equal(run.exitCode, 0);
    assert.equal(run.checks.length, 0);
    assert.ok(run.records.length > 3 && run.records.every((row) => row.query === null));
  });
} finally {
  registry.close();
  fs.rmSync(STORAGE, { recursive: true, force: true });
}

console.log(`\nAll ${passed} live-path scenarios passed.`);
