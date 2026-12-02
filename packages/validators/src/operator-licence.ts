/**
 * Great Britain vehicle operator licence numbers, as issued by the Traffic Commissioners.
 *
 * Shape: a category letter (O for goods vehicles, P for public service vehicles), a traffic
 * area letter, then seven digits, e.g. "OK1234567". Northern Ireland issues its own goods
 * licences with a different scheme and is not covered here.
 */

export type OperatorLicenceInfo = {
  /** "OK1234567" */
  number: string;
  category: "goods" | "psv";
  /** The traffic area letter, e.g. "K". Map it to a region with the register's own data. */
  trafficAreaCode: string;
};

export function parseOperatorLicence(raw: string | null | undefined): OperatorLicenceInfo | null {
  const value = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = value.match(/^([OP])([A-Z])(\d{7})$/);
  if (!match) return null;
  return { number: value, category: match[1] === "O" ? "goods" : "psv", trafficAreaCode: match[2]! };
}

export function isValidOperatorLicence(raw: string | null | undefined): boolean {
  return parseOperatorLicence(raw) !== null;
}
