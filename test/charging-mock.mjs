/**
 * charging-mock.mjs — runs the whole Actor as if on the Apify platform, against a local
 * mock of the Apify API, and counts the pay-per-event charges it makes.
 * Run: node test/charging-mock.mjs
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import { startRegistryMock } from './registry-mock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TODAY = { 'record-checked': 0.003 };
const WITH_PRODUCT_EVENT = { 'record-checked': 0.003, 'product-checked': 0.002 };

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  const encoding = req.headers['content-encoding'];
  if (encoding === 'br') return zlib.brotliDecompressSync(raw).toString();
  if (encoding === 'gzip') return zlib.gunzipSync(raw).toString();
  return raw.toString();
}

async function startApifyMock(input) {
  const state = { charges: {}, items: [], statusMessage: null };
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const body = await readBody(req);
    const json = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'POST' && pathname.endsWith('/charge')) {
      const { eventName, eventCount = 1 } = JSON.parse(body);
      state.charges[eventName] = (state.charges[eventName] ?? 0) + eventCount;
      return json({ data: {} }, 201);
    }
    if (req.method === 'POST' && pathname.endsWith('/items')) {
      state.items.push(...[JSON.parse(body)].flat());
      return json({ data: {} }, 201);
    }
    if (req.method === 'GET' && pathname.endsWith('/records/INPUT')) return json(input);
    if (req.method === 'PUT' && pathname.includes('/actor-runs/')) {
      state.statusMessage = JSON.parse(body).statusMessage ?? state.statusMessage;
      return json({ data: { id: 'run' } });
    }
    return json({ data: { id: pathname.split('/')[3] ?? 'x', name: null, itemCount: state.items.length } });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { state, baseUrl: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

async function runOnPlatform(input, prices, { maxTotalChargeUsd = 10, registry }) {
  const apify = await startApifyMock(input);
  const actorChargeEvents = Object.fromEntries(
    Object.entries(prices).map(([name, eventPriceUsd]) => [name, { eventTitle: name, eventDescription: name, eventPriceUsd }]),
  );
  const child = spawn(process.execPath, ['src/main.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      APIFY_IS_AT_HOME: '1',
      APIFY_TOKEN: 'mock-token',
      APIFY_API_BASE_URL: apify.baseUrl,
      ACTOR_RUN_ID: 'run',
      ACTOR_DEFAULT_DATASET_ID: 'dataset',
      ACTOR_DEFAULT_KEY_VALUE_STORE_ID: 'store',
      ACTOR_MAX_TOTAL_CHARGE_USD: String(maxTotalChargeUsd),
      APIFY_ACTOR_PRICING_INFO: JSON.stringify({ pricingModel: 'PAY_PER_EVENT', pricingPerEvent: { actorChargeEvents } }),
      APIFY_CHARGED_ACTOR_EVENT_COUNTS: '{}',
      DATA_GO_KR_API_KEY: 'mock-key',
      MFDS_API_BASE: registry.baseUrl,
    },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exitCode = await new Promise((resolve) => child.on('close', resolve));
  apify.close();
  return { ...apify.state, exitCode, output, checks: apify.state.items.filter((row) => row.recordType === 'check_result') };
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
// "sunscreen" matches 2 records, "eyeliner" none, "Zorblax serum" cannot be converted.
const input = { queries: ['sunscreen', 'eyeliner', 'Zorblax serum'] };
try {
  console.log('Pay-per-event charges against a mock Apify API');

  await check('with the current price list, only returned records are charged', async () => {
    const run = await runOnPlatform(input, TODAY, { registry });
    assert.equal(run.exitCode, 0, run.output);
    assert.deepEqual(run.charges, { 'record-checked': 2 });
    assert.equal(run.items.length, 5, '2 records and 3 check rows');
  });

  await check('with the product event, completed checks are charged too, including "no record"', async () => {
    const run = await runOnPlatform(input, WITH_PRODUCT_EVENT, { registry });
    assert.deepEqual(run.charges, { 'record-checked': 2, 'product-checked': 2 });
    assert.equal(run.statusMessage, 'Checked 3 term(s): 1 with records, 1 with no record, 1 not checked.');
  });

  await check('sample runs are free', async () => {
    const run = await runOnPlatform({ ...input, sampleMode: true }, WITH_PRODUCT_EVENT, { registry });
    assert.deepEqual(run.charges, {});
    assert.ok(run.items.every((row) => row.isSample));
  });

  await check('failed checks are free', async () => {
    registry.failWhen = () => true;
    const run = await runOnPlatform({ queries: ['eyeliner'] }, WITH_PRODUCT_EVENT, { registry });
    registry.failWhen = null;
    assert.deepEqual(run.charges, {});
    assert.equal(run.exitCode, 1);
  });

  await check('the run stops at the maximum charge and says which terms were not checked', async () => {
    const run = await runOnPlatform({ queries: ['eyeliner', 'mascara', 'concealer', 'primer'] }, WITH_PRODUCT_EVENT, { registry, maxTotalChargeUsd: 0.004 });
    assert.deepEqual(run.charges, { 'product-checked': 2 });
    assert.deepEqual(run.checks.map((row) => row.status), ['no_record_found', 'no_record_found', 'not_checked', 'not_checked']);
  });
} finally {
  registry.close();
}

console.log(`\nAll ${passed} charging scenarios passed.`);
