/**
 * The Companies House public data API.
 *
 * Free for anyone who registers for a REST key at developer.company-information.service.gov.uk.
 * Rate limit: 600 requests per five minutes per key.
 */
import { normaliseCompanyNumber } from "uk-business-validators";
import { type Fetch, UpstreamError, arr, getJson, obj, reasonIn, str } from "./http.js";

const BASE = "https://api.company-information.service.gov.uk";

export type CompanySummary = {
  companyNumber: string;
  name: string;
  status: string | null;
  type: string | null;
  incorporatedOn: string | null;
  dissolvedOn: string | null;
  sicCodes: string[];
  address: string | null;
  postcode: string | null;
};

export type CompanyProfile = CompanySummary & {
  /** Plain-English verdict on whether filings are up to date. */
  filingHealth: "up_to_date" | "accounts_overdue" | "confirmation_overdue" | "both_overdue" | "unknown";
  lastAccountsMadeUpTo: string | null;
  nextAccountsDue: string | null;
  nextConfirmationDue: string | null;
  hasInsolvencyHistory: boolean | null;
  hasCharges: boolean | null;
  jurisdiction: string | null;
  url: string;
};

export type Officer = {
  name: string;
  role: string | null;
  appointedOn: string | null;
  resignedOn: string | null;
  occupation: string | null;
  nationality: string | null;
  countryOfResidence: string | null;
};

export type AdvancedSearch = {
  sicCodes?: string[];
  location?: string;
  companyStatus?: string;
  incorporatedFrom?: string;
  incorporatedTo?: string;
  size?: number;
  startIndex?: number;
};

function addressLine(raw: unknown): { address: string | null; postcode: string | null } {
  const a = obj(raw);
  const parts = [a.premises, a.address_line_1, a.address_line_2, a.locality, a.region, a.postal_code]
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.trim());
  return { address: parts.length ? parts.join(", ") : null, postcode: str(a.postal_code) };
}

function summary(item: Record<string, unknown>): CompanySummary | null {
  const companyNumber = str(item.company_number);
  const name = str(item.company_name) ?? str(item.title);
  if (!companyNumber || !name) return null;
  const { address, postcode } = addressLine(item.registered_office_address ?? item.address);
  return {
    companyNumber,
    name,
    status: str(item.company_status),
    type: str(item.company_type),
    incorporatedOn: str(item.date_of_creation),
    dissolvedOn: str(item.date_of_cessation),
    sicCodes: Array.isArray(item.sic_codes) ? item.sic_codes.filter((c): c is string => typeof c === "string") : [],
    address,
    postcode,
  };
}

export class CompaniesHouse {
  constructor(
    private readonly apiKey: string | undefined,
    private readonly fetchImpl: Fetch = fetch
  ) {}

  get configured(): boolean {
    return !!this.apiKey;
  }

  private async get(path: string): Promise<Record<string, unknown>> {
    if (!this.apiKey) {
      throw new UpstreamError(
        "No Companies House key. Register a free REST key at https://developer.company-information.service.gov.uk and set COMPANIES_HOUSE_API_KEY."
      );
    }
    const { status, body } = await getJson(this.fetchImpl, `${BASE}${path}`, {
      service: "Companies House",
      headers: {
        // The key is the username and the password is empty.
        Authorization: `Basic ${Buffer.from(`${this.apiKey}:`).toString("base64")}`,
        Accept: "application/json",
      },
    });
    if (status === 401 || status === 403) {
      throw new UpstreamError(`Companies House rejected the key${reasonIn(body)}. Use a REST key from an application set to Live.`, status);
    }
    if (status === 404) throw new UpstreamError("Companies House has no record of that.", 404);
    if (status === 429) throw new UpstreamError("Companies House rate limit reached (600 requests per 5 minutes). Wait a minute.", 429);
    if (status < 200 || status >= 300) throw new UpstreamError(`Companies House answered ${status}${reasonIn(body)}.`, status);
    return obj(body);
  }

