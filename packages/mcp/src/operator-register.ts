/**
 * The Traffic Commissioners' register of goods and public service vehicle operator licences.
 *
 * Every business in Great Britain that runs goods vehicles over 3.5 tonnes (or vans abroad for
 * hire), and every bus and coach operator, holds an operator licence. The register is published
 * as open data on data.gov.uk, one CSV per traffic area, under the Open Government Licence:
 * https://www.data.gov.uk/dataset/traffic-commissioners-goods-and-public-service-vehicle-operator-licence-records
 *
 * Its most useful column is the number of vehicles each operator is authorised to run: a
 * government-sourced fleet size, which no other free UK dataset has.
 *
 * Kept from each row: the licence, the operator's name, type and company number, addresses,
 * and vehicle and trailer counts. Not kept: the names of directors, partners and transport
 * managers that some versions of the file include. This server has no use for them, and data
 * that is never loaded cannot be misused.
 */
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { findPostcodes, normaliseCompanyNumber, parsePostcode } from "uk-business-validators";
import type { Fetch } from "./http.js";

/** RFC 4180 as Excel and government exports write it: quotes, doubled quotes, CRLF, and a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let index = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

type Field =
  | "licenceNumber" | "licenceType" | "licenceStatus" | "operatorName" | "operatorType"
  | "correspondenceAddress" | "operatingCentreAddress" | "vehiclesAuthorised" | "trailersAuthorised"
  | "vehiclesSpecified" | "companyNumber" | "region" | "grantedOn" | "continuationDate";

/** Header spellings the register has used, compared with case, spaces and punctuation removed. */
const ALIASES: Record<Field, string[]> = {
  licenceNumber: ["licencenumber", "licenceno", "licensenumber", "licenseno", "licno"],
  licenceType: ["licencetype", "licensetype", "typeoflicence"],
  licenceStatus: ["licencestatus", "licensestatus", "status"],
  operatorName: ["operatorname", "operator", "name", "organisationname"],
  operatorType: ["operatortype", "entitytype", "organisationtype"],
  correspondenceAddress: ["correspondenceaddress", "address"],
  operatingCentreAddress: ["ocaddress", "operatingcentreaddress", "operatingcentre"],
  vehiclesAuthorised: ["numberofvehiclesauthorised", "vehiclesauthorised", "totalauthvehicles", "totalauthorisedvehicles"],
  trailersAuthorised: ["numberoftrailersauthorised", "trailersauthorised", "totalauthtrailers", "totalauthorisedtrailers"],
  vehiclesSpecified: ["vehiclesspecified", "numberofvehiclesspecified"],
  companyNumber: ["companyregnumber", "companyregnum", "companyregistrationnumber", "companynumber", "companyno", "regno"],
  region: ["geographicregion", "trafficarea", "region"],
  grantedOn: ["dateofgrant", "grantdate", "granteddate", "dategranted", "licencegrantdate"],
  continuationDate: ["continuationdate", "dateofcontinuation", "expirydate", "reviewdate"],
};

const REQUIRED: Field[] = ["licenceNumber", "operatorName"];

export type HeaderMap = { columns: Partial<Record<Field, number>>; missing: Field[] };

const squash = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

export function mapHeaders(header: readonly string[]): HeaderMap {
  const squashed = header.map(squash);
  const columns: Partial<Record<Field, number>> = {};
  for (const [field, aliases] of Object.entries(ALIASES) as [Field, string[]][]) {
    const index = squashed.findIndex((name) => aliases.includes(name));
    if (index >= 0) columns[field] = index;
  }
  return { columns, missing: REQUIRED.filter((f) => columns[f] === undefined) };
}

export type OperatorLicence = {
  licenceNumber: string;
  category: "goods" | "psv" | "unknown";
  licenceType: string | null;
  status: string | null;
  operatorName: string;
  operatorType: string | null;
  companyNumber: string | null;
  correspondenceAddress: string | null;
  postcode: string | null;
  postcodeArea: string | null;
  /** Postcodes of every operating centre seen for this licence. */
  operatingCentrePostcodes: string[];
  vehiclesAuthorised: number | null;
  trailersAuthorised: number | null;
  vehiclesSpecified: number | null;
  region: string | null;
  grantedOn: string | null;
  continuationDate: string | null;
};

