/**
 * HMRC's "Check a UK VAT number" API (version 2), which confirms that a VAT number is
 * registered and returns the business name and address HMRC holds.
 *
 * It is application-restricted: register a free application on the HMRC Developer Hub, subscribe
 * it to "Check a UK VAT number", and set HMRC_CLIENT_ID and HMRC_CLIENT_SECRET.
 * Set HMRC_ENVIRONMENT=sandbox to use HMRC's test environment.
 */
import { validateVat } from "uk-business-validators";
import { type Fetch, UpstreamError, getJson, obj, reasonIn, str } from "./http.js";

export type VatCheck = {
  vatNumber: string;
  registered: boolean;
  name: string | null;
  address: string | null;
  postcode: string | null;
  processedAt: string | null;
  /** HMRC's consultation number, when a requester VRN was given: proof you made the check. */
  consultationNumber: string | null;
};

export class HmrcVat {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly base: string;

  constructor(
    private readonly clientId: string | undefined,
    private readonly clientSecret: string | undefined,
    environment: string | undefined,
    private readonly fetchImpl: Fetch = fetch
  ) {
    this.base = environment === "sandbox" ? "https://test-api.service.hmrc.gov.uk" : "https://api.service.hmrc.gov.uk";
  }

  get configured(): boolean {
    return !!(this.clientId && this.clientSecret);
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    if (!this.configured) {
      throw new UpstreamError(
        "No HMRC credentials. Register an application on https://developer.service.hmrc.gov.uk, subscribe it to 'Check a UK VAT number', and set HMRC_CLIENT_ID and HMRC_CLIENT_SECRET. Offline check-digit validation still works without them."
      );
    }
    const { status, body } = await getJson(this.fetchImpl, `${this.base}/oauth/token`, {
      service: "HMRC",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: this.clientId!, client_secret: this.clientSecret! }).toString(),
    });
    const b = obj(body);
    const value = str(b.access_token);
    if (status !== 200 || !value) throw new UpstreamError(`HMRC did not issue a token (${status})${reasonIn(body)}.`, status);
    const ttl = typeof b.expires_in === "number" ? b.expires_in : 3600;
    this.token = { value, expiresAt: Date.now() + ttl * 1000 };
    return value;
  }

  async check(vatNumber: string, requesterVrn?: string): Promise<VatCheck> {
    const parsed = validateVat(vatNumber);
    if (!parsed.valid) throw new UpstreamError(`Not a valid UK VAT number: ${parsed.reason}`);
    if (parsed.kind !== "standard") throw new UpstreamError("HMRC's checker only accepts standard 9-digit VAT numbers.");
    let requester = "";
    if (requesterVrn) {
      const r = validateVat(requesterVrn);
      if (!r.valid) throw new UpstreamError(`The requester VAT number is not valid: ${r.reason}`);
      requester = `/${r.number}`;
    }
    const token = await this.accessToken();
    const { status, body } = await getJson(
      this.fetchImpl,
      `${this.base}/organisations/vat/check-vat-number/lookup/${parsed.number}${requester}`,
      { service: "HMRC", headers: { Accept: "application/vnd.hmrc.2.0+json", Authorization: `Bearer ${token}` } }
    );
    if (status === 404) {
      return { vatNumber: parsed.formatted, registered: false, name: null, address: null, postcode: null, processedAt: null, consultationNumber: null };
    }
    if (status !== 200) throw new UpstreamError(`HMRC answered ${status}${reasonIn(body)}.`, status);
    const b = obj(body);
    const target = obj(b.target);
    const addr = obj(target.address);
    const lines = ["line1", "line2", "line3", "line4", "line5", "postcode"]
      .map((k) => str(addr[k]))
      .filter((v): v is string => v !== null);
    return {
      vatNumber: parsed.formatted,
      registered: true,
      name: str(target.name),
      address: lines.length ? lines.join(", ") : null,
      postcode: str(addr.postcode),
      processedAt: str(b.processingDate),
      consultationNumber: str(b.consultationNumber),
    };
  }
}
