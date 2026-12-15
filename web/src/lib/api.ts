export class ApiError extends Error {
  status: number;
  /** Server validation messages keyed by field name, for example { quantity: "Input should be at least 1." } */
  fields: Record<string, string>;

  constructor(message: string, status: number, fields: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

type ValidationItem = { loc?: (string | number)[]; msg?: string };

const TIMEOUT_MS = 10_000;

function cleanMessage(msg: string): string {
  return msg.replace(/^Value error, /, "");
}

/** Calls the API and turns failures into one readable sentence, plus per-field messages when the server sent them. */
const BASE = import.meta.env.VITE_API_URL ?? "";
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...init,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ApiError(
        "The database did not answer within 10 seconds. Check that it is running, then try again.",
        504,
      );
    }
    throw new ApiError("The API could not be reached. Check that uvicorn is running on port 8000.", 0);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    const fields: Record<string, string> = {};
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") {
        message = body.detail;
      } else if (Array.isArray(body.detail)) {
        const parts: string[] = [];
        for (const item of body.detail as ValidationItem[]) {
          const text = cleanMessage(item.msg ?? "");
          if (!text) continue;
          parts.push(text);
          const field = item.loc?.[item.loc.length - 1];
          if (typeof field === "string" && !(field in fields)) fields[field] = text;
        }
        if (parts.length > 0) message = parts.join(" ");
      }
    } catch {
      /* keep the default message when the body is not JSON */
    }
    throw new ApiError(message, res.status, fields);
  }

  return res.json() as Promise<T>;
}

export const get = <T>(path: string) => api<T>(path);

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });