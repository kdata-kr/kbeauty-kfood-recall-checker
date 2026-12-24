# Development notes

These notes are for the maintainer. The README is the public Apify Store page.

## Test

```bash
npm install
npm test
```

| Script | What it covers |
| --- | --- |
| `npm run check` | Syntax of every JS file |
| `npm run unit` | API client, normalization, English-to-Korean conversion, check outcomes, charging rules |
| `npm run dry-run` | The whole Actor on sample data |
| `npm run live-mock` | The whole Actor on the live path against a local mock of data.go.kr, and the pay-per-event charges against a local mock of the Apify API |

## Structure

| File | Purpose |
| --- | --- |
| `src/main.js` | Input, checks, output rows, charges |
| `src/checks.js` | Plans lookups and decides how each check ended |
| `src/koreanTerms.js` | English-to-Korean dictionary (brands, product words, ingredients, foods) |
| `src/mfdsClient.js` | data.go.kr client: key encoding, retries, JSON and XML parsing, paging |
| `src/normalize.js` | Shared output schema, recall reason summary, removal of personal data |
| `src/samples.js` | Fictional sample rows |

To add a brand or product word, add one line to `src/koreanTerms.js`. Add only spellings that appear on Korean labels.

## Configuration

- `DATA_GO_KR_API_KEY`: secret Actor environment variable. Without it the Actor returns sample rows.
- Every push to the default branch rebuilds the Actor on Apify.

## Pay-per-event charges

| Event | Charged |
| --- | --- |
| `record-checked` | Once per live record returned |
| `product-checked` | Once per completed check, including `no_record_found` |

Each event is charged only while it exists in the Actor's pricing, so the code works before and after a price change. Sample rows, failed checks, partial scans and unconverted terms are never charged as a check.