function int(value: string | undefined): number | null {
  const parsed = Number.parseInt((value ?? "").replace(/[^\d]/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The DVSA export writes statuses as codes ("lsts_valid"); older files wrote "Valid". */
function tidyStatus(value: string | undefined): string | null {
  if (!value) return null;
  const word = value.replace(/^lsts_/i, "").replace(/_/g, " ").trim();
  return word ? word[0]!.toUpperCase() + word.slice(1).toLowerCase() : null;
}

function lastPostcode(address: string | null): string | null {
  const all = findPostcodes(address);
  return all[all.length - 1] ?? null;
}

export function interpretRow(row: readonly string[], map: HeaderMap): OperatorLicence | null {
  const get = (field: Field) => {
    const index = map.columns[field];
    const value = index === undefined ? undefined : row[index]?.trim();
    return value ? value : undefined;
  };
  const licenceNumber = get("licenceNumber")?.toUpperCase().replace(/\s+/g, "");
  const operatorName = get("operatorName");
  if (!licenceNumber || !operatorName) return null;
  const correspondence = get("correspondenceAddress") ?? null;
  const centre = get("operatingCentreAddress") ?? null;
  const postcode = lastPostcode(correspondence) ?? lastPostcode(centre);
  const centrePostcode = lastPostcode(centre);
  return {
    licenceNumber,
    category: licenceNumber.startsWith("O") ? "goods" : licenceNumber.startsWith("P") ? "psv" : "unknown",
    licenceType: get("licenceType") ?? null,
    status: tidyStatus(get("licenceStatus")),
    operatorName,
    operatorType: get("operatorType") ?? null,
    companyNumber: normaliseCompanyNumber(get("companyNumber")),
    correspondenceAddress: correspondence,
    postcode,
    postcodeArea: postcode ? (parsePostcode(postcode)?.area ?? null) : null,
    operatingCentrePostcodes: centrePostcode ? [centrePostcode] : [],
    vehiclesAuthorised: int(get("vehiclesAuthorised")),
    trailersAuthorised: int(get("trailersAuthorised")),
    vehiclesSpecified: int(get("vehiclesSpecified")),
    region: get("region") ?? null,
    grantedOn: get("grantedOn") ?? null,
    continuationDate: get("continuationDate") ?? null,
  };
}

export type OperatorSearch = {
  name?: string;
  companyNumber?: string;
  licenceNumber?: string;
  postcodePrefix?: string;
  region?: string;
  category?: "goods" | "psv";
  licenceType?: string;
  status?: string;
  minVehicles?: number;
  maxVehicles?: number;
  companiesOnly?: boolean;
  limit?: number;
  offset?: number;
};

export type FleetBand = "0" | "1" | "2-5" | "6-10" | "11-25" | "26-50" | "51-100" | "101+" | "unknown";

export function fleetBand(vehicles: number | null): FleetBand {
  if (vehicles === null) return "unknown";
  if (vehicles === 0) return "0";
  if (vehicles === 1) return "1";
  if (vehicles <= 5) return "2-5";
  if (vehicles <= 10) return "6-10";
  if (vehicles <= 25) return "11-25";
  if (vehicles <= 50) return "26-50";
  if (vehicles <= 100) return "51-100";
  return "101+";
}

function tally<T>(items: readonly T[], key: (item: T) => string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = key(item) ?? "unknown";
    out[k] = (out[k] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]));
}

export type LoadReport = { source: string; rows: number; licences: number; skipped: number; error?: string };

export class OperatorRegister {
  private licences = new Map<string, OperatorLicence>();
  readonly sources: LoadReport[] = [];

  constructor(private readonly fetchImpl: Fetch = fetch) {}

  get size(): number {
    return this.licences.size;
  }

  /** Add one CSV's worth of rows. Rows for a licence already loaded add operating centres. */
  ingestCsv(text: string, source: string): LoadReport {
    const rows = parseCsv(text);
    const header = rows.shift() ?? [];
    const map = mapHeaders(header);
    if (map.missing.length) {
      const report = { source, rows: rows.length, licences: 0, skipped: rows.length, error: `Missing column(s): ${map.missing.join(", ")}. Is this an operator licence CSV?` };
      this.sources.push(report);
      return report;
    }
    let skipped = 0;
    const seen = new Set<string>();
    for (const row of rows) {
      const record = interpretRow(row, map);
      if (!record) {
        skipped += 1;
        continue;
      }
      seen.add(record.licenceNumber);
      const existing = this.licences.get(record.licenceNumber);
      if (existing) {
        for (const pc of record.operatingCentrePostcodes) {
          if (!existing.operatingCentrePostcodes.includes(pc)) existing.operatingCentrePostcodes.push(pc);
        }
      } else this.licences.set(record.licenceNumber, record);
    }
    const report = { source, rows: rows.length, licences: seen.size, skipped };
    this.sources.push(report);
    return report;
  }

  /** Load from local CSV files, directories of CSVs, or http(s) URLs. */
  async load(locations: readonly string[]): Promise<LoadReport[]> {
    const reports: LoadReport[] = [];
    for (const location of locations) {
      try {
        if (/^https?:\/\//i.test(location)) {
          const response = await this.fetchImpl(location, { signal: AbortSignal.timeout(120_000) });
          if (!response.ok) throw new Error(`download failed with ${response.status}`);
          reports.push(this.ingestCsv(await response.text(), location));
        } else if ((await stat(location)).isDirectory()) {
          const files = (await readdir(location)).filter((f) => f.toLowerCase().endsWith(".csv")).sort();
          for (const file of files) reports.push(this.ingestCsv(await readFile(join(location, file), "utf8"), join(location, file)));
        } else {
          reports.push(this.ingestCsv(await readFile(location, "utf8"), location));
        }
      } catch (error) {
        const report = { source: location, rows: 0, licences: 0, skipped: 0, error: error instanceof Error ? error.message : String(error) };
        this.sources.push(report);
        reports.push(report);
      }
    }
    return reports;
  }

  get(licenceNumber: string): OperatorLicence | null {
    return this.licences.get(licenceNumber.toUpperCase().replace(/\s+/g, "")) ?? null;
  }

  byCompany(companyNumber: string): OperatorLicence[] {
    const number = normaliseCompanyNumber(companyNumber);
    if (!number) return [];
    return [...this.licences.values()].filter((l) => l.companyNumber === number);
  }

  search(query: OperatorSearch): { total: number; results: OperatorLicence[] } {
    const matches = this.match(query);
    matches.sort((a, b) => (b.vehiclesAuthorised ?? -1) - (a.vehiclesAuthorised ?? -1) || a.operatorName.localeCompare(b.operatorName));
    const offset = Math.max(query.offset ?? 0, 0);
    const limit = Math.min(Math.max(query.limit ?? 25, 1), 200);
    return { total: matches.length, results: matches.slice(offset, offset + limit) };
  }

  private match(query: Omit<OperatorSearch, "limit" | "offset">): OperatorLicence[] {
    const name = query.name?.toLowerCase().trim();
    const company = query.companyNumber ? normaliseCompanyNumber(query.companyNumber) : null;
    const prefix = query.postcodePrefix?.toUpperCase().replace(/\s+/g, "");
    const region = query.region?.toLowerCase();
    const type = query.licenceType?.toLowerCase();
    const status = query.status?.toLowerCase();
    return [...this.licences.values()].filter((l) => {
      if (name && !l.operatorName.toLowerCase().includes(name)) return false;
      if (query.companyNumber && l.companyNumber !== company) return false;
      if (query.licenceNumber && l.licenceNumber !== query.licenceNumber.toUpperCase().replace(/\s+/g, "")) return false;
      if (prefix) {
        const codes = [l.postcode, ...l.operatingCentrePostcodes].filter((p): p is string => !!p).map((p) => p.replace(/\s+/g, ""));
        // "LS" must not match "L" postcodes, so an all-letter prefix is matched as a whole area.
        const areaOnly = /^[A-Z]+$/.test(prefix);
        if (!codes.some((c) => (areaOnly ? parsePostcode(c)?.area === prefix : c.startsWith(prefix)))) return false;
      }
      if (region && !(l.region ?? "").toLowerCase().includes(region)) return false;
      if (query.category && l.category !== query.category) return false;
      if (type && !(l.licenceType ?? "").toLowerCase().includes(type)) return false;
      if (status && !(l.status ?? "").toLowerCase().includes(status)) return false;
      if (query.minVehicles !== undefined && (l.vehiclesAuthorised ?? -1) < query.minVehicles) return false;
      if (query.maxVehicles !== undefined && (l.vehiclesAuthorised ?? Infinity) > query.maxVehicles) return false;
      if (query.companiesOnly && !l.companyNumber) return false;
      return true;
    });
  }

  /** Aggregate figures for a filtered slice of the register. */
  stats(query: Omit<OperatorSearch, "limit" | "offset"> = {}) {
    return summarise(this.match(query));
  }
}

/** Aggregate figures for any list of licences. */
export function summarise(items: readonly OperatorLicence[]) {
  const vehicles = items.map((l) => l.vehiclesAuthorised).filter((v): v is number => v !== null).sort((a, b) => a - b);
  return {
    licences: items.length,
    withCompanyNumber: items.filter((l) => l.companyNumber).length,
    distinctCompanies: new Set(items.map((l) => l.companyNumber).filter(Boolean)).size,
    vehiclesAuthorisedTotal: vehicles.reduce((a, b) => a + b, 0),
    vehiclesAuthorisedMedian: vehicles.length ? vehicles[Math.floor((vehicles.length - 1) / 2)]! : null,
    byFleetSize: tally(items, (l) => fleetBand(l.vehiclesAuthorised)),
    byRegion: tally(items, (l) => l.region),
    byLicenceType: tally(items, (l) => l.licenceType),
    byStatus: tally(items, (l) => l.status),
    topPostcodeAreas: Object.fromEntries(Object.entries(tally(items, (l) => l.postcodeArea)).slice(0, 20)),
  };
}
