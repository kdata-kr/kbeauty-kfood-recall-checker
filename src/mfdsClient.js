/**
 * mfdsClient.js
 *
 * Lightweight client for the official Korea MFDS (식품의약품안전처) public data APIs
 * hosted on data.go.kr (공공데이터포털). Pure Node.js 20 `fetch` — no browser, no
 * extra HTTP dependencies, so compute cost per run stays minimal.
 *
 * Endpoints and parameters below were verified against the dataset pages and the
 * embedded OpenAPI (Swagger) specifications on data.go.kr on 2026-12-24:
 *
 *   1. 기능성화장품 보고품목정보 (dataset 15095680)
 *      - GET .../FtnltCosmRptPrdlstInfoService01/getRptPrdlstInq01   (품목 / items)
 *      - GET .../FtnltCosmRptPrdlstInfoService01/getRptEntpInq01     (업체 / companies)
 *   2. 화장품 회수·판매중지 정보 (dataset 15106958)
 *      - GET .../CsmtcsRtrvlSleStpgeInfo/getCsmtcsRtrvlSleStpgeInfo
 *   3. 수입식품 회수판매중지 제품 정보 (dataset 15095378)
 *      - GET .../IprtFoodReclSaleStopPrdtStusService/getIprtFoodReclSaleStopPrdtStusInq
 *   4. 화장품 원료성분정보 (dataset 15111774)
 *      - GET .../CsmtcsIngdCpntInfoService01/getCsmtcsIngdCpntInfoService01
 */

// MFDS_API_BASE exists only so the test suite can run the live path against a local mock server.
const APIS_BASE = process.env.MFDS_API_BASE || 'https://apis.data.go.kr/1471000';

export const DATASETS = {
  functional_cosmetics: {
    datasetId: '15095680',
    portalUrl: 'https://www.data.go.kr/data/15095680/openapi.do',
    sourceLabel: 'MFDS Functional Cosmetics Reported Items (기능성화장품 보고품목정보)',
    endpoint: `${APIS_BASE}/FtnltCosmRptPrdlstInfoService01/getRptPrdlstInq01`,
  },
  functional_cosmetic_companies: {
    datasetId: '15095680',
    portalUrl: 'https://www.data.go.kr/data/15095680/openapi.do',
    sourceLabel: 'MFDS Functional Cosmetics Reported Companies (기능성화장품 보고품목 업체정보)',
    endpoint: `${APIS_BASE}/FtnltCosmRptPrdlstInfoService01/getRptEntpInq01`,
  },
  cosmetic_recalls: {
    datasetId: '15106958',
    portalUrl: 'https://www.data.go.kr/data/15106958/openapi.do',
    sourceLabel: 'MFDS Cosmetics Recall & Sales Stop (화장품 회수·판매중지 정보)',
    endpoint: `${APIS_BASE}/CsmtcsRtrvlSleStpgeInfo/getCsmtcsRtrvlSleStpgeInfo`,
  },
  imported_food_recalls: {
    datasetId: '15095378',
    portalUrl: 'https://www.data.go.kr/data/15095378/openapi.do',
    sourceLabel: 'MFDS Imported Food Recall & Sales Stop (수입식품 회수판매중지 제품 정보)',
    endpoint: `${APIS_BASE}/IprtFoodReclSaleStopPrdtStusService/getIprtFoodReclSaleStopPrdtStusInq`,
  },
  cosmetic_ingredients: {
    datasetId: '15111774',
    portalUrl: 'https://www.data.go.kr/data/15111774/openapi.do',
    sourceLabel: 'MFDS Cosmetic Ingredient Information (화장품 원료성분정보)',
    endpoint: `${APIS_BASE}/CsmtcsIngdCpntInfoService01/getCsmtcsIngdCpntInfoService01`,
  },
};

/** Actor `mode` input → internal source keys. */
export const MODE_TO_SOURCES = {
  all_recalls: ['cosmetic_recalls', 'imported_food_recalls'],
  cosmetic_recalls: ['cosmetic_recalls'],
  imported_food_recalls: ['imported_food_recalls'],
  functional_cosmetics: ['functional_cosmetics'],
  cosmetic_ingredients: ['cosmetic_ingredients'],
};

