/**
 * normalize.js
 *
 * Turns raw MFDS registry rows (Korean field names, Korean text) into a single
 * normalized English-keyed schema while preserving the Korean originals:
 *
 *   source, sourceDatasetId, sourceUrl, recordType, recordId,
 *   productNameKo, productNameEn, companyNameKo, manufacturerNameKo, barcode,
 *   status, recallGrade, recallReasonKo, recallReasonEnSummary,
 *   reportDate, expiryDate, details, isSample, sampleNotice, fetchedAt, rawFields
 *
 * Every row also carries `query` (the search term that found it). Rows with recordType
 * `check_result` summarize one search term: see buildCheckRow().
 *
 * Personal data (contact-person fields, phone numbers) is removed or masked.
 */

import { DATASETS } from './mfdsClient.js';

export const RECORD_TYPE_BY_SOURCE = {
  functional_cosmetics: 'functional_cosmetic_report',
  functional_cosmetic_companies: 'functional_cosmetic_company',
  cosmetic_recalls: 'cosmetic_recall',
  imported_food_recalls: 'imported_food_recall',
  cosmetic_ingredients: 'cosmetic_ingredient',
};

export const SAMPLE_NOTICE =
  'SAMPLE DATA — not a live MFDS record. Set sampleMode to false to query the official MFDS registries.';

