import type { PublicErrorBody } from './client/types.gen.js';

/** What an answer that didn't come from the API says: its `error.code` and `error.message`. */
export interface Refusal {
  readonly code: string;
  readonly message: string;
}

/**
 * The API's own code and line for a status a gateway answers with, 502, 503 or 504, as the API
 * gives them where it fails the same way itself. The SDK can't import the API, so each is the
 * API's own line for its code, copied word for word.
 */
export const REFUSAL_BY_STATUS: ReadonlyMap<number, Refusal> = new Map([
  [502, { code: 'upstream_error', message: 'Something went wrong on our side. Try again.' }],
  [
    503,
    {
      code: 'service_unavailable',
      message: "This can't be done right now. Try again in a moment.",
    },
  ],
  [504, { code: 'upstream_timeout', message: 'This took too long. Try again.' }],
]);

/** The code and the line of any other answer that didn't come from the API, such as an edge's bare 403. */
export const UNRECOGNIZED_REFUSAL: Refusal = {
  code: 'response_unrecognized',
  message: "That answer didn't come from our API.",
};

/** The header in which the API names its version, on each request and on each answer. */
export const VERSION_HEADER = 'Xip-Version';

/**
 * What `requireApiSuccess` throws where a success isn't the API's: it names no version, or its body
 * isn't a JSON object. It holds no part of the answer, since a payment's answer holds what pays.
 */
export class NotTheApiSuccess extends Error {
  constructor() {
    super("A success isn't the API's answer.");
    this.name = 'NotTheApiSuccess';
  }
}

/**
 * The client's response interceptor: a success, any 2xx, is the API's only where it names a version
 * in `Xip-Version`, as the API does on every answer, and its body is a JSON object, as every
 * operation's success is. A success with no version, or an empty one, throws `NotTheApiSuccess`,
 * whatever its body; so does one whose body is empty, only whitespace, not JSON, or JSON that isn't
 * an object (`null`, a string, a number, a boolean or an array), such as a gateway's page or an
 * edge's empty 200. The client takes the error to its error interceptors. Only the header's
 * presence counts, and a JSON object is taken whatever its members, since no validator is set. The
 * body is read from a clone, so the answer handed back is whole for the client to read; a read of it
 * that fails is thrown as it failed. An answer that isn't a 2xx is handed back as it is.
 */
export async function requireApiSuccess(response: Response): Promise<Response> {
  if (!response.ok) return response;
  if ((response.headers.get(VERSION_HEADER) ?? '') === '') throw new NotTheApiSuccess();
  const text = await response.clone().text();
  if (!isJsonObject(text)) throw new NotTheApiSuccess();
  return response;
}

/** Whether `text` is the JSON of an object: not an array, `null` or any other value. */
function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

/**
 * The client's error interceptor: where something other than the API answered, the error is given
 * the API's error shape. An answer that isn't a 2xx, such as an edge's empty 403 or a gateway's page
 * for a 504, takes the code and the line of `REFUSAL_BY_STATUS` for its status, or
 * `UNRECOGNIZED_REFUSAL`; a 2xx takes `UNRECOGNIZED_REFUSAL` only where `requireApiSuccess` refused
 * it. The status stays at `response.status`. Everything else is returned as it is: the API's own
 * error body; what `fetch` threw where no answer came, a body that couldn't be read or that a call's
 * own signal aborted as it was read among it; and any other error beside a 2xx, such as a call's
 * own `responseValidator` or `responseTransformer` failing.
 */
export function asApiError(error: unknown, response: Response | undefined): unknown {
  if (response === undefined || isApiError(error)) return error;
  if (response.ok)
    return error instanceof NotTheApiSuccess ? errorBody(UNRECOGNIZED_REFUSAL) : error;
  return errorBody(REFUSAL_BY_STATUS.get(response.status) ?? UNRECOGNIZED_REFUSAL);
}

/** The API's error body for `refusal`, with the members only the API fills in left empty. */
function errorBody({ code, message }: Refusal): PublicErrorBody {
  return { error: { code, message, details: [], request_id: '', doc_url: null } };
}

/** Whether `value` is an error body the API sent: an `error` with the `code` and `message` it gives. */
function isApiError(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const { error } = value;
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}
