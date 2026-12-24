/**
 * checks.js
 *
 * Plans what to look up and decides how each lookup ended. A "check" is one thing the
 * user asked about: a search term, a company or a barcode. Every check ends in exactly
 * one explicit outcome, so an API failure or an unknown English word can never look
 * like "no record found".
 *
 * Pure functions only (no Apify SDK), so everything here is unit-tested.
 */

import { resolveCompanyName, resolveIngredient, resolveSearchTerm } from './koreanTerms.js';

export const RECORD_EVENT = 'record-checked';
export const PRODUCT_EVENT = 'product-checked';

/** Product name column per registry, used when several words must all match. */
export const NAME_FIELD_BY_SOURCE = {
  functional_cosmetics: 'ITEM_NAME',
  cosmetic_recalls: 'ITEM_NAME',
  imported_food_recalls: 'PRDT_NM',
};

const NOTES = {
  records_found: 'Matching records are listed in this dataset. Compare the product name, company and lot numbers with your product.',
  records_found_incomplete:
    'Matching records are listed in this dataset, but at least one registry could not be reached. Run it again for a complete check.',
  no_record_found: 'No matching record in the registries checked. This is not a safety verdict.',
  check_failed: 'At least one registry could not be reached, so this check is incomplete. Run it again. Not charged.',
  not_fully_checked: 'Only part of the registry was scanned for this term. Use the Korean name for a complete check. Not charged.',
  sample_only: 'Sample data. No live registry was consulted.',
  limit_reached: 'Stopped because the maximum charge set for this run was reached. Raise the limit and run this term again.',
  interrupted:
    'Stopped part-way because the maximum charge set for this run was reached. Records found so far are listed. Raise the limit for a complete check.',
  unmapped:
    'This English term could not be converted to Korean, and the registries are indexed in Korean. Enter the Korean name printed on the label. Not charged.',
  unmapped_company:
    'This English company name could not be converted to Korean. Enter the Korean company name. Not charged.',
  barcode_not_supported: 'Barcodes exist only in the registry of foods imported into Korea, not in the cosmetics registries. Not charged.',
  not_supported: 'This filter is not available in the selected mode. Not charged.',
};

export function noteFor(key) {
  return NOTES[key] ?? null;
}

function searchTasks(sourceKey, resolution, { company, barcode }) {
  const { terms, mustMatch, matchedBy, input } = resolution;
  const searchCompaniesToo = !company && (matchedBy === 'brand' || matchedBy === 'korean');

  switch (sourceKey) {
    case 'functional_cosmetics':
      return terms.map((query) => ({ sourceKey, query, mustMatch }));
    case 'cosmetic_recalls':
      return [
        ...terms.map((query) => ({ sourceKey, query, companyName: company, mustMatch })),
        ...(searchCompaniesToo ? terms.map((companyName) => ({ sourceKey, companyName })) : []),
      ];
    case 'imported_food_recalls':
      return [
        ...terms.map((query) => ({ sourceKey, query, companyName: company, barcode, mustMatch })),
        ...(searchCompaniesToo && !barcode ? terms.map((companyName) => ({ sourceKey, companyName })) : []),
      ];
    case 'cosmetic_ingredients': {
      const korean = matchedBy === 'korean' ? terms : resolveIngredient(input);
      return korean.length
        ? korean.map((query) => ({ sourceKey, query }))
        : [{ sourceKey, query: input, scanRows: true }]; // unknown English name or CAS number: match fetched rows
    }
    default:
      return [];
  }
}

function companyTasks(sourceKey, { company, barcode }) {
  switch (sourceKey) {
    case 'functional_cosmetics':
      return [{ sourceKey: 'functional_cosmetic_companies', companyName: company }];
    case 'cosmetic_recalls':
      return [{ sourceKey, companyName: company }];
    case 'imported_food_recalls':
      return [{ sourceKey, companyName: company, barcode }];
    default:
      return [];
  }
}

/**
 * Expand the input into checks. Without any filter there is a single `latest` check
 * that lists the newest records and produces no result row of its own.
 */
