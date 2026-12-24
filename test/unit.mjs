/**
 * unit.mjs — fast, dependency-free checks for the pure modules (no Apify SDK needed).
 * Run: node test/unit.mjs
 */

import assert from 'node:assert/strict';
import http from 'node:http';

import {
  DATASETS,
  MODE_TO_SOURCES,
  MfdsApiError,
  buildFilterParams,
  buildRequestUrl,
  normalizeServiceKey,
  parseApiResponse,
  queryDataset,
} from '../src/mfdsClient.js';
import {
  SAMPLE_NOTICE,
  mapRecallGrade,
  normalizeBarcode,
  normalizeDate,
  normalizeRow,
  sanitizeRawRow,
  summarizeRecallReasonKo,
} from '../src/normalize.js';
import { getSampleRows } from '../src/samples.js';

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  ✓ ${name}`);
    })
    .catch((err) => {
      console.error(`  ✗ ${name}`);
      throw err;
    });
}

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

console.log('mfdsClient: service key encoding');
await check('raw key is percent-encoded exactly once', () => {
  assert.equal(normalizeServiceKey('abc+def=='), 'abc%2Bdef%3D%3D');
  const url = buildRequestUrl('https://example.test/op', 'abc+def==', { pageNo: 1, type: 'json', empty: '' });
  assert.equal(url, 'https://example.test/op?serviceKey=abc%2Bdef%3D%3D&pageNo=1&type=json');
  assert.ok(!url.includes('%25'));
});

await check('already-encoded (Encoding key) is not double-encoded', () => {
  assert.equal(normalizeServiceKey('abc%2Bdef%3D%3D'), 'abc%2Bdef%3D%3D');
  const url = buildRequestUrl('https://example.test/op', 'abc%2Bdef%3D%3D', { pageNo: 1 });
  assert.ok(url.includes('serviceKey=abc%2Bdef%3D%3D'));
  assert.ok(!url.includes('%25'));
});

console.log('mfdsClient: defensive parsing');
await check('parses JSON with items.item array', () => {
  const parsed = parseApiResponse(
    JSON.stringify({
      response: {
        header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
        body: { items: { item: [{ ITEM_NAME: 'A' }, { ITEM_NAME: 'B' }] }, numOfRows: 2, pageNo: 1, totalCount: 2 },
      },
    }),
  );
  assert.equal(parsed.header.resultCode, '00');
  assert.equal(parsed.body.items.length, 2);
  assert.equal(parsed.body.totalCount, 2);
});

await check('parses JSON with a single item object and empty items', () => {
  const single = parseApiResponse(
    JSON.stringify({ response: { header: { resultCode: '00', resultMsg: 'OK' }, body: { items: { item: { ITEM_NAME: 'SOLO' } }, totalCount: 1 } } }),
  );
  assert.deepEqual(single.body.items, [{ ITEM_NAME: 'SOLO' }]);

  const empty = parseApiResponse(JSON.stringify({ response: { header: { resultCode: '00' }, body: { items: '', totalCount: 0 } } }));
  assert.deepEqual(empty.body.items, []);
});

await check('parses gateway auth error envelope (OpenAPI_ServiceResponse)', () => {
  const parsed = parseApiResponse(
    JSON.stringify({
      OpenAPI_ServiceResponse: {
        cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnReasonCode: '30' },
      },
    }),
  );
  assert.equal(parsed.header.resultCode, '30');
  assert.equal(parsed.header.resultMsg, 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR');
  assert.deepEqual(parsed.body.items, []);
});

await check('parses XML fallback including CDATA and single item', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <response>
    <header><resultCode>00</resultCode><resultMsg>NORMAL SERVICE.</resultMsg></header>
    <body>
      <items>
        <item>
          <ENTP_NAME><![CDATA[테스트(주)]]></ENTP_NAME>
          <ITEM_NAME>선크림 &amp; 세럼</ITEM_NAME>
          <DISPS_CONT>금속성 이물</DISPS_CONT>
        </item>
      </items>
      <numOfRows>10</numOfRows><pageNo>1</pageNo><totalCount>1</totalCount>
    </body>
  </response>`;
  const parsed = parseApiResponse(xml);
  assert.equal(parsed.header.resultCode, '00');
  assert.equal(parsed.body.items.length, 1);
  assert.equal(parsed.body.items[0].ENTP_NAME, '테스트(주)');
  assert.equal(parsed.body.items[0].ITEM_NAME, '선크림 & 세럼');
  assert.equal(parsed.body.totalCount, 1);
});

