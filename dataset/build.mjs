#!/usr/bin/env node
/**
 * Build the open UK goods vehicle operator dataset and its summary report from the
 * Traffic Commissioners' register CSVs.
 *
 *   npm run build
 *   node dataset/build.mjs --in ./register-csvs --out ./dataset/out [--enrich] [--date 2026-12-07]
 *
 * --in      Folder of register CSVs (one per traffic area, from data.gov.uk), or files/URLs,
 *           comma-separated.
 * --out     Output folder. Writes operators.csv, summary.json and report.md.
 * --enrich  Add Companies House status, incorporation date, SIC codes and filing health for every
 *           company. Needs COMPANIES_HOUSE_API_KEY. Paced at 2 requests a second to stay under
 *           the 600-per-5-minutes limit, and cached in <out>/.ch-cache.json so a rerun resumes.
 * --date    The register snapshot date to print in the report (defaults to today).
 *
 * The output keeps businesses only. Names of transport managers, directors and partners are
 * never read. Sole traders appear under their trading name because the register publishes them
 * that way, but they are flagged, so anyone using the data for marketing can exclude them.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CompaniesHouse } from "../packages/mcp/dist/companies-house.js";
import { OperatorRegister, fleetBand, summarise } from "../packages/mcp/dist/operator-register.js";
import { POSTCODE_AREAS } from "../packages/validators/dist/index.js";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (arg.startsWith("--")) acc.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
    return acc;
  }, [])
);
if (!args.in || !args.out) {
  console.error("Usage: node dataset/build.mjs --in <folder|files|urls> --out <folder> [--enrich] [--date YYYY-MM-DD]");
  process.exit(1);
}
const snapshot = typeof args.date === "string" ? args.date : new Date().toISOString().slice(0, 10);

// ---- Load -----------------------------------------------------------------------------------
const register = new OperatorRegister();
const reports = await register.load(String(args.in).split(",").map((s) => s.trim()));
for (const r of reports) console.error(r.error ? `! ${r.source}: ${r.error}` : `  ${r.source}: ${r.licences} licences from ${r.rows} rows`);
const all = register.search({ limit: 200 }).total ? collect() : [];
function collect() {
  const out = [];
  for (let offset = 0; ; offset += 200) {
    const page = register.search({ limit: 200, offset });
    out.push(...page.results);
    if (out.length >= page.total) return out;
  }
}
if (!all.length) {
  console.error("No licences loaded.");
  process.exit(1);
}

const isValid = (l) => /valid|curtail/i.test(l.status ?? "") && !/in ?valid/i.test(l.status ?? "");
const isStandard = (l) => /standard/i.test(l.licenceType ?? "");
const goods = all.filter((l) => l.category === "goods" && isValid(l));
const forHire = goods.filter(isStandard);

// ---- Optional Companies House enrichment ---------------------------------------------------
const enrichment = new Map();
if (args.enrich) {
  const ch = new CompaniesHouse(process.env.COMPANIES_HOUSE_API_KEY);
  if (!ch.configured) {
    console.error("--enrich needs COMPANIES_HOUSE_API_KEY.");
    process.exit(1);
  }
  await mkdir(String(args.out), { recursive: true });
  const cachePath = join(String(args.out), ".ch-cache.json");
  const cache = JSON.parse(await readFile(cachePath, "utf8").catch(() => "{}"));
  const numbers = [...new Set(goods.map((l) => l.companyNumber).filter(Boolean))];
  let done = 0;
  for (const number of numbers) {
    if (!cache[number]) {
      try {
        const p = await ch.profile(number);
        cache[number] = { status: p.status, incorporatedOn: p.incorporatedOn, sicCodes: p.sicCodes, filingHealth: p.filingHealth };
      } catch (error) {
        if (error?.status === 429) {
          await new Promise((r) => setTimeout(r, 60_000));
          continue;
        }
        cache[number] = { error: error?.status === 404 ? "not_found" : "lookup_failed" };
      }
      await new Promise((r) => setTimeout(r, 500));
      if (++done % 100 === 0) {
        await writeFile(cachePath, JSON.stringify(cache));
        console.error(`  enriched ${done} of ${numbers.length}`);
      }
    }
    enrichment.set(number, cache[number]);
  }
  await writeFile(cachePath, JSON.stringify(cache));
}

// ---- operators.csv -------------------------------------------------------------------------
const cell = (v) => {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join(" ") : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const columns = [
  "licence_number", "licence_type", "status", "operator_name", "operator_type", "company_number", "is_company",
  "postcode", "postcode_area", "operating_centre_postcodes", "vehicles_authorised", "trailers_authorised",
  "fleet_band", "traffic_area",
  ...(args.enrich ? ["ch_status", "ch_incorporated_on", "ch_sic_codes", "ch_filing_health"] : []),
];
const lines = [columns.join(",")];
for (const l of goods) {
  const e = l.companyNumber ? enrichment.get(l.companyNumber) ?? {} : {};
  lines.push([
    l.licenceNumber, l.licenceType, l.status, l.operatorName, l.operatorType, l.companyNumber, !!l.companyNumber,
    l.postcode, l.postcodeArea, l.operatingCentrePostcodes, l.vehiclesAuthorised, l.trailersAuthorised,
    fleetBand(l.vehiclesAuthorised), l.region,
    ...(args.enrich ? [e.status, e.incorporatedOn, e.sicCodes, e.filingHealth] : []),
  ].map(cell).join(","));
}

// ---- summary -------------------------------------------------------------------------------
const goodsStats = summarise(goods);
const standardStats = summarise(forHire);
const small = forHire.filter((l) => (l.vehiclesAuthorised ?? 0) >= 1 && (l.vehiclesAuthorised ?? 0) <= 10).length;
const share = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

const yearOf = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);
const incorporatedByYear = {};
if (args.enrich) {
  for (const l of forHire) {
    const y = yearOf(enrichment.get(l.companyNumber)?.incorporatedOn);
    if (y) incorporatedByYear[y] = (incorporatedByYear[y] ?? 0) + 1;
  }
}
const overdue = args.enrich
  ? forHire.filter((l) => /overdue/.test(enrichment.get(l.companyNumber)?.filingHealth ?? "")).length
  : null;

const summary = {
  snapshot,
  sources: register.sources,
  validGoodsLicences: goods.length,
  standardGoodsLicences: forHire.length,
  standardWith1to10Vehicles: small,
  standardWith1to10VehiclesPct: share(small, forHire.length),
  goods: goodsStats,
  standard: standardStats,
  ...(args.enrich ? { incorporatedByYear, standardWithOverdueFilings: overdue } : {}),
};

// ---- report.md -----------------------------------------------------------------------------
const table = (obj, label, total, limit = 30) =>
  [`| ${label} | Licences | Share |`, "| --- | ---: | ---: |",
   ...Object.entries(obj).slice(0, limit).map(([k, v]) => `| ${k === "unknown" ? "Not stated" : k} | ${v.toLocaleString("en-GB")} | ${share(v, total)}% |`)].join("\n");
const areaTable = Object.fromEntries(Object.entries(standardStats.topPostcodeAreas).map(([k, v]) => [`${k} (${POSTCODE_AREAS[k] ?? "?"})`, v]));
const bandOrder = ["1", "2-5", "6-10", "11-25", "26-50", "51-100", "101+", "0", "unknown"];
const bands = Object.fromEntries(bandOrder.filter((b) => standardStats.byFleetSize[b]).map((b) => [b === "0" ? "0 (no vehicles authorised)" : `${b} vehicles`, standardStats.byFleetSize[b]]));

const report = `# UK goods vehicle operators for hire: register snapshot ${snapshot}

Built from the Traffic Commissioners' operator licence register (Open Government Licence v3.0) with [uk-business-mcp](https://github.com/muhammadmateen1996/uk-business-mcp). All numbers are counts of licences. A business with licences in several traffic areas is counted once per licence.

## Headline figures

- **${goods.length.toLocaleString("en-GB")}** valid goods vehicle operator licences in Great Britain.
- **${forHire.length.toLocaleString("en-GB")}** of them are *standard* licences, which allow carrying other people's goods for hire. Hauliers and couriers need this type.
- **${share(small, forHire.length)}%** of standard licences authorise between 1 and 10 vehicles, which makes them small firms.
- The median standard licence authorises **${standardStats.vehiclesAuthorisedMedian ?? "n/a"}** vehicles. In total, standard licences authorise **${standardStats.vehiclesAuthorisedTotal.toLocaleString("en-GB")}** vehicles.
${args.enrich ? `- **${share(overdue, forHire.length)}%** of standard-licence companies are behind on their Companies House filings.\n` : ""}
## Fleet size (standard licences)

${table(bands, "Vehicles authorised", forHire.length)}

## By traffic area (standard licences)

${table(standardStats.byRegion, "Traffic area", forHire.length)}

## Top postcode areas (standard licences)

${table(areaTable, "Postcode area", forHire.length, 20)}

## Licence types (all valid goods licences)

${table(goodsStats.byLicenceType, "Licence type", goods.length)}
${args.enrich ? `\n## Standard-licence companies by year incorporated\n\n${table(Object.fromEntries(Object.entries(incorporatedByYear).sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 15)), "Year", forHire.length, 15)}\n` : ""}
## Method and caveats

- Only licences with a current status (valid or curtailed) are counted.
- The register covers goods vehicles over 3.5 tonnes, and vans used for hire abroad. A courier that only runs vans under 3.5 tonnes inside Great Britain needs no licence and is not in this data. The smallest same-day courier firms are under-counted for this reason.
- "Vehicles authorised" is the maximum a licence allows. It is not the number of vehicles actually running.
- Northern Ireland licenses operators separately and is not included.
- Names of transport managers, directors and partners were never read. Sole traders appear under their trading names as published, and are flagged with is_company=false.

Data: operators.csv (one row per licence). Summary figures: summary.json.
`;

await mkdir(String(args.out), { recursive: true });
await writeFile(join(String(args.out), "operators.csv"), lines.join("\n") + "\n");
await writeFile(join(String(args.out), "summary.json"), JSON.stringify(summary, null, 2) + "\n");
await writeFile(join(String(args.out), "report.md"), report);
console.error(`Wrote ${goods.length} licences to ${args.out}`);
