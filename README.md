# K-Beauty Recall Checker (Korea MFDS)

Check whether a Korean cosmetic has a **recall or sales-stop record** at the **Ministry of Food and Drug Safety (MFDS, 식약처)**, Korea's cosmetics regulator. Type a product or brand in **English or Korean** and get clean JSON with English field names, straight from the official public registries.

- **No Korean account or API key needed.** Results are fetched live from the official registries.
- **English search.** Common product words and about 100 K-beauty brand names are converted to Korean for you.
- **A clear answer for every term.** Each search ends in its own result row, such as `records_found` or `no_record_found`. A failed lookup is never reported as "no record".
- **Korean originals kept.** The full Korean recall reason and source fields come with every record.

## Who uses it

- **Amazon, Shopee, TikTok Shop and Shopify sellers** screening K-beauty products before listing them
- **Importers and distributors** checking a supplier's recall history
- **Compliance and QA teams** keeping a dated record of each check
- **Data teams** running a weekly watchlist through the Apify API, Make, Zapier or n8n

## Quick start

1. Click **Try for free**.
2. Enter one product, brand or company per line, for example `sunscreen` or `선크림`.
3. Press **Start** and open the **Output** tab.

For the most precise check, use the Korean product name printed on the label.

## What you get

Every search term produces one `check_result` row:

```json
{
  "query": "lip balm",
  "recordType": "check_result",
  "status": "no_record_found",
  "matchCount": 0,
  "searchedTermsKo": ["립밤", "립 밤"],
  "registriesChecked": ["MFDS Cosmetics Recall & Sales Stop (화장품 회수·판매중지 정보)"],
  "checkNote": "No matching record in the registries checked. This is not a safety verdict.",
  "fetchedAt": "2026-12-24T14:00:00.000Z"
}
```

Every matching record is its own row. This example is fictional:

```json
{
  "query": "serum",
  "recordType": "cosmetic_recall",
  "productNameKo": "글로우랩 브라이트닝 세럼",
  "companyNameKo": "글로우랩코스메틱(주)",
  "status": "recalled",
  "recallReasonKo": "제조번호 GL26A01 제품에서 기준치를 초과하는 금속성 이물이 검출되어 판매중지 및 회수 조치",
  "recallReasonEnSummary": "Metal foreign matter detected; exceeds regulatory limits; recall or sales-stop order; specific lot numbers",
  "reportDate": "2026-03-15",
  "expiryDate": "2028-02-28",
  "details": { "manufactureNo": "GL26A01", "packagingUnit": "30ml" }
}
```

### Check statuses

| Status | Meaning | Charged as a check |
| --- | --- | --- |
| `records_found` | Matching records are in the dataset | Yes |
| `no_record_found` | Every registry answered and nothing matched | Yes |
| `not_checked` | The English term could not be converted to Korean, or the filter is not available in this mode | No |
| `not_fully_checked` | Only part of the registry could be scanned for this term | No |
| `check_failed` | A registry did not answer | No |

Current prices are on the **Pricing** tab. Sample rows are free.

### Main record fields

| Field | Description |
| --- | --- |
| `productNameKo`, `companyNameKo` | Product and company as registered in Korean |
| `status` | `recalled`, or `recalled_notice_closed` when the public notice period has ended |
| `recallReasonKo` | Official recall reason in Korean |
| `recallReasonEnSummary` | Short English keyword summary. A helper, not a certified translation |
| `recallGrade` | Class I to IV, when the registry gives a grade |
| `reportDate`, `expiryDate` | Dates as `YYYY-MM-DD` |
| `details` | Lot numbers, manufacture date, pack size and other source-specific fields |
| `rawFields` | The original registry row, with contact names and phone numbers removed |

## Input

| Field | Default | What it does |
| --- | --- | --- |
| `queries` | empty | Products, brands or companies, in English or Korean. Leave empty to list the latest records |
| `mode` | `cosmetic_recalls` | Which registry to check (see below) |
| `companyName` | empty | Checks a whole company, or narrows product searches |
| `barcode` | empty | EAN/UPC. Works only for foods imported into Korea |
| `maxResultsPerSource` | `50` | Maximum records per registry for each search term |
| `sampleMode` | `false` | Returns fictional sample rows for testing an integration |
| `dataGoKrApiKey` | empty | Optional. Your own data.go.kr key, if you want to use your own quota |

```json
{ "queries": ["sunscreen", "vitamin c serum", "선크림"] }
```

### Registries

| `mode` | Official registry | Dataset |
| --- | --- | --- |
| `cosmetic_recalls` | Cosmetic recalls and sales stops (화장품 회수·판매중지 정보) | [15106958](https://www.data.go.kr/data/15106958/openapi.do) |
| `functional_cosmetics` | Functional cosmetics filings: sunscreen, whitening, anti-wrinkle (기능성화장품 보고품목정보) | [15095680](https://www.data.go.kr/data/15095680/openapi.do) |
| `cosmetic_ingredients` | Korean and English ingredient names and CAS numbers (화장품 원료성분정보) | [15111774](https://www.data.go.kr/data/15111774/openapi.do) |
| `imported_food_recalls` | Recalls of foods imported into Korea (수입식품 회수판매중지 제품 정보) | [15095378](https://www.data.go.kr/data/15095378/openapi.do) |
| `all_recalls` | Cosmetic recalls + foods imported into Korea | both |

## How English search works

The registries are indexed in Korean. The Actor converts known English words to the Korean spellings used on labels, then searches each spelling. `searchedTermsKo` shows exactly what was searched.

- **Product words**, such as `sunscreen`, `lip tint` or `cleansing foam`
- **Combinations**, such as `vitamin c serum`. Every word must match
- **Brand names.** A brand search lists every record of that brand, so nothing is hidden by a different product name

If a term cannot be converted completely, the row says `not_checked` and suggests Korean words to try.

## Limits

- **"No record" is not a safety verdict.** It means the registries showed no match for the terms searched.
- **Food made in Korea is not covered.** The food registry lists foods imported into Korea only.
- **Matching is by name.** Compare the company and lot numbers with your product before you act on a result.
- **Ingredient lookups** with an English name outside the built-in list scan part of the registry. The result says `not_fully_checked` when nothing was found that way.

## FAQ

**Is this an official MFDS service?**
No. It is an independent tool that reads official public data. It is not affiliated with or endorsed by MFDS or data.go.kr.

**How current is the data?**
Each run queries the registries live. Nothing is cached.

**Can I run it on a schedule?**
Yes. Create a Task with your product list and add a Schedule. Each run leaves a dated result for every product.

**Can I use the data commercially?**
The source datasets are published on data.go.kr without usage restrictions. Please cite the dataset shown in `sourceUrl`.

## Source and disclaimer

Source: Ministry of Food and Drug Safety (식품의약품안전처), Republic of Korea, through the Korean Public Data Portal (data.go.kr), datasets 15106958, 15095680, 15111774 and 15095378.

Data is provided as is, without warranty of accuracy, completeness or timeliness. This is a research aid, not legal, regulatory or safety advice. Confirm important decisions with official MFDS publications and the product label.