function clean(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/** '1등급' → 'Class I (High risk)' 등 회수등급 한→영 매핑. */
const GRADE_MAP = {
  1: 'Class I (High risk)',
  2: 'Class II (Moderate risk)',
  3: 'Class III (Low risk)',
  4: 'Class IV (Advisory)',
};

export function mapRecallGrade(value) {
  const raw = clean(value);
  if (!raw) return null;
  const ko = raw.match(/([1-4])\s*등급/);
  if (ko) return GRADE_MAP[ko[1]];
  if (/\bclass\s*1\b/i.test(raw) || /\bclass\s*i\b/i.test(raw)) return GRADE_MAP[1];
  if (/\bclass\s*2\b/i.test(raw) || /\bclass\s*ii\b/i.test(raw)) return GRADE_MAP[2];
  if (/\bclass\s*3\b/i.test(raw) || /\bclass\s*iii\b/i.test(raw)) return GRADE_MAP[3];
  if (/\bclass\s*4\b/i.test(raw) || /\bclass\s*iv\b/i.test(raw)) return GRADE_MAP[4];
  // Unrecognised grade text is preserved as-is so nothing is silently dropped.
  return raw;
}

/** Like mapRecallGrade, but returns null when the text does not actually contain a grade. */
function extractRecallGrade(value) {
  const mapped = mapRecallGrade(value);
  return mapped && mapped !== clean(value) ? mapped : null;
}

/**
 * Built-in Korean → English keyword dictionary for recall reasons.
 * This is a helper summary, not a certified translation; the full Korean text is
 * always kept in recallReasonKo / rawFields. Each phrase says only what its Korean
 * keyword says: "exceeds" appears only when the text says a limit was exceeded.
 */
const REASON_PATTERNS = [
  { re: /금속\s*(성)?\s*이물|쇳조각|금속편|철편/, en: 'metal foreign matter detected' },
  { re: /유리\s*(성)?\s*이물|유리조각/, en: 'glass fragments detected' },
  { re: /플라스틱\s*(성)?\s*이물|경질\s*이물|딱딱한\s*이물/, en: 'hard plastic foreign matter detected' },
  { re: /벌레|곤충|해충|구더기|유충/, en: 'insect contamination' },
  { re: /곰팡이|진균/, en: 'mould contamination' },
  { re: /대장균|살모넬라|리스테리아|황색포도상구균|장염비브리오|미생물|세균/, en: 'microbial contamination' },
  { re: /잔류\s*농약|농약/, en: 'pesticide residue detected' },
  { re: /중금속|납(?=\s*(?:\(|이|기준|성분|함량|검출|초과|,|·|$))|카드뮴|수은|비소/, en: 'heavy metal detected' },
  { re: /이산화황|보존료|방부제|착색료|타르색소|감미료/, en: 'preservative, colour or other additive issue' },
  { re: /동물용의약품|항생제|성장호르몬/, en: 'veterinary drug residue detected' },
  { re: /사용(하여서는|할\s*수)\s*(아니|없는)\s*원료|사용\s*금지|금지\s*원료/, en: 'contains a prohibited ingredient' },
  { re: /기준\s*(?:치)?[를이가는도]?\s*초과|규격\s*초과/, en: 'exceeds regulatory limits' },
  { re: /부적합/, en: 'does not meet standards' },
  { re: /유통\s*기한|소비\s*기한|유효\s*기한|사용\s*기한/, en: 'shelf-life or expiry-date issue' },
  { re: /표시\s*기준|표시\s*·?\s*광고|허위\s*·?\s*과대|표시\s*위반/, en: 'labelling or advertising violation' },
  { re: /이물/, en: 'foreign matter detected' },
  { re: /이취|냄새|산패|변질/, en: 'off-odour or spoilage' },
  { re: /용량|함량|미달|과량/, en: 'quantity or content mismatch' },
  { re: /회수|판매\s*중지|판매중지/, en: 'recall or sales-stop order' },
  { re: /전\s*로트|전체\s*제품/, en: 'all lots affected' },
  { re: /선제\s*(적)?/, en: 'precautionary recall' },
  { re: /자발\s*(적)?/, en: 'voluntary recall' },
  { re: /제조\s*번호|로트/, en: 'specific lot numbers' },
  { re: /소비자\s*(보호|불편|우려)/, en: 'consumer safety concern' },
];

export function summarizeRecallReasonKo(text) {
  const raw = clean(text);
  if (!raw) return null;
  const hits = [];
  for (const { re, en } of REASON_PATTERNS) {
    if (re.test(raw) && !hits.includes(en)) hits.push(en);
  }
  if (!hits.length) return 'Korean original only — see recallReasonKo';
  // Drop the generic "foreign matter detected" when a more specific one already matched.
  const hasSpecificForeignMatter = hits.some((h) => h !== 'foreign matter detected' && h.includes('foreign matter'));
  if (hasSpecificForeignMatter) {
    const idx = hits.indexOf('foreign matter detected');
    if (idx !== -1) hits.splice(idx, 1);
  }
  const summary = hits.slice(0, 6).join('; ');
  return summary.charAt(0).toUpperCase() + summary.slice(1);
}

/** Normalize YYYYMMDD / 'YYYY-MM-DD HH:mm:ss' / YYYY.MM.DD → YYYY-MM-DD. */
export function normalizeDate(value) {
  const raw = clean(value);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return raw;
  if (digits.startsWith('9999')) return null; // data sentinel for "no expiry"
  let y;
  let m;
  let d;
  if (digits.length >= 8) {
    y = digits.slice(0, 4);
    m = digits.slice(4, 6);
    d = digits.slice(6, 8);
  } else if (digits.length === 6) {
    y = `20${digits.slice(0, 2)}`;
    m = digits.slice(2, 4);
    d = digits.slice(4, 6);
  } else {
    return raw; // a year like '2021' or something unparseable — keep original
  }
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return raw;
  if (d === '00') return `${y}-${m}`;
  return `${y}-${m}-${d}`;
}

/** Return digits-only barcode for 8–14 digit values, otherwise null. */
export function normalizeBarcode(value) {
  const raw = clean(value);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 8 && digits.length <= 14) return digits;
  return null;
}

const PII_KEY_PATTERN =
  /TELNO|TEL|PHONE|MOBILE|CELL|FAX|EMAIL|CONTACT|MANAGER|CHARGER|전화|연락처|담당|이메일|휴대폰/i;
const PHONE_PATTERN = /(?:\+?82[-\s]?)?0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}/g;

/**
 * Drop contact-person / phone fields and mask phone-like strings so personal data
 * from the registry never reaches the dataset.
 */
export function sanitizeRawRow(rawRow) {
  const out = {};
  for (const [key, value] of Object.entries(rawRow || {})) {
    if (PII_KEY_PATTERN.test(key)) continue;
    if (value === null || value === undefined) {
      out[key] = null;
    } else if (typeof value === 'string') {
      out[key] = value.replace(PHONE_PATTERN, '[masked-phone]');
    } else if (Array.isArray(value)) {
      out[key] = value.map((v) => (typeof v === 'string' ? v.replace(PHONE_PATTERN, '[masked-phone]') : v));
    } else {
      out[key] = value;
    }
  }
  return out;
}

