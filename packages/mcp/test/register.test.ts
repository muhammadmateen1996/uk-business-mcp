import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { OperatorRegister, fleetBand, mapHeaders, parseCsv } from "../src/operator-register.js";

const fixture = new URL("./fixtures/register-north-west.csv", import.meta.url).pathname;

async function loaded() {
  const register = new OperatorRegister();
  const [report] = await register.load([fixture]);
  return { register, report: report! };
}

describe("parseCsv", () => {
  it("handles quotes, doubled quotes, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });
});

describe("mapHeaders", () => {
  it("matches spellings regardless of case and punctuation", () => {
    const map = mapHeaders(["LicenceNumber", "OPERATOR NAME", "Total Auth Vehicles"]);
    expect(map.missing).toEqual([]);
    expect(map.columns.vehiclesAuthorised).toBe(2);
  });
  it("maps the live DVSA export header (December 2026)", () => {
    const header = "GeographicRegion,LicenceNumber,LicenceType,OperatorName,OperatorType,CorrespondenceAddress,OCAddress,TransportManager,NumberOfVehiclesAuthorised,NumberOfTrailersAuthorised,VehiclesSpecified,TrailersSpecified,DirectorOrPartner,LicenceStatus,ContinuationDate,CompanyRegNumber".split(",");
    const map = mapHeaders(header);
    expect(map.missing).toEqual([]);
    expect(map.columns).toMatchObject({ region: 0, licenceNumber: 1, operatingCentreAddress: 6, vehiclesAuthorised: 8, licenceStatus: 13, continuationDate: 14, companyNumber: 15 });
  });
  it("tidies the DVSA status codes", async () => {
    const register = new OperatorRegister();
    register.ingestCsv("LicenceNumber,OperatorName,LicenceStatus\nOB1,A LTD,lsts_valid\nOB2,B LTD,lsts_curtailed\nOB3,C LTD,Valid\n", "inline");
    expect(["OB1", "OB2", "OB3"].map((n) => register.get(n)?.status)).toEqual(["Valid", "Curtailed", "Valid"]);
  });
  it("reports a file that is not the register", () => {
    expect(mapHeaders(["foo", "bar"]).missing).toEqual(["licenceNumber", "operatorName"]);
  });
});

describe("OperatorRegister", () => {
  it("loads, merges operating centres and normalises company numbers", async () => {
    const { register, report } = await loaded();
    expect(report).toMatchObject({ rows: 6, licences: 5, skipped: 0 });
    const swift = register.get("oc1000001")!;
    expect(swift.companyNumber).toBe("04766814");
    expect(swift.postcode).toBe("LS9 0PS");
    expect(swift.operatingCentrePostcodes).toEqual(["WF1 1AA", "LS10 1AB"]);
    expect(register.get("OC1000003")!.companyNumber).toBe("SC012345");
    expect(register.get("OC1000003")!.operatorName).toBe('NORTHERN HAULAGE "PLC"');
  });

  it("never keeps people's names from extra columns", async () => {
    const { register } = await loaded();
    expect(JSON.stringify(register.search({ limit: 200 }))).not.toMatch(/Jane Example|John Example/);
  });

  it("filters and sorts largest fleet first", async () => {
    const { register } = await loaded();
    expect(register.search({ category: "goods", status: "valid" }).results.map((l) => l.licenceNumber)).toEqual(["OC1000003", "OC1000001", "OC1000002"]);
    expect(register.search({ minVehicles: 2, maxVehicles: 10, category: "goods" }).total).toBe(2);
    expect(register.search({ companiesOnly: true, category: "goods" }).total).toBe(3);
    expect(register.byCompany("4766814")).toHaveLength(1);
  });

  it("matches a postcode area as a whole, not as a prefix", async () => {
    const { register } = await loaded();
    expect(register.search({ postcodePrefix: "L" }).results.map((l) => l.operatorName)).toEqual(["BUILDER BOB"]);
    expect(register.search({ postcodePrefix: "LS10" }).total).toBe(1);
    expect(register.search({ postcodePrefix: "wf1 1" }).total).toBe(1);
  });

  it("computes stats", async () => {
    const { register } = await loaded();
    const stats = register.stats({ category: "goods" });
    expect(stats).toMatchObject({ licences: 4, distinctCompanies: 3, vehiclesAuthorisedTotal: 130, vehiclesAuthorisedMedian: 3 });
    expect(stats.byFleetSize).toMatchObject({ "101+": 1, "6-10": 1, "1": 1, "2-5": 1 });
  });

  it("reports unreadable sources instead of throwing", async () => {
    const register = new OperatorRegister();
    const [missing] = await register.load(["/no/such/file.csv"]);
    expect(missing!.error).toBeTruthy();
    expect(register.ingestCsv("a,b\n1,2", "x").error).toMatch(/Missing column/);
  });

  it("loads from a URL", async () => {
    const csv = await readFile(fixture, "utf8");
    const fakeFetch = (async () => new Response(csv)) as typeof fetch;
    const register = new OperatorRegister(fakeFetch);
    await register.load(["https://example.test/nw.csv"]);
    expect(register.size).toBe(5);
  });

  it("bands fleets", () => {
    expect([0, 1, 3, 8, 20, 40, 90, 500, null].map(fleetBand)).toEqual(["0", "1", "2-5", "6-10", "11-25", "26-50", "51-100", "101+", "unknown"]);
  });
});
