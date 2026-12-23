/**
 * dry-run.mjs — runs the Actor locally (no API key, no Apify platform) against the
 * built-in sample data and checks the dataset output.
 *
 * Run: node test/dry-run.mjs
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STORAGE_DIR = path.join(ROOT, '.dry-run-storage');
const DATASET_DIR = path.join(STORAGE_DIR, 'datasets', 'default');
const KV_DIR = path.join(STORAGE_DIR, 'key_value_stores', 'default');

function prepareInput(input) {
  fs.rmSync(STORAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(KV_DIR, { recursive: true });
  fs.writeFileSync(path.join(KV_DIR, 'INPUT.json'), JSON.stringify(input, null, 2));
}

function readDatasetItems() {
  if (!fs.existsSync(DATASET_DIR)) return [];
  return fs
    .readdirSync(DATASET_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(fs.readFileSync(path.join(DATASET_DIR, name), 'utf8')));
}

function readSummary() {
  const file = path.join(KV_DIR, 'RUN_SUMMARY.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

function runActor(input) {
  prepareInput(input);
  const result = spawnSync(process.execPath, ['src/main.js'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 90000,
    env: {
      ...process.env,
      CRAWLEE_STORAGE_DIR: STORAGE_DIR,
      APIFY_LOCAL_STORAGE_DIR: STORAGE_DIR,
      CRAWLEE_PURGE_ON_START: 'false',
      CRAWLEE_LOG_LEVEL: 'INFO',
      APIFY_IS_AT_HOME: '',
      APIFY_TOKEN: '',
      DATA_GO_KR_API_KEY: '',
    },
  });
  const items = readDatasetItems();
  const summary = readSummary();
  if (result.status !== 0) {
    console.error('STDOUT:\n', result.stdout);
    console.error('STDERR:\n', result.stderr);
    throw new Error(`Actor exited with status ${result.status}`);
  }
  return { stdout: result.stdout, stderr: result.stderr, items, summary };
}

const REQUIRED_FIELDS = [
  'source', 'recordType', 'productNameKo', 'companyNameKo', 'barcode', 'status', 'recallGrade',
  'recallReasonKo', 'recallReasonEnSummary', 'reportDate', 'expiryDate', 'rawFields', 'isSample', 'fetchedAt',
];

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}

console.log('Dry run scenarios (local storage:', path.relative(ROOT, STORAGE_DIR) + ')');

// 1) Default input, no API key → automatic sample mode.
const runDefault = runActor({});
check('default input with no API key falls back to sample mode and pushes rows', () => {
  assert.ok(runDefault.items.length > 0, 'expected dataset items');
  assert.ok(runDefault.items.every((row) => row.isSample === true));
  assert.ok(runDefault.items.every((row) => typeof row.sampleNotice === 'string' && row.sampleNotice.includes('SAMPLE DATA')));
  for (const field of REQUIRED_FIELDS) assert.ok(field in runDefault.items[0], `missing field ${field}`);
  assert.equal(runDefault.summary.sampleMode, true);
  assert.equal(runDefault.summary.mode, 'all_recalls');
  assert.equal(runDefault.summary.totalPushed, runDefault.items.length);
  const types = new Set(runDefault.items.map((row) => row.recordType));
  assert.deepEqual([...types].sort(), ['cosmetic_recall', 'imported_food_recall']);
});

// 2) explicit sampleMode with a Korean query in functional_cosmetics mode.
const runFunctional = runActor({ mode: 'functional_cosmetics', sampleMode: true, queries: ['선크림'] });
check('sampleMode + functional_cosmetics query returns the matching sample row', () => {
  assert.equal(runFunctional.items.length, 1);
  assert.equal(runFunctional.items[0].recordType, 'functional_cosmetic_report');
  assert.match(runFunctional.items[0].productNameKo, /선크림/);
  assert.equal(runFunctional.items[0].recallReasonEnSummary, null);
  assert.equal(runFunctional.items[0].details.spf, '50+');
});

// 3) English ingredient query in cosmetic_ingredients mode.
const runIngredient = runActor({ mode: 'cosmetic_ingredients', sampleMode: true, queries: ['Niacinamide'] });
check('sampleMode + cosmetic_ingredients English query returns the ingredient row', () => {
  assert.equal(runIngredient.items.length, 1);
  assert.equal(runIngredient.items[0].recordType, 'cosmetic_ingredient');
  assert.equal(runIngredient.items[0].productNameEn, 'Niacinamide');
  assert.equal(runIngredient.items[0].details.casNo, '98-92-0');
});

// 4) company lookups.
const runCompany = runActor({ mode: 'functional_cosmetics', sampleMode: true, companyName: '글로우랩' });
check('companyName only in functional_cosmetics mode uses the company registry samples', () => {
  assert.ok(runCompany.items.length > 0);
  assert.ok(runCompany.items.every((row) => row.recordType === 'functional_cosmetic_company'));
});

// 5) barcode filter on imported food recalls.
const runBarcode = runActor({ mode: 'imported_food_recalls', sampleMode: true, barcode: '8809876543210' });
check('barcode sample lookup returns the matching imported food recall', () => {
  assert.equal(runBarcode.items.length, 1);
  assert.equal(runBarcode.items[0].barcode, '8809876543210');
  assert.equal(runBarcode.items[0].recallGrade, 'Class I (High risk)');
});

// 6) maxResultsPerSource cap is respected.
const runCapped = runActor({ mode: 'all_recalls', sampleMode: true, maxResultsPerSource: 1 });
check('maxResultsPerSource caps the number of rows per source', () => {
  assert.equal(runCapped.items.length, 2); // 1 cosmetic recall + 1 imported food recall
  assert.equal(runCapped.summary.totalPushed, 2);
});

console.log('\nSample output — first item from the default run (sample mode):');
console.log(JSON.stringify(runDefault.items[0], null, 2));

console.log(`\nAll ${passed} dry-run scenarios passed.`);
console.log('Actor console log tail:');
console.log(
  runDefault.stderr
    .split('\n')
    .filter((line) => line.includes('INFO') || line.includes('WARN'))
    .slice(-6)
    .join('\n'),
);
