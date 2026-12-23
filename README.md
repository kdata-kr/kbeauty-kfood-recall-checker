# K-Beauty & K-Food Recall Checker (Korea MFDS API)

Check Korean **K-beauty cosmetics** and **K-food imported foods** against official **Ministry of Food and Drug Safety (MFDS, 식약처)** public data on [data.go.kr](https://www.data.go.kr) — functional cosmetics reports, cosmetic recalls & sales stops, imported food recalls & sales stops, and cosmetic ingredient reference — and get clean, normalized **English-keyed JSON** with the Korean originals preserved.

- 🪶 **Feather-light**: pure Node.js `fetch` + Apify SDK. No Chromium, no Playwright — runs start in seconds and compute cost stays tiny.
- 🧺 **Five lookup modes** in one Actor: `all_recalls` (default), `cosmetic_recalls`, `imported_food_recalls`, `functional_cosmetics`, `cosmetic_ingredients`.
- 🧪 **Try it with zero setup**: without a data.go.kr API key the Actor returns realistic **sample rows** (exact official field schemas) marked `isSample: true` so you can see the output immediately.
- 🧼 **Clean output**: one normalized schema for every registry, English field names, English recall-grade mapping, keyword-based English reason summary, and Korean originals kept in `recallReasonKo` / `rawFields`.
- 🔐 **Privacy-aware**: contact-person fields and phone numbers are dropped or masked from output.

> Not affiliated with or endorsed by MFDS or data.go.kr. This is an independent verification aid, not legal advice.

---

## Use cases

- **Amazon / Shopee / TikTok Shop / Shopify sellers** screening a K-beauty or K-food product, brand or supplier before listing or importing.
- **Importers, distributors and QA teams** running a product, barcode or supplier recall check.
- **Sourcing agents and buyers** confirming a Korean manufacturer's functional-cosmetic report (기능성화장품 보고품목) and recall history.
- **Cosmetics formulators** looking up Korean standard ingredient names, English names and CAS numbers.
- **Data teams** building recall watchlists, alerts or dashboards — schedule the Actor (e.g. weekly) and export the dataset to CSV / Excel / Google Sheets, or trigger it from Make, Zapier, n8n or your own API calls.

---

## Supported modes

| `mode` | Official registry | data.go.kr dataset | What you get |
| --- | --- | --- | --- |
| `all_recalls` *(default)* | Cosmetic recalls + imported food recalls | 15106958 + 15095378 | Both recall registries in one run |
| `cosmetic_recalls` | 화장품 회수·판매중지 정보 | [15106958](https://www.data.go.kr/data/15106958/openapi.do) | Recalled / sales-stopped cosmetics (filter: item name, company name) |
| `imported_food_recalls` | 수입식품 회수판매중지 제품 정보 | [15095378](https://www.data.go.kr/data/15095378/openapi.do) | Recalled / sales-stopped imported foods (filter: product name, company/importer name, barcode) |
| `functional_cosmetics` | 기능성화장품 보고품목정보 | [15095680](https://www.data.go.kr/data/15095680/openapi.do) | Reported functional cosmetics (filter: product name; company lookup when only `companyName` is given) |
| `cosmetic_ingredients` | 화장품 원료성분정보 | [15111774](https://www.data.go.kr/data/15111774/openapi.do) | Korean/English ingredient names, CAS No., origin & definition, synonyms |

Each mode returns the latest records when you leave the search fields empty (capped by `maxResultsPerSource`).

---

## Quick start

1. Click **Try for free** and press **Start** with the default input — you'll get sample rows marked `"isSample": true` (no API key needed, free).
2. For live official data, paste your free data.go.kr API key into `dataGoKrApiKey` and set `sampleMode` to `false`.
3. Enter **Korean** product or company names in `queries` — e.g. `선크림`, `세럼`, `글로우랩`, `망고`.

---

## Input

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `mode` | string (select) | `all_recalls` | `all_recalls`, `cosmetic_recalls`, `imported_food_recalls`, `functional_cosmetics`, `cosmetic_ingredients` |
| `queries` | array of strings | `[]` | Search terms. Use the official **Korean** name printed on the label (`선크림`, `세럼`, `망고`). Multiple terms are checked one by one. Leave empty to list the latest records. |
| `companyName` | string | `""` | Optional Korean company / manufacturer / importer keyword. Filters cosmetic recalls (`ENTP_NAME`) and imported food recalls (`CLNT_BSSH_NM`); in `functional_cosmetics` mode with no `queries`, looks up the company's report registry record. |
| `barcode` | string | `""` | Optional EAN/UPC barcode. Only the imported food recall registry carries barcodes (`BRCD_NO`), so barcode lookups run against imported food recalls. |
| `maxResultsPerSource` | integer (1–1000) | `50` | Maximum records returned per registry across the whole run. |
| `sampleMode` | boolean | `false` | When `true`, skips the live API and returns realistic sample rows marked `isSample: true`. Also used automatically when no API key is available. Sample rows are never charged. |
| `dataGoKrApiKey` | string (secret) | — | Optional free API key from data.go.kr. If empty, the Actor checks the `DATA_GO_KR_API_KEY` environment variable; if that is also empty it falls back to sample mode. |

### Example inputs

Check a product across both recall registries:

```json
{
  "mode": "all_recalls",
  "queries": ["선크림", "글로우랩"],
  "maxResultsPerSource": 50
}
```

Barcode check of an imported food:

```json
{
  "mode": "imported_food_recalls",
  "barcode": "8801234567890"
}
```

Ingredient lookup (Korean standard name on the server, or English name / CAS number matched on fetched rows):

```json
{
  "mode": "cosmetic_ingredients",
  "queries": ["나이아신아마이드", "Niacinamide", "98-92-0"]
}
```

Immediate sample preview (no API key):

```json
{
  "mode": "all_recalls",
  "sampleMode": true
}
```

### Keyword tips

- The registries are indexed in **Korean**. A romanised or English brand name alone usually returns nothing — use the Korean product name from the label (e.g. `선크림`, not "sunscreen"), a fragment of it, or the Korean company name.
- `barcode` works only with `imported_food_recalls`.
- `cosmetic_ingredients` filters on the Korean standard name (`INGR_KOR_NAME`) on the server. An English name (`Niacinamide`) or CAS number (`98-92-0`) is matched against the fetched ingredient rows (scans up to 10× `maxResultsPerSource` rows, capped at 1,000).
- Results from several queries are de-duplicated, and each registry stops at `maxResultsPerSource` rows.

---

## Output

Every dataset row uses the same normalized schema. Korean originals are always kept.

| Field | Description |
| --- | --- |
| `source` | Human-readable registry name |
| `sourceDatasetId` | data.go.kr dataset ID (e.g. `15095378`) |
| `sourceUrl` | data.go.kr dataset page URL |
| `recordType` | `functional_cosmetic_report`, `functional_cosmetic_company`, `cosmetic_recall`, `imported_food_recall`, `cosmetic_ingredient` |
| `recordId` | Source sequence number, or a stable hash when the registry has no sequence |
| `productNameKo` | Korean product name (품목명 / 제품명); Korean standard ingredient name for ingredient rows |
| `productNameEn` | English name where the registry provides one (ingredients: 영문명) |
| `companyNameKo` | Korean company / manufacturer / importer name |
| `manufacturerNameKo` | Manufacturer name where listed separately (제조원, functional cosmetics) |
| `barcode` | Digits-only barcode when the registry has one (imported food recalls), otherwise `null` |
| `status` | `reported`, `withdrawn`, `withdrawal_requested`, `recalled`, `recalled_notice_closed`, `company_registered`, `ingredient_reference` |
| `recallGrade` | English grade: `Class I (High risk)`, `Class II (Moderate risk)`, `Class III (Low risk)`, `Class IV (Advisory)` |
| `recallReasonKo` | Original Korean recall reason (회수사유) |
| `recallReasonEnSummary` | Short English keyword summary (helper, not a certified translation) |
| `reportDate` | Report date / recall-command date, normalized to `YYYY-MM-DD` when parseable |
| `expiryDate` | Product expiry / use-by date (유효기간 / 유통기한), normalized to `YYYY-MM-DD` |
| `details` | Source-specific extras, e.g. `addressKo`, `recallMethodKo`, `foodCategoryKo`, `casNo`, `spf`, `pa`, `efficacyNameKo`, `usageDosageKo`, `recallPublicationEndDate`, `manufactureNo`, `manufactureDate`, `approvalDate`, `packagingUnit`, `remarksKo`, `registrationNumber`, `businessRegistrationNumber`, `originAndDefinitionKo`, `synonymsKo`, `reportNumber`, `cosmeticStandardNameKo`, `permitNumber`, `permitKindKo`, `industryNameKo`, `manufacturerCountry`, `manufacturerAddressKo`, `waterResistant`, `reportTypeNameKo`, `barcodeRaw` |
| `isSample` | `true` for sample rows, `false` for live MFDS records |
| `sampleNotice` | Clear sample-data notice on sample rows; `null` on live rows |
| `fetchedAt` | ISO-8601 timestamp of the run |
| `rawFields` | Sanitized original registry row (contact-person / phone fields removed, phone-like strings masked) |

A per-source summary (tasks, pushed counts, errors, sample-mode reason) is also saved to the key-value store as `RUN_SUMMARY`.

### Example output row

```json
{
  "source": "MFDS Imported Food Recall & Sales Stop (수입식품 회수판매중지 제품 정보)",
  "sourceDatasetId": "15095378",
  "sourceUrl": "https://www.data.go.kr/data/15095378/openapi.do",
  "recordType": "imported_food_recall",
  "recordId": "mfds-1a2b3c4d",
  "productNameKo": "크런치 아몬드 1kg",
  "productNameEn": null,
  "companyNameKo": "고운식품수입(주)",
  "manufacturerNameKo": null,
  "barcode": "8809876543210",
  "status": "recalled",
  "recallGrade": "Class I (High risk)",
  "recallReasonKo": "금속성 이물 기준 초과",
  "recallReasonEnSummary": "Metal foreign matter detected; exceeds regulatory limits",
  "reportDate": "2026-12-02",
  "expiryDate": "2027-08-19",
  "details": {
    "recallMethodKo": "강제회수",
    "foodCategoryKo": "가공견과류",
    "manufactureDate": "2026-08-20",
    "packagingUnit": "1kg",
    "addressKo": "부산광역시 남구 샘플로 23",
    "registrationNumber": "20200144101"
  },
  "isSample": false,
  "sampleNotice": null,
  "fetchedAt": "2026-12-24T02:10:00.000Z",
  "rawFields": {
    "PRDT_NM": "크런치 아몬드 1kg",
    "CLNT_BSSH_NM": "고운식품수입(주)",
    "MNFT_YMD_RLAT_CONT": "20260820",
    "CIRC_PRD": "20270819",
    "RECL_RESN_CONT": "금속성 이물 기준 초과",
    "RECL_MTH_CONT": "강제회수",
    "PRMT_NO": "20200144101",
    "PRCS_POTM_DTL_ADDR": "부산광역시 남구 샘플로 23",
    "BRCD_NO": "8809876543210",
    "PCKN_UNIT_INFO": "1kg",
    "RECL_COMND_DT": "2026-12-02 00:00:00",
    "RECL_GRAD_CD_NM": "1등급",
    "PRDLST_NM": "가공견과류"
  }
}
```

*(Sample rows are identical in shape, but carry `"isSample": true` and a `sampleNotice`.)*

---

## Recommended Pay-Per-Event pricing

This Actor is built for Apify's **Pay-Per-Event (PPE)** pricing (the Store's standard model since the 2026 rental-model retirement).

- **Primary event — `record-checked`**: suggested **$0.003 per live normalized record** pushed to the dataset.
- The code calls `Actor.charge({ eventName: 'record-checked', count: 1 })` once for every **live** record it pushes, wrapped in a safe try/catch.
- **Sample rows are never charged** (when `sampleMode: true` or no API key is available), and local/off-platform runs never call the charging API.
- Configure it in **Apify Console → your Actor → Monetization → Pricing → Pay per event**: create an event named exactly `record-checked` (title e.g. "Record checked", description "Charged once per live normalized MFDS record pushed to the dataset") and mark it as the **primary event**.
- Optional: keep or adjust the synthetic events `apify-actor-start` (e.g. $0.001) and `apify-default-dataset-item`; if you charge `record-checked` per item, consider removing the dataset-item synthetic event to avoid double-charging.
- Cost example: a single product check across both recall registries (≈10–20 records) ≈ **$0.03–$0.06** of event charges; 1,000 records ≈ **$3.00**. Platform usage is minimal (128–256 MB RAM, seconds per run, no browser).
- As with all Apify PPE Actors, the publisher payout is 80% of event revenue minus platform usage costs; runs by users on Apify's Free plan are excluded from payout.

---

## Free data.go.kr API key

Live queries use the official data.go.kr OpenAPI with **your own free key**. You do not need one to try the Actor (sample mode works without it).

1. Sign up at [data.go.kr](https://www.data.go.kr) (free, no card).
2. Open each dataset page and click **활용신청** (auto-approved for the development account):
   - 기능성화장품 보고품목정보 — [15095680](https://www.data.go.kr/data/15095680/openapi.do)
   - 화장품 회수·판매중지 정보 — [15106958](https://www.data.go.kr/data/15106958/openapi.do)
   - 수입식품 회수판매중지 제품 정보 — [15095378](https://www.data.go.kr/data/15095378/openapi.do)
   - 화장품 원료성분정보 — [15111774](https://www.data.go.kr/data/15111774/openapi.do)
3. Go to **마이페이지 → 인증키** and copy your **일반 인증키 (Decoding)** value.
4. Paste it into the `dataGoKrApiKey` input field (stored encrypted via Apify's secret input) — or set the `DATA_GO_KR_API_KEY` environment variable.

**Encoding note:** the Actor handles `serviceKey` encoding safely. Whether you paste the **Decoding** key (raw, recommended) or the **Encoding** key (already percent-encoded), the key is sent encoded exactly once — no double-encoding errors.

**Publisher tip:** to make the Actor work for Store users without a Korean data.go.kr account, set your key once as a secret Actor environment variable `DATA_GO_KR_API_KEY` (Actor → Settings → Environment variables, mark as secret). It is never written to the dataset, logs or error messages.

**Quota:** a data.go.kr development account allows 10,000 API calls a day. Register an operational usage case (활용사례) for higher traffic. The Actor fetches 100 rows per call, paginates until `maxResultsPerSource` is reached, and retries with backoff on network errors, HTTP 5xx/429 and rate-limit result code 23.

---

## Data sources & verified endpoints

All data comes from the Korea Ministry of Food and Drug Safety (MFDS, 식품의약품안전처) OpenAPI on the Korean Public Data Portal (data.go.kr). Each dataset is free and marked **이용허락범위 제한 없음** (no restriction on use). Operation names, parameter names and response fields below were verified against the dataset pages and their embedded OpenAPI (Swagger) specifications on 2026-12-24.

| Registry | Dataset | Endpoint (GET) | Supported filter parameters |
| --- | --- | --- | --- |
| 기능성화장품 보고품목 — 품목 | [15095680](https://www.data.go.kr/data/15095680/openapi.do) | `https://apis.data.go.kr/1471000/FtnltCosmRptPrdlstInfoService01/getRptPrdlstInq01` | `item_name`, `item_seq`, `cosmetic_report_seq` |
| 기능성화장품 보고품목 — 업체 | [15095680](https://www.data.go.kr/data/15095680/openapi.do) | `https://apis.data.go.kr/1471000/FtnltCosmRptPrdlstInfoService01/getRptEntpInq01` | `entp_name`, `entp_seq`, `bizrno` |
| 화장품 회수·판매중지 정보 | [15106958](https://www.data.go.kr/data/15106958/openapi.do) | `https://apis.data.go.kr/1471000/CsmtcsRtrvlSleStpgeInfo/getCsmtcsRtrvlSleStpgeInfo` | `ITEM_NAME`, `ENTP_NAME`, `DISPS_CONT` |
| 수입식품 회수판매중지 제품 정보 | [15095378](https://www.data.go.kr/data/15095378/openapi.do) | `https://apis.data.go.kr/1471000/IprtFoodReclSaleStopPrdtStusService/getIprtFoodReclSaleStopPrdtStusInq` | `PRDT_NM`, `CLNT_BSSH_NM`, `BRCD_NO` |
| 화장품 원료성분정보 | [15111774](https://www.data.go.kr/data/15111774/openapi.do) | `https://apis.data.go.kr/1471000/CsmtcsIngdCpntInfoService01/getCsmtcsIngdCpntInfoService01` | `INGR_KOR_NAME` |

Common parameters on every call: `serviceKey`, `pageNo`, `numOfRows`, `type=json`.

**Results are fetched live at run time** — nothing is a stale snapshot.

---

## Limitations & honest notes

- **Korean-first registry.** Names are indexed in Korean; an English-only query usually returns nothing. Use the Korean label name (e.g. `선크림`), a fragment, the Korean company name, or a barcode (imported food recalls only).
- **English reason summary is a helper.** `recallReasonEnSummary` comes from a built-in Korean→English keyword dictionary (recall grades, foreign matter, microbial, additives, labelling, etc.). It is not a certified translation — always check `recallReasonKo` / `rawFields`. When no keyword matches it says `"Korean original only — see recallReasonKo"`.
- **"No record" is not a safety verdict.** This Actor only reports what the public registries show. It does not certify that a product is safe, registered, permitted or legal; labels, report documents and the regulator decide. Not legal advice.
- **Barcodes exist only in the imported food recall registry** (`BRCD_NO`, sometimes `미표시`). Korean cosmetics registries do not carry barcodes, so a barcode-only lookup does not search cosmetics recalls.
- **`recalled_notice_closed`** on cosmetic recall rows means the publication window (`OPEN_END_DATE`) has ended — it does not mean the recall was lifted or the product re-approved.
- **Daily quota:** 10,000 calls/day on a data.go.kr development key. If you exceed it (result code 22) the Actor reports a friendly error in `RUN_SUMMARY` and keeps other sources running.
- **Personal data** (contact person, phone numbers) is stripped or masked from every output row.
- **Not affiliated** with MFDS or data.go.kr.

---

## Local development & testing

Requirements: Node.js 20+.

```bash
npm install

npm run check     # node --check syntax validation on all JS files
npm run unit      # 22 unit checks (key encoding, JSON/XML parsing, retries, normalization, PII)
npm run dry-run   # 6 local Actor dry-run scenarios using sample data
npm test          # runs both
```

Run the Actor locally with your own input (sample mode):

```bash
mkdir -p .dry-run-storage/key_value_stores/default
echo '{"mode":"all_recalls","sampleMode":true,"maxResultsPerSource":10}' \
  > .dry-run-storage/key_value_stores/default/INPUT.json

CRAWLEE_STORAGE_DIR="$PWD/.dry-run-storage" CRAWLEE_PURGE_ON_START=false npm start
# dataset items: .dry-run-storage/datasets/default/*.json
# run summary:   .dry-run-storage/key_value_stores/default/RUN_SUMMARY.json
```

### Project structure

```
.actor/
  actor.json            Actor definition (name, title, memory, Dockerfile, schemas)
  input_schema.json     Agent-friendly input schema with defaults and English descriptions
  output_schema.json    Output schema linking the default dataset items (required to publish)
  dataset_schema.json   Output fields + table view for the Apify Output tab
src/
  main.js               Actor entry point: input → tasks → fetch/sample → normalize → push → PPE charge
  mfdsClient.js         data.go.kr client: safe serviceKey encoding, fetch timeout/retry, JSON+XML parsing, pagination
  normalize.js          Unified English schema, grade/reason dictionaries, date/barcode normalization, PII masking
  samples.js            Realistic sample rows shaped like the official responses
test/
  unit.mjs              Unit checks with a local mock HTTP server
  dry-run.mjs           Local Actor dry-runs against sample data
Dockerfile              apify/actor-node:20
```

---

## Source attribution & disclaimer

- **Source:** Ministry of Food and Drug Safety (식품의약품안전처), Republic of Korea — published through the Korean Public Data Portal (data.go.kr), datasets 15095680, 15106958, 15095378 and 15111774. Licensed for use without restriction (이용허락범위 제한 없음).
- **Attribution:** when you publish or share results, cite the MFDS / data.go.kr dataset ID shown in `sourceDatasetId` and `sourceUrl` on each row.
- **Code license:** MIT.
- **Disclaimer:** This Actor is an independent tool and is not affiliated with, endorsed by, or connected to the Ministry of Food and Drug Safety or data.go.kr. Data is provided "as is", without warranty of accuracy, completeness or timeliness. It is a verification aid for research and business diligence — not legal, regulatory or safety advice. Always confirm with official MFDS publications and the physical product label before making business or regulatory decisions.
