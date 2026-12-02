# UK goods vehicle operators: open dataset

`build.mjs` turns the Traffic Commissioners' operator licence register into:

- `operators.csv`: one row per current goods vehicle licence, with normalised company numbers, postcodes, postcode areas, authorised fleet size and fleet band. It optionally includes Companies House status, incorporation date, SIC codes and filing health.
- `summary.json`: headline counts and breakdowns.
- `report.md`: a readable snapshot report with method notes and caveats.

```sh
npm install && npm run build
# Download the CSV for each traffic area from
# https://www.data.gov.uk/dataset/traffic-commissioners-goods-and-public-service-vehicle-operator-licence-records
node dataset/build.mjs --in ./register-csvs --out ./dataset/out --date 2026-12-07
# Optional, slow (about 2 lookups a second), resumable:
COMPANIES_HOUSE_API_KEY=... node dataset/build.mjs --in ./register-csvs --out ./dataset/out --enrich
```

Names of people (transport managers, directors and partners) are never read. Sole traders are flagged with `is_company=false`.

Source data © Crown copyright, Open Government Licence v3.0.
