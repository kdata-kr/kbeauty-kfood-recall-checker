/**
 * kbeauty-kfood-recall-checker — Apify Actor entry point.
 *
 * Queries the official Korea MFDS (식품의약품안전처) public data APIs on data.go.kr
 * and pushes normalized, English-keyed rows to the default dataset. Pure Node.js
 * fetch — no browser — so platform usage cost stays tiny.
 */

import { Actor, log } from 'apify';

import {
  NAME_FIELD_BY_SOURCE,
  PRODUCT_EVENT,
  RECORD_EVENT,
  buildChecks,
  chargingPlan,
  describeRun,
  noteFor,
  resolveOutcome,
} from './checks.js';
import { nameMatchesAll } from './koreanTerms.js';
import { DATASETS, MODE_TO_SOURCES, buildFilterParams, queryDataset, redactSecret } from './mfdsClient.js';
import { buildCheckRow, normalizeBarcode, normalizeRow } from './normalize.js';
import { getSampleRows } from './samples.js';

const PACKAGE_NAME = 'kbeauty-kfood-recall-checker';
const DEFAULT_MODE = 'cosmetic_recalls';
const MAX_SCAN_ROWS = 1000;
const INGREDIENT_MATCH_FIELDS = ['INGR_KOR_NAME', 'INGR_ENG_NAME', 'INGR_SYNONYM', 'CAS_NO', 'ORIGIN_MAJOR_KOR_NAME'];
// 15095378 imported food recalls paging starts at the oldest row (2015 →), so the
// newest records sit on the last page — collect backwards and sort newest-first.
const LATEST_FIRST_SOURCES = new Set(['imported_food_recalls']);