await check('rejects empty or unrecognised responses', () => {
  assert.throws(() => parseApiResponse(''), MfdsApiError);
  assert.throws(() => parseApiResponse('not xml or json'), MfdsApiError);
});

console.log('normalize: dates, barcodes, grades, reasons, PII');
await check('normalizeDate handles YYYYMMDD, timestamps, sentinel and year-only', () => {
  assert.equal(normalizeDate('20260115'), '2026-01-15');
  assert.equal(normalizeDate('2026-11-18 00:00:00'), '2026-11-18');
  assert.equal(normalizeDate('2027.12.31'), '2027-12-31');
  assert.equal(normalizeDate('99990101'), null);
  assert.equal(normalizeDate('9999-12-31'), null);
  assert.equal(normalizeDate('2021'), '2021');
  assert.equal(normalizeDate(''), null);
});

await check('normalizeBarcode keeps 8–14 digit barcodes only', () => {
  assert.equal(normalizeBarcode('8801234567890'), '8801234567890');
  assert.equal(normalizeBarcode('880-1234-567890'), '8801234567890');
  assert.equal(normalizeBarcode('미표시'), null);
  assert.equal(normalizeBarcode('12345'), null);
  assert.equal(normalizeBarcode(''), null);
});

await check('mapRecallGrade maps Korean grades to English classes', () => {
  assert.equal(mapRecallGrade('1등급'), 'Class I (High risk)');
  assert.equal(mapRecallGrade('2등급'), 'Class II (Moderate risk)');
  assert.equal(mapRecallGrade('3등급'), 'Class III (Low risk)');
  assert.equal(mapRecallGrade(''), null);
  assert.equal(mapRecallGrade('기타'), '기타');
});

await check('summarizeRecallReasonKo maps keywords and flags unknown text', () => {
  const summary = summarizeRecallReasonKo('제조번호 A1 제품에서 기준치를 초과하는 금속성 이물이 검출되어 판매중지 및 회수 조치');
  assert.match(summary, /Metal foreign matter detected/i);
  assert.match(summary, /exceeds regulatory limits/i);
  assert.equal(summarizeRecallReasonKo(''), null);
  assert.equal(summarizeRecallReasonKo('알 수 없는 사유'), 'Korean original only — see recallReasonKo');
});

await check('summarizeRecallReasonKo never claims more than the Korean reason says', () => {
  // Reasons as published by the MFDS cosmetic recall registry.
  assert.equal(summarizeRecallReasonKo('품질부적합(기능성화장품 주원료 함량, 확인)'), 'Does not meet standards; quantity or content mismatch');
  assert.equal(summarizeRecallReasonKo('미생물한도 기준 초과'), 'Microbial contamination; exceeds regulatory limits');
  assert.equal(summarizeRecallReasonKo('화장품에 사용할 수 없는 원료(색소) 검출'), 'Contains a prohibited ingredient');
  // Made-up wording for the other keywords.
  assert.equal(summarizeRecallReasonKo('납 검출'), 'Heavy metal detected');
  assert.equal(summarizeRecallReasonKo('납 기준 초과'), 'Heavy metal detected; exceeds regulatory limits');
  assert.equal(summarizeRecallReasonKo('잔류농약 기준 초과'), 'Pesticide residue detected; exceeds regulatory limits');
  assert.doesNotMatch(summarizeRecallReasonKo('타르색소 사용기준 위반'), /food|exceeds/i);
});

await check('sanitizeRawRow drops contact fields and masks phone numbers', () => {
  const cleaned = sanitizeRawRow({
    ITEM_NAME: '세럼',
    TELNO: '02-1234-5678',
    담당자: '홍길동',
    ETC: '문의 010-1234-5678 로 연락',
  });
  assert.equal(cleaned.ITEM_NAME, '세럼');
  assert.ok(!('TELNO' in cleaned));
  assert.ok(!('담당자' in cleaned));
  assert.equal(cleaned.ETC, '문의 [masked-phone] 로 연락');
});

console.log('normalize: unified schema for every source');
await check('all sample rows normalize with the required English fields and isSample notice', () => {
  const required = [
    'source', 'recordType', 'productNameKo', 'companyNameKo', 'barcode', 'status', 'recallGrade',
    'recallReasonKo', 'recallReasonEnSummary', 'reportDate', 'expiryDate', 'rawFields', 'isSample', 'fetchedAt',
  ];
  for (const sourceKey of Object.keys(MODE_TO_SOURCES).flatMap((mode) => MODE_TO_SOURCES[mode])) {
    const rows = getSampleRows(sourceKey, { maxRows: 10 });
    assert.ok(rows.length > 0, `expected sample rows for ${sourceKey}`);
    for (const raw of rows) {
      const row = normalizeRow(sourceKey, raw, { fetchedAt: '2026-12-24T00:00:00.000Z', isSample: true });
      for (const field of required) assert.ok(field in row, `${sourceKey} missing ${field}`);
      assert.equal(row.isSample, true);
      assert.equal(row.sampleNotice, SAMPLE_NOTICE);
      assert.equal(row.fetchedAt, '2026-12-24T00:00:00.000Z');
      assert.ok(DATASETS[sourceKey].datasetId === row.sourceDatasetId);
    }
  }
});

