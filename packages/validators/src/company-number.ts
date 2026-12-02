/**
 * Companies House registration numbers: normalise, validate and explain the prefix.
 *
 * Other registers often drop leading zeros ("4766814" for "04766814") or add spaces
 * ("SC 123456"). Joining two datasets on anything but the normalised form silently matches
 * nothing, so normalise first.
 */

export type Jurisdiction = "England and Wales" | "Scotland" | "Northern Ireland" | "United Kingdom" | "Overseas";

export type CompanyNumberInfo = {
  /** Always 8 characters, e.g. "04766814" or "SC012345". */
  number: string;
  /** The two-letter prefix, or null for a plain England and Wales company. */
  prefix: string | null;
  entityType: string;
  jurisdiction: Jurisdiction;
};

const PREFIXES: Readonly<Record<string, { entityType: string; jurisdiction: Jurisdiction }>> = {
  SC: { entityType: "Company", jurisdiction: "Scotland" },
  NI: { entityType: "Company", jurisdiction: "Northern Ireland" },
  R0: { entityType: "Company (registered before 1922)", jurisdiction: "Northern Ireland" },
  OC: { entityType: "Limited liability partnership", jurisdiction: "England and Wales" },
  SO: { entityType: "Limited liability partnership", jurisdiction: "Scotland" },
  NC: { entityType: "Limited liability partnership", jurisdiction: "Northern Ireland" },
  LP: { entityType: "Limited partnership", jurisdiction: "England and Wales" },
  SL: { entityType: "Limited partnership", jurisdiction: "Scotland" },
  NL: { entityType: "Limited partnership", jurisdiction: "Northern Ireland" },
  FC: { entityType: "Overseas company", jurisdiction: "Overseas" },
  SF: { entityType: "Overseas company (Scottish branch)", jurisdiction: "Overseas" },
  NF: { entityType: "Overseas company (Northern Ireland branch)", jurisdiction: "Overseas" },
  GE: { entityType: "European economic interest grouping", jurisdiction: "England and Wales" },
  SG: { entityType: "European economic interest grouping", jurisdiction: "Scotland" },
  IP: { entityType: "Industrial and provident society", jurisdiction: "England and Wales" },
  SP: { entityType: "Industrial and provident society", jurisdiction: "Scotland" },
  NP: { entityType: "Industrial and provident society", jurisdiction: "Northern Ireland" },
  RC: { entityType: "Royal charter company", jurisdiction: "England and Wales" },
  SR: { entityType: "Royal charter company", jurisdiction: "Scotland" },
  NR: { entityType: "Royal charter company", jurisdiction: "Northern Ireland" },
  CE: { entityType: "Charitable incorporated organisation", jurisdiction: "England and Wales" },
  CS: { entityType: "Charitable incorporated organisation", jurisdiction: "Scotland" },
  SE: { entityType: "European public limited-liability company (SE)", jurisdiction: "United Kingdom" },
  AC: { entityType: "Assurance company", jurisdiction: "England and Wales" },
  ZC: { entityType: "Unregistered company", jurisdiction: "England and Wales" },
  IC: { entityType: "Investment company with variable capital", jurisdiction: "England and Wales" },
  SI: { entityType: "Investment company with variable capital", jurisdiction: "Scotland" },
};

/**
 * "4766814" → "04766814", "sc 12345" → "SC012345". Null when it cannot be a company number.
 */
export function normaliseCompanyNumber(raw: string | null | undefined): string | null {
  const value = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!value) return null;
  if (/^\d{1,8}$/.test(value)) {
    if (/^0+$/.test(value)) return null;
    return value.padStart(8, "0");
  }
  const prefixed = value.match(/^([A-Z][A-Z0-9])(\d{1,6})$/);
  if (prefixed && prefixed[1]! in PREFIXES) return `${prefixed[1]}${prefixed[2]!.padStart(6, "0")}`;
  return null;
}

/** Normalise and describe a company number, or null if it is not one. */
export function parseCompanyNumber(raw: string | null | undefined): CompanyNumberInfo | null {
  const number = normaliseCompanyNumber(raw);
  if (!number) return null;
  if (/^\d{8}$/.test(number)) {
    return { number, prefix: null, entityType: "Company", jurisdiction: "England and Wales" };
  }
  const prefix = number.slice(0, 2);
  const info = PREFIXES[prefix]!;
  return { number, prefix, ...info };
}

export function isValidCompanyNumber(raw: string | null | undefined): boolean {
  return normaliseCompanyNumber(raw) !== null;
}
