/**
 * checks.mjs — English-to-Korean conversion, check planning, outcomes and charging rules.
 * Run: node test/checks.mjs
 */

import assert from 'node:assert/strict';

import { buildChecks, chargingPlan, describeRun, resolveOutcome } from '../src/checks.js';
import { DICTIONARY_SIZE, nameMatchesAll, resolveCompanyName, resolveIngredient, resolveSearchTerm } from '../src/koreanTerms.js';
import { buildCheckRow, summarizeRecallReasonKo } from '../src/normalize.js';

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

console.log('koreanTerms: English to Korean');
check('Korean terms pass through unchanged', () => {
  const r = resolveSearchTerm(' 선크림 ');
  assert.equal(r.matchedBy, 'korean');
  assert.deepEqual(r.terms, ['선크림']);
});

check('product words, plurals, spacing and filler words', () => {
  for (const text of ['sunscreen', 'Sunscreens', 'sun cream', 'Sun-Cream', 'Korean sunscreen SPF50+ 50ml']) {
    const r = resolveSearchTerm(text);
    assert.equal(r.matchedBy, 'word', text);
    assert.ok(r.terms.includes('선크림') && r.terms.includes('썬크림'), text);
    assert.deepEqual(r.mustMatch, [], text);
  }
  assert.ok(resolveSearchTerm('lip balm').terms.includes('립밤'));
  assert.ok(resolveSearchTerm('cleansing foam').terms.includes('클렌징폼'));
});

check('the longest phrase wins over a shorter word inside it', () => {
  assert.deepEqual(resolveSearchTerm('sun stick').terms, ['선스틱', '썬스틱']);
  assert.deepEqual(resolveSearchTerm('eye cream').terms, ['아이크림', '아이 크림']);
  assert.ok(!resolveSearchTerm('lip mask').terms.includes('마스크'));
});

check('several known words must all match', () => {
  const r = resolveSearchTerm('vitamin c serum');
  assert.ok(r.terms.includes('비타민C'));
  assert.deepEqual(r.mustMatch, [['세럼']]);
  assert.ok(nameMatchesAll('글로우 비타민 C 브라이트닝 세 럼', r.mustMatch));
  assert.ok(!nameMatchesAll('글로우 비타민C 크림', r.mustMatch));
});

check('brand names match across punctuation and extra words', () => {
  for (const [text, korean] of [
    ['COSRX', '코스알엑스'],
    ['cosrx snail mucin essence', '코스알엑스'],
    ['Beauty of Joseon relief sun', '조선미녀'],
    ['Dr.Jart+', '닥터자르트'],
    ['rom&nd juicy tint', '롬앤'],
    ["It's Skin", '잇츠스킨'],
    ['Some By Mi', '썸바이미'],
    ["d'Alba", '달바'],
  ]) {
    const r = resolveSearchTerm(text);
    assert.equal(r.matchedBy, 'brand', text);
    assert.ok(r.terms.includes(korean), text);
  }
});

check('an unknown word makes the whole term unmapped, with a suggestion', () => {
  const r = resolveSearchTerm('Zorblax sunscreen');
  assert.equal(r.matchedBy, null);
  assert.deepEqual(r.terms, []);
  assert.deepEqual(r.suggestions, ['선크림']);
  assert.deepEqual(resolveSearchTerm('Zorblax').suggestions, []);
  assert.equal(resolveSearchTerm('korean beauty').matchedBy, null);
});

check('brand aliases are not found inside other words', () => {
  for (const text of ['therapy', 'cooperation', 'sheravia', 'vtx']) assert.equal(resolveSearchTerm(text).matchedBy, null, text);
});

check('company names: Korean, known brand, unknown', () => {
  assert.deepEqual(resolveCompanyName('글로우랩'), { input: '글로우랩', term: '글로우랩', matched: true });
  assert.equal(resolveCompanyName('Innisfree Corp').term, '이니스프리');
  assert.equal(resolveCompanyName('Zorblax Inc').matched, false);
  assert.equal(resolveCompanyName('').matched, true);
});

check('ingredients resolve to Korean registry names', () => {
  assert.deepEqual(resolveIngredient('Niacinamide'), ['나이아신아마이드']);
  assert.deepEqual(resolveIngredient('98-92-0'), []);
});

check('the README statement about dictionary size holds', () => {
  assert.ok(DICTIONARY_SIZE.brands >= 95 && DICTIONARY_SIZE.brands <= 130, `brands: ${DICTIONARY_SIZE.brands}`);
});

console.log('checks: planning');
check('a search term becomes one check with every spelling', () => {
  const [plan] = buildChecks(['cosmetic_recalls'], { queries: ['lip balm'] });
  assert.equal(plan.kind, 'search');
  assert.deepEqual(plan.searchedTermsKo, ['립밤', '립 밤']);
  assert.deepEqual(plan.tasks.map((task) => task.query), ['립밤', '립 밤']);
});

check('brand and Korean terms are also searched as company names', () => {
  const [plan] = buildChecks(['cosmetic_recalls'], { queries: ['글로우랩'] });
  assert.deepEqual(plan.tasks.map(({ query, companyName }) => [query ?? null, companyName || null]), [['글로우랩', null], [null, '글로우랩']]);
});