await check('imported food recall row maps grade, barcode, dates and reason', () => {
  const [raw] = getSampleRows('imported_food_recalls', { query: '크런치 아몬드' });
  const row = normalizeRow('imported_food_recalls', raw);
  assert.equal(row.recordType, 'imported_food_recall');
  assert.equal(row.productNameKo, '크런치 아몬드 1kg');
  assert.equal(row.barcode, '8809876543210');
  assert.equal(row.recallGrade, 'Class I (High risk)');
  assert.equal(row.reportDate, '2026-12-02');
  assert.equal(row.expiryDate, '2027-08-19');
  assert.equal(row.status, 'recalled');
  assert.match(row.recallReasonEnSummary, /Metal foreign matter detected/);
  assert.equal(row.isSample, false);
  assert.equal(row.sampleNotice, null);
});

await check('cosmetics recall closes notice status based on OPEN_END_DATE', () => {
  const rows = getSampleRows('cosmetic_recalls', { maxRows: 10 }).map((raw) => normalizeRow('cosmetic_recalls', raw));
  const closed = rows.find((r) => r.productNameKo.includes('립밤'));
  assert.equal(closed.status, 'recalled_notice_closed');
  assert.ok(rows.some((r) => r.status === 'recalled'));
  // ETC remarks are not a grade — cosmetic recalls without a grade keyword stay null.
  assert.equal(rows.find((r) => r.productNameKo.includes('세럼')).recallGrade, null);
});

await check('functional cosmetics + ingredient rows map their extra fields', () => {
  const cosmetic = normalizeRow('functional_cosmetics', getSampleRows('functional_cosmetics', { query: '선크림' })[0]);
  assert.equal(cosmetic.recordType, 'functional_cosmetic_report');
  assert.equal(cosmetic.status, 'reported');
  assert.equal(cosmetic.reportDate, '2026-01-15');
  assert.equal(cosmetic.details.spf, '50+');
  assert.equal(cosmetic.details.pa, '++++');

  const ingredient = normalizeRow('cosmetic_ingredients', getSampleRows('cosmetic_ingredients', { query: 'Niacinamide' })[0]);
  assert.equal(ingredient.recordType, 'cosmetic_ingredient');
  assert.equal(ingredient.productNameEn, 'Niacinamide');
  assert.equal(ingredient.details.casNo, '98-92-0');
  assert.equal(ingredient.status, 'ingredient_reference');
});

console.log('mfdsClient: filter params and live query against a local mock server');
await check('buildFilterParams maps verified request parameter names', () => {
  assert.deepEqual(buildFilterParams('functional_cosmetics', { query: '선크림', companyName: '무시' }), { item_name: '선크림' });
  assert.deepEqual(buildFilterParams('functional_cosmetic_companies', { companyName: '글로우랩' }), { entp_name: '글로우랩' });
  assert.deepEqual(buildFilterParams('cosmetic_recalls', { query: '세럼', companyName: '글로우랩' }), {
    ITEM_NAME: '세럼',
    ENTP_NAME: '글로우랩',
  });
  assert.deepEqual(buildFilterParams('imported_food_recalls', { query: '망고', companyName: '한빛', barcode: '880-1234' }), {
    PRDT_NM: '망고',
    CLNT_BSSH_NM: '한빛',
    BRCD_NO: '8801234',
  });
  assert.deepEqual(buildFilterParams('cosmetic_ingredients', { query: '나이아신아마이드' }), { INGR_KOR_NAME: '나이아신아마이드' });
});