function buildStableId(parts) {
  const joined = parts.map((p) => clean(p)).filter(Boolean).join('|');
  if (!joined) return null;
  let hash = 0x811c9dc5;
  for (let i = 0; i < joined.length; i++) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `mfds-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function isNoticeClosed(openEndDate) {
  const normalized = normalizeDate(openEndDate);
  if (!normalized || !/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized < new Date().toISOString().slice(0, 10);
}

function compactDetails(details) {
  const out = {};
  for (const [key, value] of Object.entries(details)) {
    if (value === null || value === undefined || value === '') continue;
    out[key] = value;
  }
  return out;
}

/**
 * Normalize one raw row from any of the MFDS registries.
 *
 * @param {string} sourceKey internal source key (see DATASETS / RECORD_TYPE_BY_SOURCE)
 * @param {Record<string, unknown>} rawRow original registry row
 * @param {{ fetchedAt?: string, isSample?: boolean, query?: string|null }} [options]
 */
export function normalizeRow(sourceKey, rawRow, { fetchedAt = new Date().toISOString(), isSample = false, query = null } = {}) {
  const dataset = DATASETS[sourceKey];
  if (!dataset) throw new Error(`Unknown MFDS source: ${sourceKey}`);

  const raw = sanitizeRawRow(rawRow || {});
  const g = (key) => clean(raw[key]);

  const row = {
    query,
    source: dataset.sourceLabel,
    sourceDatasetId: dataset.datasetId,
    sourceUrl: dataset.portalUrl,
    recordType: RECORD_TYPE_BY_SOURCE[sourceKey],
    recordId: null,
    productNameKo: null,
    productNameEn: null,
    companyNameKo: null,
    manufacturerNameKo: null,
    barcode: null,
    status: null,
    recallGrade: null,
    recallReasonKo: null,
    recallReasonEnSummary: null,
    reportDate: null,
    expiryDate: null,
    details: {},
    isSample,
    sampleNotice: isSample ? SAMPLE_NOTICE : null,
    fetchedAt,
    rawFields: raw,
  };

  if (sourceKey === 'functional_cosmetics') {
    row.recordId = g('ITEM_SEQ') || g('COSMETIC_REPORT_SEQ') || buildStableId([g('ITEM_NAME'), g('ENTP_NAME'), g('REPORT_DATE')]);
    row.productNameKo = g('ITEM_NAME') || null;
    row.companyNameKo = g('ENTP_NAME') || null;
    row.manufacturerNameKo = g('MANUF_NAME') || null;
    const canceled = g('CANCEL_APPROVAL_YN').toUpperCase() === 'Y' || Boolean(g('CANCEL_APPROVAL_DATE'));
    row.status = canceled ? 'withdrawn' : g('CANCEL_REQ_DATE') ? 'withdrawal_requested' : 'reported';
    row.reportDate = normalizeDate(g('REPORT_DATE'));
    row.details = compactDetails({
      reportNumber: g('DEPT_RECEIPT_NO'),
      reportTypeNameKo: g('REPORT_FLAG_NAME'),
      cosmeticStandardNameKo: g('COSMETIC_STD_NAME'),
      efficacyNameKo: g('EE_NAME'),
      spf: g('SPF'),
      pa: g('PA'),
      usageDosageKo: g('USAGE_DOSAGE'),
      waterResistant: g('WATER_PROOFING_NAME'),
      manufacturerCountry: g('MANUF_COUNTRY_NAME'),
      manufacturerAddressKo: g('MANUF_PLACE'),
      businessRegistrationNumber: g('BIZRNO'),
    });
  } else if (sourceKey === 'functional_cosmetic_companies') {
    row.recordId = g('ENTP_SEQ') || g('ENTP_NO') || buildStableId([g('ENTP_NAME'), g('BIZRNO')]);
    row.companyNameKo = g('ENTP_NAME') || null;
    row.status = 'company_registered';
    row.reportDate = normalizeDate(g('ENTP_PERMIT_DATE'));
    row.details = compactDetails({
      addressKo: g('FACTORY_ADDR'),
      permitNumber: g('ENTP_NO'),
      permitKindKo: g('PERMIT_KIND_NAME'),
      industryNameKo: g('COB_NAME'),
      businessRegistrationNumber: g('BIZRNO'),
    });
  } else if (sourceKey === 'cosmetic_recalls') {
    row.recordId = buildStableId([g('ENTP_NAME'), g('ITEM_NAME'), g('MAKE_NO'), g('RECALL_COMMAND_DATE')]);
    row.productNameKo = g('ITEM_NAME') || null;
    row.companyNameKo = g('ENTP_NAME') || null;
    row.recallReasonKo = g('DISPS_CONT') || null;
    row.recallReasonEnSummary = summarizeRecallReasonKo(row.recallReasonKo);
    row.status = isNoticeClosed(g('OPEN_END_DATE')) ? 'recalled_notice_closed' : 'recalled';
    row.recallGrade = extractRecallGrade(g('ETC')) || extractRecallGrade(g('DISPS_CONT'));
    row.reportDate = normalizeDate(g('RECALL_COMMAND_DATE'));
    row.expiryDate = normalizeDate(g('VALID_DATE'));
    row.details = compactDetails({
      addressKo: g('ADDR'),
      manufactureNo: g('MAKE_NO'),
      manufactureDate: normalizeDate(g('MAKE_DATE')),
      approvalDate: normalizeDate(g('APPROVAL_DATE')),
      recallPublicationEndDate: normalizeDate(g('OPEN_END_DATE')),
      packagingUnit: g('TARGET_PACK_UNIT'),
      remarksKo: g('ETC'),
      businessRegistrationNumber: g('BIZRNO'),
    });
  } else if (sourceKey === 'imported_food_recalls') {
    row.recordId = buildStableId([g('CLNT_BSSH_NM'), g('PRDT_NM'), g('BRCD_NO'), g('RECL_COMND_DT'), g('RECL_RESN_CONT')]);
    row.productNameKo = g('PRDT_NM') || null;
    row.companyNameKo = g('CLNT_BSSH_NM') || null;
    row.barcode = normalizeBarcode(g('BRCD_NO'));
    row.status = 'recalled';
    row.recallGrade = mapRecallGrade(g('RECL_GRAD_CD_NM'));
    row.recallReasonKo = g('RECL_RESN_CONT') || null;
    row.recallReasonEnSummary = summarizeRecallReasonKo(row.recallReasonKo);
    row.reportDate = normalizeDate(g('RECL_COMND_DT'));
    row.expiryDate = normalizeDate(g('CIRC_PRD'));
    row.details = compactDetails({
      barcodeRaw: g('BRCD_NO') && !row.barcode ? g('BRCD_NO') : null,
      recallMethodKo: g('RECL_MTH_CONT'),
      foodCategoryKo: g('PRDLST_NM'),
      manufactureDate: normalizeDate(g('MNFT_YMD_RLAT_CONT')),
      packagingUnit: g('PCKN_UNIT_INFO'),
      addressKo: g('PRCS_POTM_DTL_ADDR'),
      registrationNumber: g('PRMT_NO'),
    });
  } else if (sourceKey === 'cosmetic_ingredients') {
    row.recordId = buildStableId([g('INGR_KOR_NAME'), g('CAS_NO')]);
    row.productNameKo = g('INGR_KOR_NAME') || null;
    row.productNameEn = g('INGR_ENG_NAME') || null;
    row.status = 'ingredient_reference';
    row.details = compactDetails({
      casNo: g('CAS_NO'),
      originAndDefinitionKo: g('ORIGIN_MAJOR_KOR_NAME'),
      synonymsKo: g('INGR_SYNONYM'),
    });
  }

  return row;
}

/**
 * One row per search term, company or barcode, so every lookup leaves an explicit
 * answer in the dataset, including "no record found" and "not checked".
 */
export function buildCheckRow(check, outcome, { matchedRecordIds = [], registries = [], fetchedAt = new Date().toISOString(), isSample = false } = {}) {
  return {
    query: check.input,
    source: 'Check summary',
    recordType: 'check_result',
    recordId: buildStableId(['check', check.kind, check.input, fetchedAt]),
    status: outcome.status,
    matchCount: matchedRecordIds.length,
    matchedRecordIds,
    searchedTermsKo: check.searchedTermsKo,
    suggestedTermsKo: check.suggestions,
    registriesChecked: outcome.status === 'not_checked' ? [] : registries,
    checkNote: outcome.note,
    isSample,
    sampleNotice: isSample ? SAMPLE_NOTICE : null,
    fetchedAt,
  };
}
