import type { ProblemDetails } from "./types";
import i18n from "../i18n";

export class ApiError extends Error {
  // #1274 — the problem body's own members, such as the sign-in challenge.
  // A credential among them is taken off by its reader at once.
  extensions: Record<string, unknown>;
  // #1279 — the Retry-After header in whole seconds; null when it is absent,
  // a date, zero, too large or not a number.
  retryAfterSeconds: number | null;
  // #1279 — the refused request carried a 6-digit authenticator code, which
  // shows the clock hint; set by the API call that sent it.
  sentAuthenticatorCode: boolean;

  constructor(
    public status: number,
    public title: string,
    message: string,
    { extensions = {}, retryAfterSeconds = null, sentAuthenticatorCode = false }: {
      extensions?: Record<string, unknown>; retryAfterSeconds?: number | null; sentAuthenticatorCode?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.extensions = extensions;
    this.retryAfterSeconds = retryAfterSeconds;
    this.sentAuthenticatorCode = sentAuthenticatorCode;
  }
}

export const CREDENTIALS_SUPERSEDED = "Auth.CredentialsSuperseded";

export const isProblem = (err: unknown, status: number, title: string): err is ApiError =>
  err instanceof ApiError && err.status === status && err.title === title;

// The server found the session stale under the request: its credentials
// changed since the token was issued.
export const isCredentialsSuperseded = (err: unknown): err is ApiError => isProblem(err, 401, CREDENTIALS_SUPERSEDED);

const PROBLEM_MEMBERS = new Set(["type", "title", "status", "detail", "instance", "errors", "errorCodes", "traceId"]);

export async function parseError(res: Response): Promise<ApiError> {
  let title = res.statusText;
  let detail = res.statusText;
  const extensions: Record<string, unknown> = {};
  try {
    const body = (await res.json()) as ProblemDetails & {
      errors?: Record<string, string[]>;
      errorCodes?: Record<string, (string | null)[]>;
    };
    title = body.title ?? title;
    for (const [name, value] of Object.entries(body))
      if (!PROBLEM_MEMBERS.has(name)) extensions[name] = value;
    // ValidationProblem carries an errors map and usually no detail — flatten
    // it so the user sees which field is wrong, not just "Bad Request".
    if (body.errors && Object.keys(body.errors).length > 0) {
      // Per-field, index-aligned: a slot with an explicit code whose catalog key
      // exists renders the translated message; otherwise the English server
      // message at the SAME index (uncoded slots, or codes without a catalog key,
      // keep their English — matching the additive, explicit-only #45 contract).
      const parts: string[] = [];
      for (const [field, messages] of Object.entries(body.errors)) {
        const codes = body.errorCodes?.[field] ?? [];
        messages.forEach((msg, i) => {
          const code = codes[i];
          // `defaultValue: msg` IS the fallback: a known catalog key wins, an
          // unknown code (or an uncoded/null slot) renders the server English
          // message. This also satisfies i18next's typed t() — a runtime string
          // key needs the defaultValue overload (a bare i18n.t(dynamicKey) is a
          // type error under CustomTypeOptions). keySeparator:false makes the
          // dotted `errors:Me.Language.Format` a literal key, not a nested path.
          parts.push(code ? i18n.t(`errors:${code}`, { defaultValue: msg }) : msg);
        });
      }
      detail = parts.join(" ");
    } else {
      // #612 — a plain domain-error ProblemDetails (Error.Domain) carries no
      // errors map, just a stable code AS its title. Same catalog, same
      // defaultValue fallback as the per-field lookup above: a coded screen
      // (e.g. EggLot.AssignedFlocksInsufficientStock) renders translated, an
      // uncatalogued title keeps the server's English detail.
      const serverDetail = body.detail ?? detail;
      detail = title ? i18n.t(`errors:${title}`, { defaultValue: serverDetail }) : serverDetail;
    }
  } catch {
    // non-JSON body — keep status text
  }
  // Only the delta-seconds form; an HTTP date or anything else gives no wait.
  const retryAfter = res.headers.get("Retry-After") ?? "";
  const seconds = /^\d+$/.test(retryAfter) ? Number(retryAfter) : 0;
  const retryAfterSeconds = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
  return new ApiError(res.status, title, detail, { extensions, retryAfterSeconds });
}