await check('queryDataset paginates, keeps the key single-encoded and returns rows', async () => {
  const seenUrls = [];
  const { server, baseUrl } = await startServer((req, res) => {
    seenUrls.push(req.url);
    const url = new URL(req.url, 'http://localhost');
    const pageNo = Number(url.searchParams.get('pageNo'));
    const payload =
      pageNo === 1
        ? {
            response: {
              header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
              body: { items: { item: [{ ITEM_NAME: 'A' }, { ITEM_NAME: 'B' }] }, numOfRows: 2, pageNo: 1, totalCount: 3 },
            },
          }
        : {
            response: {
              header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
              body: { items: { item: [{ ITEM_NAME: 'C' }] }, numOfRows: 2, pageNo: 2, totalCount: 3 },
            },
          };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
  try {
    const result = await queryDataset('cosmetic_recalls', {
      serviceKey: 'test+key==',
      endpoint: `${baseUrl}/getCsmtcsRtrvlSleStpgeInfo`,
      filters: { ITEM_NAME: '세럼' },
      maxRows: 10,
      pageSize: 2,
      pageDelayMs: 0,
      logger: { warning: () => {} },
    });
    assert.equal(result.rows.length, 3);
    assert.deepEqual(result.rows.map((r) => r.ITEM_NAME), ['A', 'B', 'C']);
    assert.equal(result.totalCount, 3);
    assert.equal(seenUrls.length, 2);
    // serviceKey decoded by the server equals the raw key → encoded exactly once
    const first = new URL(seenUrls[0], 'http://localhost');
    assert.equal(first.searchParams.get('serviceKey'), 'test+key==');
    assert.ok(seenUrls[0].includes('serviceKey=test%2Bkey%3D%3D'));
    assert.ok(!seenUrls[0].includes('%25'));
    assert.equal(first.searchParams.get('type'), 'json');
    assert.equal(first.searchParams.get('ITEM_NAME'), '세럼');
  } finally {
    server.close();
  }
});

await check('queryDataset surfaces friendly errors for resultCode 30 without leaking the key', async () => {
  const { server, baseUrl } = await startServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        OpenAPI_ServiceResponse: {
          cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnReasonCode: '30' },
        },
      }),
    );
  });
  try {
    await assert.rejects(
      () =>
        queryDataset('cosmetic_ingredients', {
          serviceKey: 'super+secret+key==',
          endpoint: `${baseUrl}/op`,
          maxRows: 5,
          pageSize: 5,
          pageDelayMs: 0,
          logger: { warning: () => {} },
        }),
      (err) => {
        assert.ok(err instanceof MfdsApiError);
        assert.equal(err.code, '30');
        assert.match(err.message, /not subscribed/i);
        assert.ok(!err.message.includes('super+secret+key=='));
        assert.ok(!String(err.resultMsg).includes('super+secret+key=='));
        return true;
      },
    );
  } finally {
    server.close();
  }
});

await check('queryDataset retries HTTP 500 and rate-limit code 23, and parses XML pages', async () => {
  let call = 0;
  const { server, baseUrl } = await startServer((req, res) => {
    call += 1;
    if (call === 1) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('gateway error');
      return;
    }
    if (call === 2) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ response: { header: { resultCode: '23', resultMsg: 'LIMITED_NUMBER_OF_SERVICE_REQUESTS_PER_SECOND_EXCEEDS_ERROR' }, body: {} } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    res.end(
      '<response><header><resultCode>00</resultCode><resultMsg>NORMAL SERVICE.</resultMsg></header><body><items><item><INGR_KOR_NAME>판테놀</INGR_KOR_NAME><INGR_ENG_NAME>Panthenol</INGR_ENG_NAME></item></items><numOfRows>5</numOfRows><pageNo>1</pageNo><totalCount>1</totalCount></body></response>',
    );
  });
  try {
    const result = await queryDataset('cosmetic_ingredients', {
      serviceKey: 'testkey',
      endpoint: `${baseUrl}/op`,
      maxRows: 5,
      pageSize: 5,
      pageDelayMs: 0,
      logger: { warning: () => {} },
    });
    assert.equal(call, 3);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].INGR_ENG_NAME, 'Panthenol');
  } finally {
    server.close();
  }
});

await check('queryDataset returns empty rows on resultCode 03 (no data)', async () => {
  const { server, baseUrl } = await startServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ response: { header: { resultCode: '03', resultMsg: 'NODATA_ERROR' }, body: { totalCount: 0, items: '' } } }));
  });
  try {
    const result = await queryDataset('imported_food_recalls', {
      serviceKey: 'testkey',
      endpoint: `${baseUrl}/op`,
      maxRows: 5,
      pageSize: 5,
      pageDelayMs: 0,
      logger: { warning: () => {} },
    });
    assert.deepEqual(result.rows, []);
  } finally {
    server.close();
  }
});

