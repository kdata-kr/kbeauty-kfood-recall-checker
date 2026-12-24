/**
 * kbeauty-kfood-recall-checker — Apify Actor entry point.
 *
 * Queries the official Korea MFDS (식품의약품안전처) public data APIs on data.go.kr
 * and pushes normalized, English-keyed rows to the default dataset. Pure Node.js
 * fetch — no browser — so platform usage cost stays tiny.
 */

import { Actor, log } from 'apify';

import {
  DATASETS,
  MODE_TO_SOURCES,
  buildFilterParams,
  queryDataset,
  redactSecret,
} from './mfdsClient.js';
import { normalizeBarcode, normalizeRow } from './normalize.js';
import { getSampleRows } from './samples.js';

const PACKAGE_NAME = 'kbeauty-kfood-recall-checker';
const CHARGE_EVENT_NAME = 'record-checked';
const HANGUL_PATTERN = /[가-힣]/;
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
  if (!Number.isFinite(n)) return fallback;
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

/**
 * Expand the requested mode into concrete per-source tasks. Each task is one query
 * against one registry. Rules follow what each registry actually supports:
 *  - functional_cosmetics: product name lookup (getRptPrdlstInq01); with only a
 *    company name, falls back to the company registry (getRptEntpInq01).
 *  - cosmetic_recalls: item name and/or company name filters.
 *  - imported_food_recalls: product name, company name and barcode filters.
 *  - cosmetic_ingredients: Korean ingredient name filters on the server; an English
 *    name or CAS number is matched against fetched rows (postFilter).
 */
function buildTasks(sourceKeys, { queries, companyName, barcode }) {
  const tasks = [];
  const push = (task) => tasks.push(task);

  for (const sourceKey of sourceKeys) {
    if (sourceKey === 'functional_cosmetics') {
      if (queries.length) {
        for (const query of queries) push({ sourceKey, query });
      } else if (companyName) {
        push({ sourceKey: 'functional_cosmetic_companies', companyName });
      } else if (!barcode) {
        push({ sourceKey });
      }
    } else if (sourceKey === 'cosmetic_recalls') {
      if (queries.length) {
        for (const query of queries) push({ sourceKey, query, companyName });
      } else if (companyName) {
        push({ sourceKey, companyName });
      } else if (!barcode) {
        push({ sourceKey });
      }
    } else if (sourceKey === 'imported_food_recalls') {
      if (queries.length) {
        for (const query of queries) push({ sourceKey, query, companyName, barcode });
      } else {
        push({ sourceKey, companyName, barcode });
      }
    } else if (sourceKey === 'cosmetic_ingredients') {
      if (queries.length) {
        for (const query of queries) {
          push({ sourceKey, query, postFilter: !HANGUL_PATTERN.test(query) });
        }
      } else if (!companyName && !barcode) {
        push({ sourceKey });
      }
    }
  }
  return tasks;
}

let exitCode = 0;

await Actor.init();