check('unmapped terms and companies produce no lookups', () => {
  const [term] = buildChecks(['cosmetic_recalls'], { queries: ['Zorblax cream'] });
  assert.equal(term.reason, 'unmapped');
  assert.deepEqual(term.suggestions, ['크림']);
  const [company] = buildChecks(['cosmetic_recalls'], { queries: ['serum'], companyName: 'Zorblax Inc' });
  assert.equal(company.reason, 'unmapped_company');
  assert.equal(company.tasks.length, 0);
});

check('barcode, company and latest checks', () => {
  assert.equal(buildChecks(['cosmetic_recalls'], { barcode: '8801234567890' })[0].reason, 'barcode_not_supported');
  assert.equal(buildChecks(['cosmetic_recalls', 'imported_food_recalls'], { barcode: '8801234567890' })[0].tasks.length, 1);
  assert.equal(buildChecks(['functional_cosmetics'], { companyName: '글로우랩' })[0].tasks[0].sourceKey, 'functional_cosmetic_companies');
  assert.equal(buildChecks(['cosmetic_ingredients'], { companyName: '글로우랩' })[0].reason, 'not_supported');
  assert.equal(buildChecks(['cosmetic_recalls'])[0].kind, 'latest');
});

check('ingredient mode uses the server filter when it can and scans rows otherwise', () => {
  const plans = buildChecks(['cosmetic_ingredients'], { queries: ['Niacinamide', '판테놀', '98-92-0', 'Bakuchiol'] });
  assert.deepEqual(plans.map((plan) => Boolean(plan.tasks[0].scanRows)), [false, false, true, true]);
  assert.deepEqual(plans[0].searchedTermsKo, ['나이아신아마이드']);
  assert.deepEqual(plans[2].searchedTermsKo, []);
});

console.log('checks: outcomes and charges');
const plain = { reason: null };
check('only complete live checks are billable', () => {
  const cases = [
    [plain, { matchCount: 2 }, 'records_found', true],
    [plain, { matchCount: 0 }, 'no_record_found', true],
    [plain, { matchCount: 0, errorCount: 1 }, 'check_failed', false],
    [plain, { matchCount: 2, errorCount: 1 }, 'records_found', false],
    [plain, { matchCount: 0, partialScan: true }, 'not_fully_checked', false],
    [plain, { matchCount: 1, partialScan: true }, 'records_found', true],
    [plain, { matchCount: 3, isSample: true }, 'sample_only', false],
    [plain, { limitReached: true }, 'not_checked', false],
    [plain, { matchCount: 1, interrupted: true }, 'records_found', false],
    [plain, { matchCount: 0, interrupted: true }, 'not_checked', false],
    [{ reason: 'unmapped' }, { matchCount: 0 }, 'not_checked', false],
  ];
  for (const [plan, facts, status, billable] of cases) {
    const outcome = resolveOutcome(plan, facts);
    assert.equal(outcome.status, status, JSON.stringify(facts));
    assert.equal(outcome.billable, billable, JSON.stringify(facts));
    assert.ok(outcome.note, `note for ${status}`);
  }
});

check('charges follow the live price list and never apply to samples', () => {
  const today = { isPayPerEvent: true, perEventPrices: { 'record-checked': 0.003 } };
  const next = { isPayPerEvent: true, perEventPrices: { 'record-checked': 0.003, 'product-checked': 0.002 } };
  assert.deepEqual(chargingPlan(today), { chargeRecords: true, chargeProducts: false });
  assert.deepEqual(chargingPlan(next), { chargeRecords: true, chargeProducts: true });
  assert.deepEqual(chargingPlan(next, { isSample: true }), { chargeRecords: false, chargeProducts: false });
  assert.deepEqual(chargingPlan(null), { chargeRecords: false, chargeProducts: false });
  assert.deepEqual(chargingPlan({ isPayPerEvent: false, perEventPrices: {} }), { chargeRecords: false, chargeProducts: false });
});

check('check rows explain themselves', () => {
  const [plan] = buildChecks(['cosmetic_recalls'], { queries: ['Zorblax cream'] });
  const row = buildCheckRow(plan, resolveOutcome(plan), { registries: ['x'], fetchedAt: '2026-12-24T00:00:00.000Z' });
  assert.equal(row.recordType, 'check_result');
  assert.equal(row.status, 'not_checked');
  assert.deepEqual(row.registriesChecked, []);
  assert.deepEqual(row.suggestedTermsKo, ['크림']);
  assert.match(row.checkNote, /Korean name/);
  assert.equal(describeRun([{ status: 'no_record_found' }, { status: 'not_checked' }], 0), 'Checked 2 term(s): 0 with records, 1 with no record, 1 not checked.');
});

check('a supplier or delivery note is not summarized as heavy metal', () => {
  assert.match(summarizeRecallReasonKo('납 기준 초과 검출'), /heavy metal/i);
  assert.match(summarizeRecallReasonKo('납(Pb) 검출'), /heavy metal/i);
  assert.doesNotMatch(summarizeRecallReasonKo('납품업체 요청에 따른 자발적 회수'), /heavy metal/i);
});

console.log(`\nAll ${passed} check-planning tests passed.`);