await check('latestFirst walks imported_food_recalls (15095378) from the last page and sorts newest-first', async () => {
  // The live 15095378 API returns oldest-first (2015 →); newest rows sit on the last page.
  const dataset = [
    { PRDT_NM: 'OLD-1', RECL_COMND_DT: '2015-05-01' },
    { PRDT_NM: 'OLD-2', RECL_COMND_DT: '2016-03-02' },
    { PRDT_NM: 'MID-1', RECL_COMND_DT: '2020-07-15' },
    { PRDT_NM: 'MID-2', RECL_COMND_DT: '2024-01-09' },
    { PRDT_NM: 'NEW-1', RECL_COMND_DT: '2026-11-20' },
    { PRDT_NM: 'NO-DATE', RECL_COMND_DT: '' },
    { PRDT_NM: 'NEW-2', RECL_COMND_DT: '2026-12-02' },
  ];
  const seen = [];
  const { server, baseUrl } = await startServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pageNo = Number(url.searchParams.get('pageNo'));
    const numOfRows = Number(url.searchParams.get('numOfRows'));
    seen.push({ pageNo, numOfRows, prdt: url.searchParams.get('PRDT_NM') });
    const start = (pageNo - 1) * numOfRows;
    const pageItems = dataset.slice(start, start + numOfRows);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        response: {
          header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
          body: { items: { item: pageItems }, numOfRows, pageNo, totalCount: dataset.length },
        },
      }),
    );
  });
  try {
    const result = await queryDataset('imported_food_recalls', {
      serviceKey: 'testkey',
      endpoint: `${baseUrl}/getIprtFoodReclSaleStopPrdtStusInq`,
      filters: { PRDT_NM: '망고' },
      maxRows: 5,
      pageSize: 2,
      pageDelayMs: 0,
      latestFirst: true,
      logger: { warning: () => {} },
    });
    // 7 rows, 2 per page → probe page 1, then page 4 (1 row), page 3 (2), page 2 (2) = 5 rows.
    assert.deepEqual(seen.map((s) => s.pageNo), [1, 4, 3, 2]);
    assert.equal(seen[0].numOfRows, 2);
    assert.ok(seen.every((s) => s.prdt === '망고'), 'filters apply on every page request');
    assert.deepEqual(
      result.rows.map((r) => r.PRDT_NM),
      ['NEW-2', 'NEW-1', 'MID-2', 'MID-1', 'NO-DATE'],
      'sorted by RECL_COMND_DT descending, missing date last',
    );
    assert.equal(result.totalCount, 7);
  } finally {
    server.close();
  }
});

await check('latestFirst makes no extra call when totalCount fits on page 1', async () => {
  const dataset = [
    { PRDT_NM: 'FIT-1', RECL_COMND_DT: '2015-05-01' },
    { PRDT_NM: 'FIT-2', RECL_COMND_DT: '2017-05-01' },
    { PRDT_NM: 'FIT-3', RECL_COMND_DT: '2019-05-01' },
    { PRDT_NM: 'FIT-4', RECL_COMND_DT: '2024-05-01' },
    { PRDT_NM: 'FIT-5', RECL_COMND_DT: '2026-12-02' },
  ];
  let calls = 0;
  const { server, baseUrl } = await startServer((req, res) => {
    calls += 1;
    const url = new URL(req.url, 'http://localhost');
    const numOfRows = Number(url.searchParams.get('numOfRows'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        response: {
          header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
          body: { items: { item: dataset.slice(0, numOfRows) }, numOfRows, pageNo: 1, totalCount: dataset.length },
        },
      }),
    );
  });
  try {
    const result = await queryDataset('imported_food_recalls', {
      serviceKey: 'testkey',
      endpoint: `${baseUrl}/op`,
      maxRows: 5,
      pageSize: 10,
      pageDelayMs: 0,
      latestFirst: true,
      logger: { warning: () => {} },
    });
    assert.equal(calls, 1, 'no reverse-page requests when everything is on page 1');
    assert.deepEqual(result.rows.map((r) => r.PRDT_NM), ['FIT-5', 'FIT-4', 'FIT-3', 'FIT-2', 'FIT-1']);
    assert.equal(result.totalCount, 5);
  } finally {
    server.close();
  }
});

await check('every mode maps to at least one verified source', () => {
  for (const mode of ['functional_cosmetics', 'cosmetic_recalls', 'imported_food_recalls', 'cosmetic_ingredients', 'all_recalls']) {
    assert.ok(MODE_TO_SOURCES[mode]?.length >= 1, `missing mode ${mode}`);
    for (const key of MODE_TO_SOURCES[mode]) {
      assert.ok(DATASETS[key]?.endpoint.startsWith('https://apis.data.go.kr/1471000/'));
      assert.ok(DATASETS[key]?.datasetId);
    }
  }
});

console.log(`\nAll ${passed} unit checks passed.`);