  /** Search by name (or number). */
  async search(query: string, limit = 20): Promise<{ total: number; results: CompanySummary[] }> {
    const params = new URLSearchParams({ q: query, items_per_page: String(Math.min(Math.max(limit, 1), 100)) });
    const body = await this.get(`/search/companies?${params}`);
    // Name-search items carry `title` and `address` where profiles carry `company_name` and
    // `registered_office_address`; summary() reads either.
    const results = arr(body.items).map(summary).filter((s): s is CompanySummary => s !== null);
    return { total: typeof body.total_results === "number" ? body.total_results : results.length, results };
  }

  /** Filtered search: by SIC code, location, status and incorporation date. */
  async advancedSearch(query: AdvancedSearch): Promise<{ total: number; results: CompanySummary[] }> {
    const params = new URLSearchParams();
    for (const code of query.sicCodes ?? []) params.append("sic_codes", code);
    params.append("company_status", query.companyStatus ?? "active");
    if (query.location) params.append("location", query.location);
    if (query.incorporatedFrom) params.append("incorporated_from", query.incorporatedFrom);
    if (query.incorporatedTo) params.append("incorporated_to", query.incorporatedTo);
    params.append("size", String(Math.min(Math.max(query.size ?? 50, 1), 500)));
    params.append("start_index", String(Math.max(query.startIndex ?? 0, 0)));
    const body = await this.get(`/advanced-search/companies?${params}`);
    const results = arr(body.items).map(summary).filter((s): s is CompanySummary => s !== null);
    return { total: typeof body.hits === "number" ? body.hits : results.length, results };
  }

  async profile(companyNumber: string): Promise<CompanyProfile> {
    const number = normaliseCompanyNumber(companyNumber);
    if (!number) throw new UpstreamError(`"${companyNumber}" is not a valid Companies House number.`);
    const body = await this.get(`/company/${number}`);
    const base = summary(body);
    if (!base) throw new UpstreamError("Companies House returned a profile without a name or number.");
    const accounts = obj(body.accounts);
    const next = obj(accounts.next_accounts);
    const statement = obj(body.confirmation_statement);
    const accountsOverdue = typeof next.overdue === "boolean" ? next.overdue : typeof accounts.overdue === "boolean" ? accounts.overdue : null;
    const confirmationOverdue = typeof statement.overdue === "boolean" ? statement.overdue : null;
    const filingHealth =
      accountsOverdue === null && confirmationOverdue === null
        ? "unknown"
        : accountsOverdue && confirmationOverdue
          ? "both_overdue"
          : accountsOverdue
            ? "accounts_overdue"
            : confirmationOverdue
              ? "confirmation_overdue"
              : "up_to_date";
    return {
      ...base,
      filingHealth,
      lastAccountsMadeUpTo: str(obj(accounts.last_accounts).made_up_to),
      nextAccountsDue: str(next.due_on) ?? str(accounts.next_due),
      nextConfirmationDue: str(statement.next_due),
      hasInsolvencyHistory: typeof body.has_insolvency_history === "boolean" ? body.has_insolvency_history : null,
      hasCharges: typeof body.has_charges === "boolean" ? body.has_charges : null,
      jurisdiction: str(body.jurisdiction),
      url: `https://find-and-update.company-information.service.gov.uk/company/${number}`,
    };
  }

  /**
   * Officers of a company. Current officers only unless includeResigned is set.
   * Dates of birth and home addresses are deliberately not returned.
   */
  async officers(companyNumber: string, includeResigned = false): Promise<Officer[]> {
    const number = normaliseCompanyNumber(companyNumber);
    if (!number) throw new UpstreamError(`"${companyNumber}" is not a valid Companies House number.`);
    const body = await this.get(`/company/${number}/officers?items_per_page=100`);
    return arr(body.items)
      .map((item) => ({
        name: str(item.name) ?? "",
        role: str(item.officer_role),
        appointedOn: str(item.appointed_on),
        resignedOn: str(item.resigned_on),
        occupation: str(item.occupation),
        nationality: str(item.nationality),
        countryOfResidence: str(item.country_of_residence),
      }))
      .filter((o) => o.name && (includeResigned || !o.resignedOn));
  }
}
