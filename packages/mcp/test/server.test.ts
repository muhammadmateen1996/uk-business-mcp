import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createServer, optionsFromEnv, type ServerOptions } from "../src/server.js";

const fixture = new URL("./fixtures/register-north-west.csv", import.meta.url).pathname;

type Route = (url: URL, init?: RequestInit) => Response | undefined;
function fakeFetch(...routes: Route[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), init });
    for (const route of routes) {
      const res = route(url, init);
      if (res) return res;
    }
    return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  }) as typeof fetch;
  return { impl, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function connect(options: ServerOptions) {
  const { server, ready } = createServer(options);
  await ready;
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
    const text = res.content[0]!.text;
    return { isError: !!res.isError, text, data: res.isError ? null : JSON.parse(text) };
  };
  return { client, call };
}

const chProfile = {
  company_number: "04766814", company_name: "SWIFT SAMEDAY COURIERS LTD", company_status: "active", type: "ltd",
  date_of_creation: "2003-05-01", sic_codes: ["53202"], jurisdiction: "england-wales",
  registered_office_address: { address_line_1: "Unit 3", locality: "Leeds", postal_code: "LS9 0PS" },
  accounts: { next_accounts: { overdue: false, due_on: "2027-01-31" }, last_accounts: { made_up_to: "2025-04-30" } },
  confirmation_statement: { overdue: true, next_due: "2026-06-01" },
  has_insolvency_history: false, has_charges: true,
};

