/**
 * Postcode lookups through postcodes.io: a free, open API built on ONS and Ordnance Survey open
 * data. No key needed.
 */
import { isValidOutwardCode, parsePostcode } from "uk-business-validators";
import { type Fetch, UpstreamError, getJson, obj, reasonIn, str } from "./http.js";

export type PostcodeInfo = {
  postcode: string;
  /** "full" when the exact postcode is known; "outward" when only its district could be placed. */
  precision: "full" | "outward";
  latitude: number | null;
  longitude: number | null;
  country: string | null;
  region: string | null;
  adminDistrict: string | null;
  adminCounty: string | null;
  ward: string | null;
  parliamentaryConstituency: string | null;
  /** Whether the postcode is still in use (full lookups only). */
  terminated: boolean;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function first(value: unknown): string | null {
  if (Array.isArray(value)) return str(value[0]);
  return str(value);
}

export class Postcodes {
  constructor(
    private readonly fetchImpl: Fetch = fetch,
    private readonly base = "https://api.postcodes.io"
  ) {}

  async lookup(raw: string): Promise<PostcodeInfo> {
    const parts = parsePostcode(raw);
    if (parts) {
      const { status, body } = await getJson(this.fetchImpl, `${this.base}/postcodes/${encodeURIComponent(parts.postcode)}`, { service: "postcodes.io" });
      if (status === 200) {
        const r = obj(obj(body).result);
        return {
          postcode: str(r.postcode) ?? parts.postcode,
          precision: "full",
          latitude: num(r.latitude),
          longitude: num(r.longitude),
          country: str(r.country),
          region: str(r.region),
          adminDistrict: str(r.admin_district),
          adminCounty: str(r.admin_county),
          ward: str(r.admin_ward),
          parliamentaryConstituency: str(r.parliamentary_constituency),
          terminated: false,
        };
      }
      if (status !== 404) throw new UpstreamError(`postcodes.io answered ${status}${reasonIn(body)}.`, status);
      // Not a live postcode. It may be terminated (no longer in use); say so if it was.
      const old = await getJson(this.fetchImpl, `${this.base}/terminated_postcodes/${encodeURIComponent(parts.postcode)}`, { service: "postcodes.io" });
      if (old.status === 200) {
        const r = obj(obj(old.body).result);
        const outward = await this.outward(parts.outward).catch(() => null);
        return {
          ...(outward ?? emptyInfo(parts.postcode)),
          postcode: parts.postcode,
          precision: "full",
          latitude: num(r.latitude) ?? outward?.latitude ?? null,
          longitude: num(r.longitude) ?? outward?.longitude ?? null,
          terminated: true,
        };
      }
      // Fall back to the district, which is still useful for mapping and regional counts.
      const outward = await this.outward(parts.outward);
      return { ...outward, postcode: parts.postcode };
    }
    if (isValidOutwardCode(raw)) return this.outward(raw.toUpperCase().replace(/\s+/g, ""));
    throw new UpstreamError(`"${raw}" is not a valid UK postcode or outward code.`);
  }

  private async outward(code: string): Promise<PostcodeInfo> {
    const { status, body } = await getJson(this.fetchImpl, `${this.base}/outcodes/${encodeURIComponent(code)}`, { service: "postcodes.io" });
    if (status === 404) throw new UpstreamError(`postcodes.io does not know the district ${code}.`, 404);
    if (status !== 200) throw new UpstreamError(`postcodes.io answered ${status}${reasonIn(body)}.`, status);
    const r = obj(obj(body).result);
    return {
      postcode: str(r.outcode) ?? code,
      precision: "outward",
      latitude: num(r.latitude),
      longitude: num(r.longitude),
      country: first(r.country),
      region: null,
      adminDistrict: first(r.admin_district),
      adminCounty: first(r.admin_county),
      ward: null,
      parliamentaryConstituency: first(r.parliamentary_constituency),
      terminated: false,
    };
  }
}

function emptyInfo(postcode: string): PostcodeInfo {
  return {
    postcode, precision: "full", latitude: null, longitude: null, country: null, region: null,
    adminDistrict: null, adminCounty: null, ward: null, parliamentaryConstituency: null, terminated: true,
  };
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