function cleanInput(value) {
  if (value === null || value === undefined || typeof value === 'object') return '';
  return String(value).trim();
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (value === null || value === '' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function parseQueryList(input) {
  const raw = [];
  if (Array.isArray(input.queries)) raw.push(...input.queries);
  else if (typeof input.queries === 'string') raw.push(...input.queries.split(/[\n,;]+/));
  if (typeof input.productName === 'string') raw.push(input.productName); // alias accepted from API callers

  const out = [];
  for (const item of raw) {
    const text = cleanInput(item);
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function rowMatchesIngredientQuery(row, query) {
  const needle = String(query ?? '').toLowerCase();
  return INGREDIENT_MATCH_FIELDS.some((field) => String(row?.[field] ?? '').toLowerCase().includes(needle));
}

/** Run one registry lookup. Returns the raw rows and whether only part of the registry was scanned. */
async function runTask(task, { apiKey, useSample, maxRows }) {
  const { sourceKey, query, companyName, barcode, mustMatch = [], scanRows = false } = task;

  if (useSample) return { rows: getSampleRows(sourceKey, { query, companyName, barcode, maxRows }), partialScan: false };

  if (scanRows) {
    const result = await queryDataset(sourceKey, { serviceKey: apiKey, filters: {}, maxRows: MAX_SCAN_ROWS, logger: log });
    const rows = result.rows.filter((row) => rowMatchesIngredientQuery(row, query)).slice(0, maxRows);
    return { rows, partialScan: result.totalCount === null || result.totalCount > result.rows.length };
  }

  // When several words must match, fetch a wider page and filter by product name here.
  const fetchRows = mustMatch.length ? MAX_SCAN_ROWS : maxRows;
  const result = await queryDataset(sourceKey, {
    serviceKey: apiKey,
    filters: buildFilterParams(sourceKey, { query, companyName, barcode }),
    maxRows: fetchRows,
    latestFirst: LATEST_FIRST_SOURCES.has(sourceKey),
    logger: log,
  });
  if (!mustMatch.length) return { rows: result.rows, partialScan: false };

  const nameField = NAME_FIELD_BY_SOURCE[sourceKey];
  return {
    rows: result.rows.filter((row) => nameMatchesAll(row?.[nameField], mustMatch)).slice(0, maxRows),
    partialScan: (result.totalCount ?? 0) > result.rows.length,
  };
}

let exitCode = 0;
let statusMessage;

await Actor.init();

try {
  const startedAt = new Date().toISOString();
  const input = (await Actor.getInput()) ?? {};

  const mode = Object.hasOwn(MODE_TO_SOURCES, input.mode) ? input.mode : DEFAULT_MODE;
  const sourceKeys = MODE_TO_SOURCES[mode];
  const maxResults = clampInt(input.maxResultsPerSource, 1, 1000, 50);

  const queries = parseQueryList(input);
  const companyName = cleanInput(input.companyName);
  const barcode = normalizeBarcode(input.barcode) || '';
  if (cleanInput(input.barcode) && !barcode) log.warning('The barcode was ignored because it is not an 8 to 14 digit EAN/UPC number.');

  const requestedSampleMode = input.sampleMode === true;
  const apiKey = cleanInput(input.dataGoKrApiKey) || cleanInput(process.env.DATA_GO_KR_API_KEY);
  const useSample = requestedSampleMode || !apiKey;
  const sampleReason = useSample ? (requestedSampleMode ? 'sampleMode=true' : 'no data.go.kr API key available') : null;

  const charging = chargingPlan(Actor.isAtHome() ? Actor.getChargingManager().getPricingInfo() : null, { isSample: useSample });
  const checks = buildChecks(sourceKeys, { queries, companyName, barcode });

  log.info(
    `${PACKAGE_NAME}: mode=${mode} sources=[${sourceKeys.join(', ')}] ` +
      `queries=${JSON.stringify(queries)} companyName=${companyName || '-'} barcode=${barcode || '-'} ` +
      `maxResultsPerSource=${maxResults} sampleMode=${useSample ? `yes (${sampleReason})` : 'no (live data.go.kr)'}`,
  );

  const summary = {
    actor: PACKAGE_NAME,
    mode,
    sources: sourceKeys,
    queries,
    companyName: companyName || null,
    barcode: barcode || null,
    maxResultsPerSource: maxResults,
    sampleMode: useSample,
    sampleReason,
    totalPushed: 0,
    perSource: Object.fromEntries(sourceKeys.map((key) => [key, { tasks: 0, pushed: 0 }])),
    checks: [],
    errors: [],
    startedAt,
    finishedAt: null,
  };

  const pushedIds = new Set();
  let chargeLimitReached = false;
  let successfulTasks = 0;

  /** Charge one event and remember when the user's maximum charge for this run is reached. */
  const charge = async (eventName) => {
    try {
      const result = await Actor.charge({ eventName, count: 1 });
      if (result?.eventChargeLimitReached) chargeLimitReached = true;
    } catch (err) {
      log.warning(`Charge for ${eventName} was skipped: ${err?.message || err}`);
    }
  };

  for (const check of checks) {
    const skippedByLimit = chargeLimitReached;
    const matchedRecordIds = [];
    const returnedPerSource = {};
    let errorCount = 0;
    let partialScan = false;
    let interrupted = false;

    for (const task of skippedByLimit ? [] : check.tasks) {
      const budgetKey = task.sourceKey === 'functional_cosmetic_companies' ? 'functional_cosmetics' : task.sourceKey;
      if ((returnedPerSource[budgetKey] ?? 0) >= maxResults) continue;
      if (chargeLimitReached) {
        interrupted = true;
        break;
      }
      summary.perSource[budgetKey].tasks += 1;

      let result;
      try {
        result = await runTask(task, { apiKey, useSample, maxRows: maxResults });
        successfulTasks += 1;
      } catch (err) {
        errorCount += 1;
        const message = redactSecret(err?.message || String(err), apiKey);
        summary.errors.push({
          source: task.sourceKey,
          query: check.input,
          searchedTermKo: task.query ?? task.companyName ?? null,
          code: err?.code ?? null,
          message,
        });
        log.warning(`Source ${task.sourceKey} failed${check.input ? ` (query: ${check.input})` : ''}: ${message}`);
        continue;
      }
      partialScan ||= result.partialScan;

      for (const rawRow of result.rows) {
        if ((returnedPerSource[budgetKey] ?? 0) >= maxResults) break;
        if (chargeLimitReached) {
          interrupted = true;
          break;
        }
        const row = normalizeRow(task.sourceKey, rawRow, { fetchedAt: startedAt, isSample: useSample, query: check.input });
        const recordKey = `${row.sourceDatasetId}|${row.recordType}|${row.recordId || JSON.stringify(row.rawFields)}`;
        if (matchedRecordIds.some((entry) => entry.key === recordKey)) continue;
        matchedRecordIds.push({ key: recordKey, id: row.recordId });
        returnedPerSource[budgetKey] = (returnedPerSource[budgetKey] ?? 0) + 1;

        // A record already returned for an earlier term is counted for this term but not pushed or charged twice.
        if (pushedIds.has(recordKey)) continue;
        pushedIds.add(recordKey);
        await Actor.pushData(row);
        summary.perSource[budgetKey].pushed += 1;
        summary.totalPushed += 1;
        if (charging.chargeRecords) await charge(RECORD_EVENT);
      }
    }

    if (check.kind === 'latest') continue;

    const outcome = resolveOutcome(check, {
      matchCount: matchedRecordIds.length,
      errorCount,
      partialScan,
      isSample: useSample,
      limitReached: skippedByLimit,
      interrupted,
    });
    const registries = [...new Set(check.tasks.map((task) => DATASETS[task.sourceKey].sourceLabel))];
    await Actor.pushData(
      buildCheckRow(check, outcome, {
        matchedRecordIds: matchedRecordIds.map((entry) => entry.id),
        registries,
        fetchedAt: startedAt,
        isSample: useSample,
      }),
    );
    summary.checks.push({ query: check.input, status: outcome.status, matchCount: matchedRecordIds.length, searchedTermsKo: check.searchedTermsKo });
    if (outcome.billable && charging.chargeProducts) await charge(PRODUCT_EVENT);
    log.info(`${check.input}: ${outcome.status} (${matchedRecordIds.length} matching record(s)).`);
  }

  summary.finishedAt = new Date().toISOString();
  await Actor.setValue('RUN_SUMMARY', summary);

  statusMessage = describeRun(summary.checks, summary.totalPushed);
  if (useSample) {
    statusMessage = `Sample data only. ${statusMessage}`;
    log.info(noteFor('sample_only'));
  } else if (summary.errors.length && successfulTasks === 0) {
    // Nothing could be checked. Fail loudly so schedules and integrations notice.
    statusMessage = `No registry could be reached: ${summary.errors[0].message}`;
    exitCode = 1;
  }
  log.info(`Done. ${statusMessage}`);
} catch (err) {
  log.exception(err, `${PACKAGE_NAME} run failed`);
  statusMessage = 'The run failed unexpectedly. See the log for details.';
  exitCode = 1;
}

await Actor.exit({ exitCode, statusMessage });