describe("uk-business-mcp server", () => {
  it("lists every tool", async () => {
    const { client } = await connect({});
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "check_vat_number", "find_companies", "get_company", "get_company_officers", "load_operator_register",
      "lookup_postcode", "operator_stats", "postcode_distance", "search_companies", "search_operators", "validate_uk_identifier",
    ]);
  });

  it("validates identifiers offline", async () => {
    const { call } = await connect({});
    const { data } = await call("validate_uk_identifier", { value: "GB 220 4302 31", kind: "vat" });
    expect(data.vat).toMatchObject({ valid: true, formatted: "GB220430231" });
    const auto = (await call("validate_uk_identifier", { value: "ls90ps" })).data;
    expect(auto.postcode.postcode).toBe("LS9 0PS");
  });

  it("explains a missing Companies House key", async () => {
    const { call } = await connect({});
    const res = await call("get_company", { companyNumber: "4766814" });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/COMPANIES_HOUSE_API_KEY/);
  });

  it("gets a company with filing health and its operator licences", async () => {
    const f = fakeFetch((url) => (url.pathname === "/company/04766814" ? json(chProfile) : undefined));
    const { call } = await connect({ companiesHouseKey: "k", fetch: f.impl, operatorRegister: [fixture] });
    const { data } = await call("get_company", { companyNumber: "4766814" });
    expect(data).toMatchObject({ name: "SWIFT SAMEDAY COURIERS LTD", filingHealth: "confirmation_overdue", hasCharges: true, sicCodes: ["53202"] });
    expect(data.operatorLicences.map((l: { licenceNumber: string }) => l.licenceNumber)).toEqual(["OC1000001"]);
    const auth = new Headers(f.calls[0]!.init!.headers).get("authorization");
    expect(auth).toBe(`Basic ${Buffer.from("k:").toString("base64")}`);
  });

  it("maps Companies House errors to plain words", async () => {
    const f = fakeFetch(() => json({ error: "Invalid Authorization" }, 401));
    const { call } = await connect({ companiesHouseKey: "bad", fetch: f.impl });
    const res = await call("search_companies", { query: "swift" });
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/rejected the key.*Invalid Authorization/);
  });

  it("searches by name and runs advanced search with SIC codes", async () => {
    const f = fakeFetch(
      (url) => (url.pathname === "/search/companies" ? json({ total_results: 1, items: [{ title: "SWIFT LTD", company_number: "04766814", company_status: "active", address: { premises: "3", address_line_1: "High St", postal_code: "LS9 0PS" } }] }) : undefined),
      (url) => (url.pathname === "/advanced-search/companies" ? json({ hits: 2, items: [{ company_name: "A LTD", company_number: "00000001", sic_codes: ["53202"] }] }) : undefined)
    );
    const { call } = await connect({ companiesHouseKey: "k", fetch: f.impl });
    expect((await call("search_companies", { query: "swift" })).data.results[0]).toMatchObject({ name: "SWIFT LTD", address: "3, High St, LS9 0PS" });
    const adv = await call("find_companies", { sicCodes: ["53202"], location: "Leeds" });
    expect(adv.data.total).toBe(2);
    const url = new URL(f.calls[1]!.url);
    expect(url.searchParams.getAll("sic_codes")).toEqual(["53202"]);
    expect(url.searchParams.get("company_status")).toBe("active");
  });

  it("returns current officers only, without dates of birth", async () => {
    const f = fakeFetch((url) =>
      url.pathname.endsWith("/officers")
        ? json({ items: [
            { name: "DOE, Jane", officer_role: "director", appointed_on: "2003-05-01", date_of_birth: { month: 1, year: 1980 } },
            { name: "OLD, Tom", officer_role: "director", resigned_on: "2010-01-01" },
          ] })
        : undefined
    );
    const { call } = await connect({ companiesHouseKey: "k", fetch: f.impl });
    const { data, text } = await call("get_company_officers", { companyNumber: "04766814" });
    expect(data).toHaveLength(1);
    expect(text).not.toMatch(/1980|date_of_birth/);
  });

  it("looks up postcodes and falls back to the district", async () => {
    const f = fakeFetch(
      (url) => (decodeURIComponent(url.pathname) === "/postcodes/LS9 0PS" ? json({ result: { postcode: "LS9 0PS", latitude: 53.79, longitude: -1.51, region: "Yorkshire and The Humber", admin_district: "Leeds", country: "England" } }) : undefined),
      (url) => (url.pathname === "/outcodes/M1" ? json({ result: { outcode: "M1", latitude: 53.48, longitude: -2.23, admin_district: ["Manchester"], country: ["England"] } }) : undefined)
    );
    const { call } = await connect({ fetch: f.impl });
    expect((await call("lookup_postcode", { postcode: "ls90ps" })).data).toMatchObject({ precision: "full", adminDistrict: "Leeds" });
    expect((await call("lookup_postcode", { postcode: "M1 1AE" })).data).toMatchObject({ precision: "outward", adminDistrict: "Manchester", postcode: "M1 1AE" });
    const d = (await call("postcode_distance", { from: "LS9 0PS", to: "M1" })).data;
    expect(d.km).toBeGreaterThan(55);
    expect(d.km).toBeLessThan(75);
  });

  it("checks a VAT number with HMRC using a client-credentials token", async () => {
    const f = fakeFetch(
      (url) => (url.pathname === "/oauth/token" ? json({ access_token: "t", expires_in: 14400 }) : undefined),
      (url, init) =>
        url.pathname === "/organisations/vat/check-vat-number/lookup/220430231" && new Headers(init?.headers).get("authorization") === "Bearer t"
          ? json({ target: { name: "TESCO PLC", vatNumber: "220430231", address: { line1: "Tesco House", postcode: "WD3 1XS", countryCode: "GB" } }, processingDate: "2026-12-02T10:00:00Z" })
          : undefined
    );
    const { call } = await connect({ hmrcClientId: "id", hmrcClientSecret: "s", hmrcEnvironment: "sandbox", fetch: f.impl });
    const { data } = await call("check_vat_number", { vatNumber: "GB220430231" });
    expect(data).toMatchObject({ registered: true, name: "TESCO PLC", postcode: "WD3 1XS" });
    expect(f.calls[0]!.url).toMatch(/^https:\/\/test-api\.service\.hmrc\.gov\.uk/);
    const bad = await call("check_vat_number", { vatNumber: "GB220430232" });
    expect(bad.isError).toBe(true);
  });

  it("searches and summarises the operator register", async () => {
    const { call } = await connect({ operatorRegister: [fixture] });
    const res = await call("search_operators", { category: "goods", minVehicles: 5 });
    expect(res.data.total).toBe(2);
    const stats = (await call("operator_stats", { category: "goods" })).data;
    expect(stats).toMatchObject({ licences: 4, vehiclesAuthorisedTotal: 130 });
  });

  it("explains how to load the register when it is empty", async () => {
    const { call } = await connect({});
    const res = await call("search_operators", {});
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/data\.gov\.uk/);
    const loaded = await call("load_operator_register", { locations: [fixture] });
    expect(loaded.data.totalLicences).toBe(5);
  });

  it("reads options from the environment", () => {
    expect(optionsFromEnv({ COMPANIES_HOUSE_API_KEY: " k ", UK_OPERATOR_REGISTER: "a.csv, b/ ;c" })).toMatchObject({
      companiesHouseKey: "k",
      operatorRegister: ["a.csv", "b/", "c"],
    });
  });
});
