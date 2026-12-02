/**
 * UK postcodes: format checks, normalising and splitting, with no network calls.
 *
 * This checks the *shape* of a postcode and that its area exists. It cannot tell you whether a
 * particular unit postcode has been issued; that needs a lookup (see the MCP server's
 * lookup_postcode tool, which uses postcodes.io).
 */

/** All 124 UK postcode areas, including the Crown Dependencies (GY, JE, IM). */
export const POSTCODE_AREAS: Readonly<Record<string, string>> = {
  AB: "Aberdeen", AL: "St Albans", B: "Birmingham", BA: "Bath", BB: "Blackburn", BD: "Bradford",
  BH: "Bournemouth", BL: "Bolton", BN: "Brighton", BR: "Bromley", BS: "Bristol", BT: "Belfast",
  CA: "Carlisle", CB: "Cambridge", CF: "Cardiff", CH: "Chester", CM: "Chelmsford", CO: "Colchester",
  CR: "Croydon", CT: "Canterbury", CV: "Coventry", CW: "Crewe", DA: "Dartford", DD: "Dundee",
  DE: "Derby", DG: "Dumfries", DH: "Durham", DL: "Darlington", DN: "Doncaster", DT: "Dorchester",
  DY: "Dudley", E: "London E", EC: "London EC", EH: "Edinburgh", EN: "Enfield", EX: "Exeter",
  FK: "Falkirk", FY: "Blackpool", G: "Glasgow", GL: "Gloucester", GU: "Guildford", GY: "Guernsey",
  HA: "Harrow", HD: "Huddersfield", HG: "Harrogate", HP: "Hemel Hempstead", HR: "Hereford",
  HS: "Outer Hebrides", HU: "Hull", HX: "Halifax", IG: "Ilford", IM: "Isle of Man", IP: "Ipswich",
  IV: "Inverness", JE: "Jersey", KA: "Kilmarnock", KT: "Kingston upon Thames", KW: "Kirkwall",
  KY: "Kirkcaldy", L: "Liverpool", LA: "Lancaster", LD: "Llandrindod Wells", LE: "Leicester",
  LL: "Llandudno", LN: "Lincoln", LS: "Leeds", LU: "Luton", M: "Manchester", ME: "Rochester",
  MK: "Milton Keynes", ML: "Motherwell", N: "London N", NE: "Newcastle upon Tyne", NG: "Nottingham",
  NN: "Northampton", NP: "Newport", NR: "Norwich", NW: "London NW", OL: "Oldham", OX: "Oxford",
  PA: "Paisley", PE: "Peterborough", PH: "Perth", PL: "Plymouth", PO: "Portsmouth", PR: "Preston",
  RG: "Reading", RH: "Redhill", RM: "Romford", S: "Sheffield", SA: "Swansea", SE: "London SE",
  SG: "Stevenage", SK: "Stockport", SL: "Slough", SM: "Sutton", SN: "Swindon", SO: "Southampton",
  SP: "Salisbury", SR: "Sunderland", SS: "Southend-on-Sea", ST: "Stoke-on-Trent", SW: "London SW",
  SY: "Shrewsbury", TA: "Taunton", TD: "Galashiels", TF: "Telford", TN: "Tonbridge", TQ: "Torquay",
  TR: "Truro", TS: "Cleveland", TW: "Twickenham", UB: "Southall", W: "London W", WA: "Warrington",
  WC: "London WC", WD: "Watford", WF: "Wakefield", WN: "Wigan", WR: "Worcester", WS: "Walsall",
  WV: "Wolverhampton", YO: "York", ZE: "Lerwick",
};

const FULL = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/;
const OUTWARD = /^([A-Z]{1,2})\d[A-Z\d]?$/;
/** Inward codes never use C, I, K, M, O or V in their last two letters. */
const INWARD_LETTERS = /^\d[ABD-HJLNP-UW-Z]{2}$/;

export type PostcodeParts = {
  /** "SW1A 1AA" */
  postcode: string;
  /** "SW1A" */
  outward: string;
  /** "1AA" */
  inward: string;
  /** "SW" */
  area: string;
  /** The postcode district, e.g. "SW1A" (the same as the outward code). */
  district: string;
  /** "SW1A 1" */
  sector: string;
  /** The post town the area is named after, e.g. "London SW". */
  areaName: string | null;
};

function squash(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Parse a full postcode in any common spelling ("sw1a1aa", " SW1A  1AA ") into its parts, or
 * null if it is not a valid UK postcode.
 */
export function parsePostcode(raw: string | null | undefined): PostcodeParts | null {
  const value = squash(raw ?? "");
  if (value === "GIR0AA") {
    return { postcode: "GIR 0AA", outward: "GIR", inward: "0AA", area: "GIR", district: "GIR", sector: "GIR 0", areaName: "Girobank" };
  }
  const match = value.match(FULL);
  if (!match) return null;
  const outward = match[1]!;
  const inward = match[2]!;
  if (!INWARD_LETTERS.test(inward)) return null;
  const area = outward.match(OUTWARD)?.[1];
  if (!area || !(area in POSTCODE_AREAS)) return null;
  return {
    postcode: `${outward} ${inward}`,
    outward,
    inward,
    area,
    district: outward,
    sector: `${outward} ${inward[0]}`,
    areaName: POSTCODE_AREAS[area] ?? null,
  };
}

/** True when the value is a valid full UK postcode, in any spacing or case. */
export function isValidPostcode(raw: string | null | undefined): boolean {
  return parsePostcode(raw) !== null;
}

/** "sw1a1aa" → "SW1A 1AA"; null when it is not a valid postcode. */
export function normalisePostcode(raw: string | null | undefined): string | null {
  return parsePostcode(raw)?.postcode ?? null;
}

/** True when the value is a valid outward code on its own, e.g. "LS9" or "EC1A". */
export function isValidOutwardCode(raw: string | null | undefined): boolean {
  const value = squash(raw ?? "");
  const area = value.match(OUTWARD)?.[1];
  return !!area && area in POSTCODE_AREAS;
}

const IN_TEXT = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/gi;

/**
 * Every valid postcode mentioned in free text, normalised, in order of appearance.
 * Useful for addresses like "Unit 3, M1 House, Leeds LS9 0PS", where the last one is usually
 * the real postcode.
 */
export function findPostcodes(text: string | null | undefined): string[] {
  const out: string[] = [];
  for (const match of (text ?? "").matchAll(IN_TEXT)) {
    const normalised = normalisePostcode(`${match[1]}${match[2]}`);
    if (normalised) out.push(normalised);
  }
  return out;
}
