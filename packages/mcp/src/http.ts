/** A small fetch wrapper: timeouts, JSON, and errors that say what went wrong in plain words. */

export class UpstreamError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "UpstreamError";
  }
}

export type Fetch = typeof fetch;

export async function getJson(
  fetchImpl: Fetch,
  url: string,
  init: RequestInit & { service: string; timeoutMs?: number }
): Promise<{ status: number; body: unknown }> {
  const { service, timeoutMs = 20_000, ...rest } = init;
  let response: Response;
  try {
    response = await fetchImpl(url, { ...rest, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timed out" : "failed";
    throw new UpstreamError(`The request to ${service} ${reason}.`);
  }
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    }
  }
  return { status: response.status, body };
}

/** What a failed response said about itself, as ` ("...")`, or nothing. */
export function reasonIn(body: unknown): string {
  if (typeof body === "string") return body ? ` ("${body.slice(0, 160)}")` : "";
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const errors = Array.isArray(b.errors) ? (b.errors as Record<string, unknown>[]) : [];
    const reason =
      (typeof b.error === "string" && b.error) ||
      (typeof errors[0]?.error === "string" && (errors[0].error as string)) ||
      (typeof b.message === "string" && b.message) ||
      "";
    return reason ? ` ("${reason.slice(0, 160)}")` : "";
  }
  return "";
}

export function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function arr(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value.filter((v) => v && typeof v === "object") as Record<string, unknown>[]) : [];
}
