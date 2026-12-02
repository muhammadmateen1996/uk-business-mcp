/**
 * UK VAT registration numbers: format and check-digit validation, with no network calls.
 *
 * A passing check digit means the number is well formed, not that it is registered today. To
 * confirm registration, use HMRC's "Check a UK VAT number" API (the MCP server's
 * check_vat_number tool does this when you give it HMRC credentials).
 */

export type VatKind = "standard" | "branch" | "government" | "health";

export type VatResult =
  | {
      valid: true;
      /** Digits only, without the GB prefix, e.g. "220430231" or "GD001". */
      number: string;
      /** "GB220430231" */
      formatted: string;
      kind: VatKind;
      /** Which HMRC check-digit scheme the number satisfies (standard and branch numbers only). */
      scheme: "mod97" | "mod9755" | null;
    }
  | { valid: false; reason: string };

const WEIGHTS = [8, 7, 6, 5, 4, 3, 2] as const;

function checkScheme(nine: string): "mod97" | "mod9755" | null {
  let total = 0;
  for (let i = 0; i < 7; i++) total += Number(nine[i]) * WEIGHTS[i]!;
  total += Number(nine.slice(7, 9));
  if (total % 97 === 0) return "mod97";
  if ((total + 55) % 97 === 0) return "mod9755";
  return null;
}

/**
 * Validate a UK VAT number in any common spelling: "GB 220 4302 31", "220430231",
 * "GB220430231001" (branch), "GBGD001", "GBHA599".
 */
export function validateVat(raw: string | null | undefined): VatResult {
  let value = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (value.startsWith("GB")) value = value.slice(2);
  else if (value.startsWith("XI")) {
    return { valid: false, reason: "XI numbers are Northern Ireland VAT numbers for EU trade; validate them with the EU VIES service." };
  }
  if (!value) return { valid: false, reason: "Empty VAT number." };

  const gov = value.match(/^(GD|HA)(\d{3})$/);
  if (gov) {
    const n = Number(gov[2]);
    if (gov[1] === "GD" && n >= 500) return { valid: false, reason: "Government department numbers run GD000 to GD499." };
    if (gov[1] === "HA" && n < 500) return { valid: false, reason: "Health authority numbers run HA500 to HA999." };
    return { valid: true, number: value, formatted: `GB${value}`, kind: gov[1] === "GD" ? "government" : "health", scheme: null };
  }

  if (!/^\d{9}(\d{3})?$/.test(value)) {
    return { valid: false, reason: "A UK VAT number is 9 digits (or 12 with a branch suffix), optionally prefixed GB." };
  }
  const nine = value.slice(0, 9);
  if (/^0+$/.test(nine)) return { valid: false, reason: "All-zero VAT number." };
  const scheme = checkScheme(nine);
  if (!scheme) return { valid: false, reason: "Check digits do not match HMRC's mod-97 or mod-9755 scheme." };
  return {
    valid: true,
    number: value,
    formatted: `GB${value}`,
    kind: value.length === 12 ? "branch" : "standard",
    scheme,
  };
}

/** True when the VAT number is well formed and its check digits are right. */
export function isValidVat(raw: string | null | undefined): boolean {
  return validateVat(raw).valid;
}

/** "GB 220 4302 31" → "GB220430231"; null if invalid. */
export function normaliseVat(raw: string | null | undefined): string | null {
  const result = validateVat(raw);
  return result.valid ? result.formatted : null;
}
