import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  parseCompanyNumber,
  parseOperatorLicence,
  parsePostcode,
  validateVat,
} from "uk-business-validators";
import { CompaniesHouse } from "./companies-house.js";
import { HmrcVat } from "./hmrc-vat.js";
import type { Fetch } from "./http.js";
import { OperatorRegister } from "./operator-register.js";
import { Postcodes, distanceKm } from "./postcodes.js";

export const VERSION = "0.1.0";

export type ServerOptions = {
  companiesHouseKey?: string;
  hmrcClientId?: string;
  hmrcClientSecret?: string;
  hmrcEnvironment?: string;
  /** CSV files, folders of CSVs, or URLs of the operator licence register to load at start. */
  operatorRegister?: string[];
  fetch?: Fetch;
};

export function optionsFromEnv(env: NodeJS.ProcessEnv = process.env): ServerOptions {
  return {
    companiesHouseKey: env.COMPANIES_HOUSE_API_KEY?.trim() || undefined,
    hmrcClientId: env.HMRC_CLIENT_ID?.trim() || undefined,
    hmrcClientSecret: env.HMRC_CLIENT_SECRET?.trim() || undefined,
    hmrcEnvironment: env.HMRC_ENVIRONMENT?.trim() || undefined,
    operatorRegister: (env.UK_OPERATOR_REGISTER ?? "")
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (data: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });

async function run(fn: () => Promise<unknown> | unknown): Promise<Result> {
  try {
    return ok(await fn());
  } catch (error) {
    return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
  }
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;

export function createServer(options: ServerOptions = {}) {
  const fetchImpl = options.fetch ?? fetch;
  const ch = new CompaniesHouse(options.companiesHouseKey, fetchImpl);
  const postcodes = new Postcodes(fetchImpl);
  const vat = new HmrcVat(options.hmrcClientId, options.hmrcClientSecret, options.hmrcEnvironment, fetchImpl);
  const register = new OperatorRegister(fetchImpl);
  const ready = options.operatorRegister?.length ? register.load(options.operatorRegister) : Promise.resolve([]);

  const server = new McpServer({ name: "uk-business-mcp", version: VERSION });

  // ---- Offline -----------------------------------------------------------------------------

  server.registerTool(
    "validate_uk_identifier",
    {
      title: "Validate a UK business identifier",
      description:
        "Check and normalise a UK postcode, VAT number, Companies House number or operator licence number without any network call. Say which kind, or use 'auto' to try each.",
      inputSchema: {
        value: z.string().describe("The identifier as written, e.g. 'sw1a1aa', 'GB 220 4302 31', '4766814', 'OK1234567'"),
        kind: z.enum(["auto", "postcode", "vat", "company_number", "operator_licence"]).default("auto"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ value, kind }) =>
      run(() => {
        const out: Record<string, unknown> = {};
        if (kind === "auto" || kind === "postcode") out.postcode = parsePostcode(value) ?? { valid: false };
        if (kind === "auto" || kind === "vat") out.vat = validateVat(value);
        if (kind === "auto" || kind === "company_number") out.companyNumber = parseCompanyNumber(value) ?? { valid: false };
        if (kind === "auto" || kind === "operator_licence") out.operatorLicence = parseOperatorLicence(value) ?? { valid: false };
        return out;
      })
  );

  // ---- Companies House ----------------------------------------------------------------------

  server.registerTool(
    "search_companies",
    {
      title: "Search Companies House by name",
      description: "Find UK companies by name or number on the Companies House register. Needs COMPANIES_HOUSE_API_KEY.",
      inputSchema: {
        query: z.string().min(1),
        limit: z.number().int().min(1).max(100).default(20),
      },
      annotations: READ_ONLY,
    },
    async ({ query, limit }) => run(() => ch.search(query, limit))
  );

  server.registerTool(
    "find_companies",
    {
      title: "Find companies by trade, place and age",
      description:
        "Filtered Companies House search: SIC codes (e.g. 53202 for courier activities, 49410 for road haulage), a town or county, company status and incorporation date range. Returns the total match count and a page of results.",
      inputSchema: {
        sicCodes: z.array(z.string().regex(/^\d{5}$/)).default([]).describe("Five-digit SIC 2007 codes"),
        location: z.string().optional().describe("Town, city or county in the registered office address"),
        companyStatus: z.string().default("active"),
        incorporatedFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        incorporatedTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        size: z.number().int().min(1).max(500).default(50),
        startIndex: z.number().int().min(0).default(0),
      },
      annotations: READ_ONLY,
    },
    async (args) => run(() => ch.advancedSearch(args))
  );

  server.registerTool(
    "get_company",
    {
      title: "Company profile and filing health",
      description:
        "One company's profile from Companies House: status, age, SIC codes, registered office, and whether its accounts and confirmation statement are overdue. Adds any operator licences the company holds when the register is loaded.",
      inputSchema: { companyNumber: z.string().describe("e.g. '04766814', '4766814' or 'SC012345'") },
      annotations: READ_ONLY,
    },
    async ({ companyNumber }) =>
      run(async () => {
        const profile = await ch.profile(companyNumber);
        await ready;
        const licences = register.size ? register.byCompany(companyNumber) : undefined;
        return licences ? { ...profile, operatorLicences: licences } : profile;
      })
  );

  server.registerTool(
    "get_company_officers",
    {
      title: "Company officers",
      description:
        "Directors and secretaries of a company from Companies House, current only by default. Dates of birth and home addresses are never returned.",
      inputSchema: { companyNumber: z.string(), includeResigned: z.boolean().default(false) },
      annotations: READ_ONLY,
    },
    async ({ companyNumber, includeResigned }) => run(() => ch.officers(companyNumber, includeResigned))
  );

  // ---- Postcodes ----------------------------------------------------------------------------

  server.registerTool(
    "lookup_postcode",
    {
      title: "Look up a UK postcode",
      description:
        "Coordinates, local authority, region, ward and constituency for a UK postcode or outward code, from postcodes.io (ONS open data). Falls back to the district when a full postcode is unknown or terminated.",
      inputSchema: { postcode: z.string() },
      annotations: READ_ONLY,
    },
    async ({ postcode }) => run(() => postcodes.lookup(postcode))
  );

  server.registerTool(
    "postcode_distance",
    {
      title: "Distance between two postcodes",
      description: "Straight-line distance in kilometres and miles between two UK postcodes or outward codes.",
      inputSchema: { from: z.string(), to: z.string() },
      annotations: READ_ONLY,
    },
    async ({ from, to }) =>
      run(async () => {
        const [a, b] = await Promise.all([postcodes.lookup(from), postcodes.lookup(to)]);
        if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) {
          throw new Error("One of the postcodes has no coordinates.");
        }
        const km = distanceKm({ latitude: a.latitude, longitude: a.longitude }, { latitude: b.latitude, longitude: b.longitude });
        return { from: a.postcode, to: b.postcode, km: Math.round(km * 10) / 10, miles: Math.round(km * 0.621371 * 10) / 10, precision: [a.precision, b.precision] };
      })
  );

  // ---- HMRC VAT -----------------------------------------------------------------------------

  server.registerTool(
    "check_vat_number",
    {
      title: "Check a UK VAT number with HMRC",
      description:
        "Confirm with HMRC that a UK VAT number is registered, and get the business name and address HMRC holds. Give your own VAT number as requesterVatNumber to get a consultation number as proof of the check. Needs HMRC_CLIENT_ID and HMRC_CLIENT_SECRET.",
      inputSchema: { vatNumber: z.string(), requesterVatNumber: z.string().optional() },
      annotations: READ_ONLY,
    },
    async ({ vatNumber, requesterVatNumber }) => run(() => vat.check(vatNumber, requesterVatNumber))
  );

  // ---- Operator licence register -----------------------------------------------------------

  server.registerTool(
    "load_operator_register",
    {
      title: "Load the operator licence register",
      description:
        "Load the Traffic Commissioners' goods and PSV operator licence register from CSV files, folders or URLs (one CSV per traffic area on data.gov.uk). Loads add to what is already loaded. Can also be preloaded with the UK_OPERATOR_REGISTER environment variable.",
      inputSchema: { locations: z.array(z.string()).min(1) },
      annotations: { readOnlyHint: false, openWorldHint: true },
    },
    async ({ locations }) =>
      run(async () => {
        await ready;
        const reports = await register.load(locations);
        return { loaded: reports, totalLicences: register.size };
      })
  );

  const operatorFilters = {
    name: z.string().optional().describe("Part of the operator's name"),
    companyNumber: z.string().optional(),
    licenceNumber: z.string().optional(),
    postcodePrefix: z.string().optional().describe("Postcode area ('LS'), district ('LS9') or sector ('LS9 0')"),
    region: z.string().optional().describe("Traffic area, e.g. 'North West'"),
    category: z.enum(["goods", "psv"]).optional(),
    licenceType: z.string().optional().describe("e.g. 'Standard National', 'Standard International', 'Restricted'"),
    status: z.string().optional().describe("e.g. 'Valid'"),
    minVehicles: z.number().int().min(0).optional(),
    maxVehicles: z.number().int().min(0).optional(),
    companiesOnly: z.boolean().optional().describe("Only operators with a Companies House number"),
  };

  async function requireRegister() {
    await ready;
    if (!register.size) {
      throw new Error(
        "The operator licence register is not loaded. Download the CSVs from https://www.data.gov.uk/dataset/traffic-commissioners-goods-and-public-service-vehicle-operator-licence-records and call load_operator_register, or set UK_OPERATOR_REGISTER."
      );
    }
  }

  server.registerTool(
    "search_operators",
    {
      title: "Search vehicle operator licences",
      description:
        "Search loaded operator licences by name, company, postcode, traffic area, licence type and authorised fleet size. Results are sorted largest fleet first.",
      inputSchema: {
        ...operatorFilters,
        limit: z.number().int().min(1).max(200).default(25),
        offset: z.number().int().min(0).default(0),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) =>
      run(async () => {
        await requireRegister();
        return register.search(args);
      })
  );

  server.registerTool(
    "operator_stats",
    {
      title: "Operator licence statistics",
      description:
        "Counts across the loaded register or a filtered slice of it: licences, distinct companies, total and median authorised vehicles, and breakdowns by fleet size, traffic area, licence type, status and postcode area.",
      inputSchema: operatorFilters,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) =>
      run(async () => {
        await requireRegister();
        return { ...register.stats(args), sources: register.sources };
      })
  );

  return { server, ready, register };
}