try {
  const startedAt = new Date().toISOString();
  const input = (await Actor.getInput()) ?? {};

  const mode = Object.prototype.hasOwnProperty.call(MODE_TO_SOURCES, input.mode) ? input.mode : 'all_recalls';
  const sourceKeys = MODE_TO_SOURCES[mode];
  const maxResultsPerSource = clampInt(input.maxResultsPerSource, 1, 1000, 50);

  const queries = parseQueryList(input);
  const companyName = cleanInput(input.companyName);
  const barcode = normalizeBarcode(input.barcode) || '';

  const requestedSampleMode = input.sampleMode === true;
  const apiKey = cleanInput(input.dataGoKrApiKey) || cleanInput(process.env.DATA_GO_KR_API_KEY);
  const useSample = requestedSampleMode || !apiKey;
  const sampleReason = useSample ? (requestedSampleMode ? 'sampleMode=true' : 'no data.go.kr API key provided') : null;
  const isOnApifyPlatform = Actor.isAtHome();

  log.info(
    `${PACKAGE_NAME}: mode=${mode} sources=[${sourceKeys.join(', ')}] ` +
      `queries=${JSON.stringify(queries)} companyName=${companyName || '-'} barcode=${barcode || '-'} ` +
      `maxResultsPerSource=${maxResultsPerSource} sampleMode=${useSample ? `yes (${sampleReason})` : 'no (live data.go.kr)'}`,
  );

  if (barcode && sourceKeys.includes('cosmetic_recalls')) {
    log.info('Barcodes are not present in the Korean cosmetics registries — the barcode filter applies to imported food recalls only.');
  }
  if (mode === 'functional_cosmetics' && queries.length && companyName) {
    log.info('functional_cosmetics item lookups filter by product name only — companyName is ignored when queries are provided.');
  }
  if (mode === 'cosmetic_ingredients' && !queries.length && (companyName || barcode)) {
    log.info('cosmetic_ingredients supports ingredient-name lookups only — companyName/barcode are not used in this mode.');
  }

  const summary = {
    actor: PACKAGE_NAME,
    mode,
    sources: sourceKeys,
    queries,
    companyName: companyName || null,
    barcode: barcode || null,
    maxResultsPerSource,
    sampleMode: useSample,
    sampleReason,
    totalPushed: 0,
    perSource: Object.fromEntries(sourceKeys.map((key) => [key, { tasks: 0, pushed: 0 }])),
    errors: [],
    startedAt,
    finishedAt: null,
  };

  const tasks = buildTasks(sourceKeys, { queries, companyName, barcode });
  if (!tasks.length) {
    log.warning('No lookup task could be built for the given filters and mode — check the input (e.g. barcode only works with imported_food_recalls).');
  }

  const seen = new Set();
  let totalPushed = 0;

  // Pay-Per-Event wrapper: charged once per live normalized record pushed.
  // Never charged for sample rows, and never in local/off-platform test runs.
  const chargeRecord = async () => {
    if (!isOnApifyPlatform || useSample) return;
    try {
      await Actor.charge({ eventName: CHARGE_EVENT_NAME, count: 1 });
    } catch (err) {
      log.debug(`PPE charge skipped (${CHARGE_EVENT_NAME}): ${err?.message || err}`);
    }
  };

  for (const task of tasks) {
    const budgetKey = task.sourceKey === 'functional_cosmetic_companies' ? 'functional_cosmetics' : task.sourceKey;
    const budget = summary.perSource[budgetKey];
    const remaining = maxResultsPerSource - budget.pushed;
    if (remaining <= 0) continue;

    budget.tasks += 1;
    let rawRows = [];

    try {
      if (useSample) {
        rawRows = getSampleRows(task.sourceKey, {
          query: task.query,
          companyName: task.companyName,
          barcode: task.barcode,
          maxRows: remaining,
        });
      } else if (task.postFilter) {
        const scanLimit = Math.min(1000, Math.max(remaining * 10, remaining));
        const result = await queryDataset(task.sourceKey, { serviceKey: apiKey, filters: {}, maxRows: scanLimit, logger: log });
        rawRows = result.rows.filter((row) => rowMatchesIngredientQuery(row, task.query)).slice(0, remaining);
      } else {
        const filters = buildFilterParams(task.sourceKey, {
          query: task.query,
          companyName: task.companyName,
          barcode: task.barcode,
        });
        const result = await queryDataset(task.sourceKey, {
          serviceKey: apiKey,
          filters,
          maxRows: remaining,
          latestFirst: LATEST_FIRST_SOURCES.has(task.sourceKey),
          logger: log,
        });
        rawRows = result.rows;
      }
    } catch (err) {
      const message = redactSecret(err?.message || String(err), apiKey);
      summary.errors.push({
        source: task.sourceKey,
        query: task.query ?? null,
        companyName: task.companyName ?? null,
        barcode: task.barcode ?? null,
        code: err?.code ?? null,
        message,
      });
      log.warning(`Source ${task.sourceKey} failed${task.query ? ` (query: ${task.query})` : ''}: ${message}`);
      continue;
    }

    let pushedForTask = 0;
    for (const rawRow of rawRows) {
      if (budget.pushed >= maxResultsPerSource) break;

      const row = normalizeRow(task.sourceKey, rawRow, { fetchedAt: startedAt, isSample: useSample });
      const dedupeKey = `${row.sourceDatasetId}|${row.recordType}|${row.recordId || JSON.stringify(row.rawFields)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      await Actor.pushData(row);
      budget.pushed += 1;
      totalPushed += 1;
      pushedForTask += 1;
      await chargeRecord();
    }

    log.info(
      `${task.sourceKey}${task.query ? ` (query: ${task.query})` : ''}: fetched ${rawRows.length} raw row(s), pushed ${pushedForTask} new normalized record(s)${useSample ? ' [sample]' : ''}.`,
    );
  }

  summary.totalPushed = totalPushed;
  summary.finishedAt = new Date().toISOString();
  await Actor.setValue('RUN_SUMMARY', summary);

  if (useSample) {
    log.info(
      'Sample mode: every dataset row is realistic SAMPLE data marked isSample=true (sampleNotice included). ' +
        'No live MFDS records were fetched and no pay-per-event charges were made. ' +
        'Provide a free data.go.kr API key in dataGoKrApiKey (or env DATA_GO_KR_API_KEY) and set sampleMode=false for live results.',
    );
  } else if (totalPushed === 0) {
    log.info('The MFDS registries returned no matching records for this input. Check RUN_SUMMARY in the key-value store for per-source details.');
  }

  log.info(`Done — pushed ${totalPushed} record(s).`);
} catch (err) {
  log.exception(err, 'kbeauty-kfood-recall-checker run failed');
  exitCode = 1;
}

await Actor.exit({ exitCode });
