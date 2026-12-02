import { describe, expect, it } from "vitest";
import {
  POSTCODE_AREAS, findPostcodes, isValidOutwardCode, isValidPostcode, normalisePostcode, parsePostcode,
  normaliseVat, validateVat,
  normaliseCompanyNumber, parseCompanyNumber,
  parseOperatorLicence,
} from "../src/index.js";

/** Build a valid 9-digit VAT number from a 7-digit stem, for either scheme. */
function makeVat(stem: string, scheme: "mod97" | "mod9755"): string {
  const w = [8, 7, 6, 5, 4, 3, 2];
  const sum = [...stem].reduce((acc, d, i) => acc + Number(d) * w[i]!, 0);
  for (let check = 0; check < 100; check++) {
    const total = sum + check + (scheme === "mod9755" ? 55 : 0);
    if (total % 97 === 0) return stem + String(check).padStart(2, "0");
  }
  throw new Error("no check digits");
}

describe("postcodes", () => {
  it("has all 124 areas", () => expect(Object.keys(POSTCODE_AREAS)).toHaveLength(124));
  it("normalises spacing and case", () => {
    expect(normalisePostcode("sw1a1aa")).toBe("SW1A 1AA");
    expect(normalisePostcode("  ls9   0ps ")).toBe("LS9 0PS");
    expect(normalisePostcode("M1 1AE")).toBe("M1 1AE");
    expect(normalisePostcode("gir 0aa")).toBe("GIR 0AA");
  });
  it("splits into parts", () => {
    expect(parsePostcode("EC1A 1BB")).toMatchObject({ outward: "EC1A", inward: "1BB", area: "EC", sector: "EC1A 1", areaName: "London EC" });
  });
  it("rejects bad shapes, unknown areas and banned inward letters", () => {
    for (const bad of ["", "SW1A", "12345", "QQ1 1AA", "SW1A 1AC", "SW1A 1IA", "LS9 OPS", null, undefined]) {
      expect(isValidPostcode(bad as string)).toBe(false);
    }
  });
  it("checks outward codes", () => {
    expect(isValidOutwardCode("ls9")).toBe(true);
    expect(isValidOutwardCode("XX9")).toBe(false);
  });
  it("finds postcodes in addresses", () => {
    expect(findPostcodes("Unit 3, M1 House, Leeds LS9 0PS")).toEqual(["LS9 0PS"]);
    expect(findPostcodes("From b11aa to sw1a 1aa")).toEqual(["B1 1AA", "SW1A 1AA"]);
  });
});

describe("VAT", () => {
  it("accepts a known real number", () => {
    expect(validateVat("GB 220 4302 31")).toMatchObject({ valid: true, formatted: "GB220430231", scheme: "mod97", kind: "standard" });
  });
  it("accepts both check-digit schemes", () => {
    expect(validateVat(makeVat("1234567", "mod97"))).toMatchObject({ valid: true, scheme: "mod97" });
    expect(validateVat(makeVat("7654321", "mod9755"))).toMatchObject({ valid: true, scheme: "mod9755" });
  });
  it("accepts branch, government and health numbers", () => {
    expect(validateVat("GB220430231001")).toMatchObject({ valid: true, kind: "branch" });
    expect(validateVat("GBGD001")).toMatchObject({ valid: true, kind: "government" });
    expect(validateVat("HA599")).toMatchObject({ valid: true, kind: "health" });
  });
  it("rejects wrong check digits and bad ranges", () => {
    expect(validateVat("GB220430232").valid).toBe(false);
    expect(validateVat("GD600").valid).toBe(false);
    expect(validateVat("HA100").valid).toBe(false);
    expect(validateVat("000000000").valid).toBe(false);
    expect(validateVat("GB12345").valid).toBe(false);
    expect(validateVat("XI220430231").valid).toBe(false);
  });
  it("normalises", () => expect(normaliseVat("gb220430231")).toBe("GB220430231"));
});

describe("company numbers", () => {
  it("pads and strips", () => {
    expect(normaliseCompanyNumber("4766814")).toBe("04766814");
    expect(normaliseCompanyNumber("sc 12345")).toBe("SC012345");
    expect(normaliseCompanyNumber("OC-301234")).toBe("OC301234");
  });
  it("rejects junk", () => {
    for (const bad of ["", "0000", "ZZ123456", "123456789", "ABC"]) expect(normaliseCompanyNumber(bad)).toBeNull();
  });
  it("explains prefixes", () => {
    expect(parseCompanyNumber("SC012345")).toMatchObject({ jurisdiction: "Scotland", entityType: "Company" });
    expect(parseCompanyNumber("OC301234")).toMatchObject({ entityType: "Limited liability partnership" });
    expect(parseCompanyNumber("00000006")).toMatchObject({ prefix: null, jurisdiction: "England and Wales" });
  });
});

describe("operator licences", () => {
  it("parses goods and PSV licences", () => {
    expect(parseOperatorLicence("ok 1234567")).toEqual({ number: "OK1234567", category: "goods", trafficAreaCode: "K" });
    expect(parseOperatorLicence("PB7654321")?.category).toBe("psv");
    expect(parseOperatorLicence("OK123")).toBeNull();
  });
});