export function buildChecks(sourceKeys, { queries = [], companyName = '', barcode = '' } = {}) {
  const company = resolveCompanyName(companyName);
  const ingredientMode = sourceKeys.includes('cosmetic_ingredients');
  const filters = { company: company.term, barcode };

  if (queries.length) {
    return queries.map((input) => {
      const resolution = resolveSearchTerm(input);
      const check = { kind: 'search', input, searchedTermsKo: [], suggestions: [], tasks: [], reason: null };
      if (!company.matched) return { ...check, reason: 'unmapped_company' };
      const tasks = sourceKeys.flatMap((key) => searchTasks(key, resolution, filters));
      if (!tasks.length) return { ...check, suggestions: resolution.suggestions, reason: 'unmapped' };
      const searched = ingredientMode ? tasks.filter((task) => !task.scanRows).map((task) => task.query) : resolution.terms;
      return { ...check, searchedTermsKo: [...new Set(searched)], tasks };
    });
  }

  if (companyName) {
    const check = { kind: 'company', input: companyName, searchedTermsKo: [], suggestions: [], tasks: [], reason: null };
    if (!company.matched) return [{ ...check, reason: 'unmapped_company' }];
    const tasks = sourceKeys.flatMap((key) => companyTasks(key, filters));
    if (!tasks.length) return [{ ...check, reason: 'not_supported' }];
    return [{ ...check, searchedTermsKo: [company.term], tasks }];
  }

  if (barcode) {
    const tasks = sourceKeys.includes('imported_food_recalls') ? [{ sourceKey: 'imported_food_recalls', barcode }] : [];
    return [{ kind: 'barcode', input: barcode, searchedTermsKo: [], suggestions: [], tasks, reason: tasks.length ? null : 'barcode_not_supported' }];
  }

  return [{ kind: 'latest', input: null, searchedTermsKo: [], suggestions: [], tasks: sourceKeys.map((sourceKey) => ({ sourceKey })), reason: null }];
}

/**
 * Turn what happened during a check into one explicit status.
 * `billable` is true only for a complete live check: every registry answered.
 */
export function resolveOutcome(check, { matchCount = 0, errorCount = 0, partialScan = false, isSample = false, limitReached = false, interrupted = false } = {}) {
  if (check.reason) return { status: 'not_checked', note: noteFor(check.reason), billable: false };
  if (limitReached) return { status: 'not_checked', note: noteFor('limit_reached'), billable: false };
  if (isSample) return { status: 'sample_only', note: noteFor('sample_only'), billable: false };
  if (interrupted) return { status: matchCount > 0 ? 'records_found' : 'not_checked', note: noteFor('interrupted'), billable: false };
  if (errorCount > 0) {
    return matchCount > 0
      ? { status: 'records_found', note: noteFor('records_found_incomplete'), billable: false }
      : { status: 'check_failed', note: noteFor('check_failed'), billable: false };
  }
  if (matchCount > 0) return { status: 'records_found', note: noteFor('records_found'), billable: true };
  if (partialScan) return { status: 'not_fully_checked', note: noteFor('not_fully_checked'), billable: false };
  return { status: 'no_record_found', note: noteFor('no_record_found'), billable: true };
}

/**
 * Decide which pay-per-event charges apply from the Actor's live pricing. The product
 * event is charged only once it exists in the pricing setup, so this code can be
 * released before or after the price list changes.
 */
export function chargingPlan(pricingInfo, { isSample = false } = {}) {
  const prices = pricingInfo?.isPayPerEvent && !isSample ? pricingInfo.perEventPrices ?? {} : {};
  return {
    chargeRecords: Object.hasOwn(prices, RECORD_EVENT),
    chargeProducts: Object.hasOwn(prices, PRODUCT_EVENT),
  };
}

/** One-line run summary for the Apify run list. */
export function describeRun(outcomes, totalRecords) {
  const count = (status) => outcomes.filter((outcome) => outcome.status === status).length;
  if (!outcomes.length) return `Listed ${totalRecords} record(s).`;
  const parts = [
    `${count('records_found')} with records`,
    `${count('no_record_found')} with no record`,
    count('sample_only') && `${count('sample_only')} sample only`,
    count('not_checked') && `${count('not_checked')} not checked`,
    count('not_fully_checked') && `${count('not_fully_checked')} not fully checked`,
    count('check_failed') && `${count('check_failed')} failed`,
  ].filter(Boolean);
  return `Checked ${outcomes.length} term(s): ${parts.join(', ')}.`;
}