/** Raw date column used to sort recall rows newest-first. */
export const DATE_FIELD_BY_SOURCE = {
  cosmetic_recalls: 'RECALL_COMMAND_DATE',
  imported_food_recalls: 'RECL_COMND_DT',
};

/** request parameter name → description (for logs / debugging). */
export const FILTER_PARAM_BY_SOURCE = {
  functional_cosmetics: { query: 'item_name' },
  functional_cosmetic_companies: { companyName: 'entp_name', barcode: 'bizrno' },
  cosmetic_recalls: { query: 'ITEM_NAME', companyName: 'ENTP_NAME' },
  imported_food_recalls: { query: 'PRDT_NM', companyName: 'CLNT_BSSH_NM', barcode: 'BRCD_NO' },
  cosmetic_ingredients: { query: 'INGR_KOR_NAME' },
};

export class MfdsApiError extends Error {
  constructor(message, { code = null, status = null, resultMsg = null } = {}) {
    super(message);
    this.name = 'MfdsApiError';
    this.code = code;
    this.status = status;
    this.resultMsg = resultMsg;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Remove any leaked API key from a message before it is logged or stored. */
export function redactSecret(value, serviceKey = '') {
  let out = String(value ?? '');
  if (serviceKey) out = out.split(serviceKey).join('***');
  out = out.replace(/serviceKey=[^&\s"'<>]+/gi, 'serviceKey=***');
  return out;
}

/**
 * data.go.kr issues two forms of the same key: "일반 인증키 (Encoding)" (percent-encoded)
 * and "일반 인증키 (Decoding)" (raw). Passing an already-encoded key through
 * URLSearchParams percent-encodes '%' again and the gateway rejects it. So we detect
 * percent-encoded octets and append such a key untouched; raw keys are encoded once.
 */
export function normalizeServiceKey(rawKey) {
  const key = String(rawKey ?? '').trim();
  if (!key) return '';
  if (/%[0-9A-Fa-f]{2}/.test(key)) return key;
  return encodeURIComponent(key);
}

/** Build a request URL with the service key safely encoded exactly once. */
export function buildRequestUrl(endpoint, serviceKey, params = {}) {
  const encodedKey = normalizeServiceKey(serviceKey);
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(name, String(value));
  }
  const query = search.toString();
  return `${endpoint}?serviceKey=${encodedKey}${query ? `&${query}` : ''}`;
}

function clean(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function toNum(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

function decodeXmlEntities(text) {
  return String(text)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function xmlTagValue(xml, tag) {
  const match = String(xml).match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  return decodeXmlEntities(match[1]).trim();
}

function parseXmlItem(block) {
  const row = {};
  const re = /<([A-Za-z0-9_.:-]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
  let match;
  while ((match = re.exec(block)) !== null) {
    row[match[1]] = decodeXmlEntities(match[2]).trim();
  }
  return row;
}

function parseXmlBody(xml) {
  const returnReasonCode = xmlTagValue(xml, 'returnReasonCode');
  const returnAuthMsg = xmlTagValue(xml, 'returnAuthMsg');
  const resultCode = xmlTagValue(xml, 'resultCode') || returnReasonCode || '';
  const resultMsg =
    xmlTagValue(xml, 'resultMsg') ||
    xmlTagValue(xml, 'errMsg') ||
    returnAuthMsg ||
    '';

  const items = [];
  const itemsBlocks = [...String(xml).matchAll(/<items(?:\s[^>]*)?>([\s\S]*?)<\/items>/gi)];
  for (const blockMatch of itemsBlocks) {
    const inner = blockMatch[1];
    const itemBlocks = [...inner.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
    if (itemBlocks.length) {
      for (const m of itemBlocks) items.push(parseXmlItem(m[1]));
    } else if (/<[A-Za-z0-9_.:-]+>/.test(inner)) {
      // Some responses wrap a single item without the <item> tag.
      items.push(parseXmlItem(inner));
    }
  }
  if (!items.length) {
    const strayItems = [...String(xml).matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
    for (const m of strayItems) items.push(parseXmlItem(m[1]));
  }

  return {
    header: { resultCode: clean(resultCode), resultMsg: clean(resultMsg) },
    body: {
      items,
      totalCount: toNum(xmlTagValue(xml, 'totalCount')),
      pageNo: toNum(xmlTagValue(xml, 'pageNo')),
      numOfRows: toNum(xmlTagValue(xml, 'numOfRows')),
    },
  };
}

function extractItems(body) {
  if (!body || typeof body !== 'object') return [];
  const rawItems = body.items;
  if (rawItems === null || rawItems === undefined || rawItems === '') return [];
  if (Array.isArray(rawItems)) return rawItems.filter((row) => row && typeof row === 'object');
  if (typeof rawItems === 'object') {
    const inner = rawItems.item ?? rawItems.items ?? rawItems;
    if (Array.isArray(inner)) return inner.filter((row) => row && typeof row === 'object');
    if (inner && typeof inner === 'object') {
      // A single item may be returned as a flat object instead of an array of one.
      const looksLikeRow = Object.values(inner).some((v) => v === null || typeof v !== 'object');
      if (looksLikeRow) return [inner];
      return [];
    }
  }
  return [];
}

function parseJsonBody(json) {
  // data.go.kr gateway auth errors come back in a separate envelope.
  if (json && typeof json === 'object' && json.OpenAPI_ServiceResponse) {
    const header = json.OpenAPI_ServiceResponse.cmmMsgHeader || {};
    return {
      header: {
        resultCode: clean(header.returnReasonCode || header.resultCode),
        resultMsg: clean(header.returnAuthMsg || header.errMsg || header.resultMsg),
      },
      body: { items: [], totalCount: null, pageNo: null, numOfRows: null },
    };
  }
  const root = json?.response ?? json ?? {};
  const header = root.header ?? {};
  const body = root.body ?? {};
  return {
    header: {
      resultCode: clean(header.resultCode ?? header.resultcode ?? header.code),
      resultMsg: clean(header.resultMsg ?? header.resultmsg ?? header.message),
    },
    body: {
      items: extractItems(body),
      totalCount: toNum(body.totalCount ?? body.totalcount),
      pageNo: toNum(body.pageNo ?? body.pageno),
      numOfRows: toNum(body.numOfRows ?? body.numofrows),
    },
  };
}

/**
 * Defensive parser for data.go.kr responses: accepts JSON (the usual shape), the
 * gateway's OpenAPI_ServiceResponse error JSON, and XML fallback (including CDATA).
 */
export function parseApiResponse(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new MfdsApiError('Empty response from the data.go.kr API.', { code: 'EMPTY_RESPONSE' });
  }
  const trimmed = text.trim().replace(/^\uFEFF/, '');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return parseJsonBody(JSON.parse(trimmed));
    } catch (err) {
      if (err instanceof MfdsApiError) throw err;
      // Not valid JSON — fall through to the XML parser below.
    }
  }
  if (trimmed.startsWith('<')) return parseXmlBody(trimmed);
  throw new MfdsApiError(
    `Unrecognised response format from the data.go.kr API: ${trimmed.slice(0, 160).replace(/\s+/g, ' ')}`,
    { code: 'BAD_RESPONSE' },
  );
}

const OK_RESULT_CODES = new Set(['', '00', '0', '0000']);
const NO_DATA_RESULT_CODE = '03';

function friendlyApiError(code, resultMsg) {
  const msg = clean(resultMsg);
  switch (code) {
    case '20':
      return 'data.go.kr rejected the API key or it is missing. Apply for 활용신청 on the dataset page and use the 일반 인증키 (Decoding) value.';
    case '21':
      return 'The data.go.kr API key is temporarily disabled. Try again later or check the key status on data.go.kr.';
    case '22':
      return 'The data.go.kr daily call quota was exceeded (10,000 calls/day on development accounts). Try again tomorrow or register an operational usage case (활용사례).';
    case '23':
      return 'The data.go.kr per-second rate limit was exceeded. Wait a moment and try again.';
    case '30':
      return 'This data.go.kr API key is not subscribed to this API. Open the dataset page on data.go.kr and submit a free 활용신청 (auto-approved).';
    case '31':
      return 'The data.go.kr API subscription period (활용기간) has expired — renew the 활용신청 on data.go.kr.';
    case '32':
      return 'The request IP is not registered for this data.go.kr API key.';
    case '10':
    case '11':
      return `The data.go.kr API rejected a request parameter${msg ? `: ${msg}` : '.'}`;
    case '12':
      return 'The data.go.kr API operation path was not found (NO_OPENAPI_SERVICE_ERROR).';
    default:
      return `The data.go.kr API returned error code ${code}${msg ? `: ${msg}` : '.'}`;
  }
}

/** Low-level GET with timeout, retry and friendly errors. Never includes the key in errors. */
async function httpGetWithRetry(url, { timeoutMs = 20000, retries = 2, retryDelayMs = 700 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json, application/xml;q=0.9, */*;q=0.5' },
        signal: controller.signal,
      });
      const text = await response.text();
      if (response.ok) return text;

      const snippet = text.trim().startsWith('<') ? parseXmlBody(text).header.resultMsg : '';
      const message = `data.go.kr HTTP ${response.status}${snippet ? `: ${clean(snippet)}` : ''}`;
      if (response.status === 429 || response.status >= 500) {
        lastError = new MfdsApiError(message, { status: response.status, code: `HTTP_${response.status}` });
        if (attempt < retries) {
          await sleep(retryDelayMs * 2 ** attempt);
          continue;
        }
        throw lastError;
      }
      throw new MfdsApiError(message, { status: response.status, code: `HTTP_${response.status}` });
    } catch (err) {
      if (err instanceof MfdsApiError) {
        if (err.status && err.status < 500 && err.status !== 429) throw err;
        lastError = err;
      } else {
        const isAbort = err?.name === 'AbortError';
        lastError = new MfdsApiError(
          isAbort
            ? `Request to data.go.kr timed out after ${timeoutMs} ms.`
            : `Network error while calling data.go.kr: ${err?.message || err}`,
          { code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR' },
        );
      }
      if (attempt < retries) {
        await sleep(retryDelayMs * 2 ** attempt);
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new MfdsApiError('Unknown data.go.kr request failure.');
}

/**
 * Map a generic search request to the request parameters of each registry
 * (parameter names verified against the data.go.kr OpenAPI specs).
 */
export function buildFilterParams(sourceKey, { query, companyName, barcode } = {}) {
  const filters = {};
  const q = clean(query);
  const company = clean(companyName);
  const code = clean(barcode).replace(/\D/g, '');
  switch (sourceKey) {
    case 'functional_cosmetics':
      if (q) filters.item_name = q;
      break;
    case 'functional_cosmetic_companies':
      if (company) filters.entp_name = company;
      if (code) filters.bizrno = code;
      break;
    case 'cosmetic_recalls':
      if (q) filters.ITEM_NAME = q;
      if (company) filters.ENTP_NAME = company;
      break;
    case 'imported_food_recalls':
      if (q) filters.PRDT_NM = q;
      if (company) filters.CLNT_BSSH_NM = company;
      if (code) filters.BRCD_NO = code;
      break;
    case 'cosmetic_ingredients':
      if (q) filters.INGR_KOR_NAME = q;
      break;
    default:
      break;
  }
  return filters;
}

const RATE_LIMIT_RESULT_CODE = '23';

/** 'YYYY-MM-DD', 'YYYYMMDD', 'YYYY.MM.DD HH:mm:ss' → sortable 'YYYYMMDD' ('' when missing). */
function sortableDate(value) {
  const raw = clean(value);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits || digits.startsWith('9999')) return '';
  if (digits.length >= 8) return digits.slice(0, 8);
  if (digits.length === 6) return `20${digits}`;
  if (digits.length === 4) return `${digits}0000`;
  return '';
}

/** Sort raw registry rows newest-first by a date column; rows without a date go last. */
export function sortRowsByDateDescending(rows, dateField) {
  return rows
    .map((row, index) => ({ row, index, date: sortableDate(row?.[dateField]) }))
    .sort((a, b) => {
      if (a.date !== b.date) {
        if (!a.date) return 1;
        if (!b.date) return -1;
        return a.date < b.date ? 1 : -1;
      }
      return a.index - b.index;
    })
    .map((entry) => entry.row);
}

/**
 * Query one registry with pagination, retries and result-code handling.
 * Returns `{ rows, totalCount }`.
 *
 * `latestFirst: true` is for registries that page oldest-first (15095378 imported
 * food recalls): page 1 is used only to read totalCount, then pages are fetched
 * backwards from the last page and the rows are sorted by reportDate descending.
 * When totalCount fits on page 1 no further request is made.
 */
export async function queryDataset(sourceKey, options = {}) {
  const dataset = DATASETS[sourceKey];
  if (!dataset) throw new Error(`Unknown MFDS source: ${sourceKey}`);

  const {
    serviceKey,
    filters = {},
    maxRows = 50,
    pageSize = 100,
    timeoutMs = 20000,
    retries = 2,
    endpoint = dataset.endpoint,
    pageDelayMs = 120,
    latestFirst = false,
    dateField = DATE_FIELD_BY_SOURCE[sourceKey] ?? null,
    logger = console,
  } = options;

  if (!clean(serviceKey)) {
    throw new MfdsApiError('Missing data.go.kr API key.', { code: 'NO_API_KEY' });
  }

  const limit = Math.max(1, Math.min(Number(maxRows) || 50, 1000));
  const rowsPerPage = Math.max(1, Math.min(Number(pageSize) || 100, 100, limit));

  /** Fetch one page, retrying rate-limit (code 23) responses. */
  const fetchPage = async (pageNo, numOfRows) => {
    const params = { pageNo, numOfRows, type: 'json', ...filters };
    const url = buildRequestUrl(endpoint, serviceKey, params);

    let parsed = null;
    for (let attempt = 0; attempt <= 2; attempt++) {
      const text = await httpGetWithRetry(url, { timeoutMs, retries });
      try {
        parsed = parseApiResponse(text);
      } catch (err) {
        throw new MfdsApiError(redactSecret(err.message, serviceKey), { code: err.code || 'BAD_RESPONSE' });
      }
      if (parsed.header.resultCode === RATE_LIMIT_RESULT_CODE && attempt < 2) {
        logger.warning?.(`data.go.kr rate limit (code 23) — waiting before retry #${attempt + 1}…`);
        await sleep(900 * (attempt + 1));
        continue;
      }
      break;
    }

    const { resultCode, resultMsg } = parsed.header;
    if (resultCode === NO_DATA_RESULT_CODE) return { items: [], totalCount: null }; // 정상 응답이지만 결과 없음
    if (!OK_RESULT_CODES.has(resultCode)) {
      throw new MfdsApiError(friendlyApiError(resultCode, resultMsg), {
        code: resultCode,
        resultMsg: redactSecret(resultMsg, serviceKey),
      });
    }
    return { items: parsed.body.items, totalCount: parsed.body.totalCount };
  };

  /** Classic page 1 → N scan (newest-first APIs and non-dated registries). */
  const paginateForward = async (seedRows, seedTotalCount, startPage) => {
    const collected = [...seedRows];
    let totalCount = seedTotalCount;
    let pageNo = startPage;

    while (collected.length < limit) {
      const numOfRows = Math.min(rowsPerPage, limit - collected.length);
      const page = await fetchPage(pageNo, numOfRows);
      if (page.totalCount !== null) totalCount = page.totalCount;
      const pageItems = page.items;
      if (!pageItems.length) break;

      collected.push(...pageItems);
      if (collected.length >= limit) break;
      if (totalCount !== null && collected.length >= totalCount) break;
      if (pageItems.length < numOfRows) break;

      pageNo += 1;
      if (pageNo > 1000) break; // hard safety stop against runaway pagination
      if (pageDelayMs > 0) await sleep(pageDelayMs);
    }

    return { rows: collected.slice(0, limit), totalCount };
  };

  if (latestFirst) {
    const first = await fetchPage(1, rowsPerPage);
    const firstTotal = first.totalCount;

    if (firstTotal === null) {
      return paginateForward(first.items, null, 2);
    }
    if (firstTotal <= rowsPerPage) {
      // Everything is on page 1 — just sort it, no extra API call.
      return { rows: sortRowsByDateDescending(first.items, dateField).slice(0, limit), totalCount: firstTotal };
    }

    const lastPage = Math.min(Math.ceil(firstTotal / rowsPerPage), 1000);
    const collected = [];
    let totalCount = firstTotal;

    for (let pageNo = lastPage; pageNo >= 1 && collected.length < limit; pageNo--) {
      let items;
      if (pageNo === 1) {
        items = first.items;
      } else {
        if (pageDelayMs > 0) await sleep(pageDelayMs);
        const page = await fetchPage(pageNo, rowsPerPage);
        if (page.totalCount !== null) totalCount = page.totalCount;
        items = page.items;
      }
      if (items.length) collected.push(...items);
    }

    return { rows: sortRowsByDateDescending(collected, dateField).slice(0, limit), totalCount };
  }

  return paginateForward([], null, 1);
}
