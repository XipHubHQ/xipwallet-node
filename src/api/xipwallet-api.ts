import config from '../lib/sdk.json' with { type: 'json' };
import type { Environment } from '../lib/xipwallet.js';
import { asApiError, requireApiSuccess, VERSION_HEADER } from './api-error.js';
import { createClient } from './client/client/client.gen.js';
import type { Client, RequestOptions, ResponseStyle } from './client/client/types.gen.js';
import { XipWalletOperations } from './client/sdk.gen.js';
import { hideSecrets, hideSecretsAfter } from './hide-secrets.js';
import openapi from './openapi.json' with { type: 'json' };
import { signingFetch } from './signing-fetch.js';
import { wholeAnswer } from './whole-answer.js';

// Written out, not read from `sdk.json`, so the published declarations import no JSON: see
// `lib/xipwallet.ts`.
/** Each environment's API, from `sdk.json`, which must name every one. */
const ORIGINS: Readonly<Record<Environment, string>> = config.apiEnvironments;

export interface XipWalletApiOptions {
  /** Your API key. */
  readonly apiKey: string;
  /** `development` calls XipWallet's development API; production by default. */
  readonly environment?: Environment;
  /** The `fetch` that sends each request: the global one by default. */
  readonly fetch?: typeof fetch;
}

/**
 * XipWallet's API: one method for each of its operations, named and typed as its OpenAPI document
 * has them. A method answers `{ data, error, request, response }`: `data` where the call went
 * through; where it didn't, `error`, the API's error body, whose `error.code` is the one to branch
 * on, or what `fetch` threw where no answer came. Each request to the API carries the key
 * as `Authorization` where the call gives none, and `Xip-Version` with the version of the document. A call that makes
 * something takes the caller's `Idempotency-Key`; the client makes up none.
 */
export class XipWalletApi extends XipWalletOperations {
  constructor({
    apiKey,
    environment = 'production',
    fetch: base = globalThis.fetch,
  }: XipWalletApiOptions) {
    const origin = ORIGINS[environment];
    // Every operation answers a JSON object, and the API names its version in `Xip-Version` on every
    // answer, so a success is read as JSON whatever its content type says, and `requireApiSuccess`
    // refuses one with no version or whose body isn't an object, such as a gateway's page or an
    // edge's empty 200: the error interceptor gives it the error shape. The client's own `fetch` is
    // signed and reads each body whole; a call's own `fetch` reads each body whole too, and is never
    // signed. A call's own `responseTransformer` runs, and the hiding of a payment's answer follows
    // it, as `withGuardedCalls` says.
    const client = createClient({
      baseUrl: origin,
      headers: { [VERSION_HEADER]: openapi.info.version },
      fetch: wholeAnswer(signingFetch(origin, authorizationOf(apiKey), base)),
      parseAs: 'json',
      responseTransformer: hideSecrets,
    });
    client.interceptors.response.use(requireApiSuccess);
    client.interceptors.error.use(asApiError);
    super({ client: withGuardedCalls(client) });
  }
}

/** One of the client's HTTP methods: `get`, `post` and the rest are all of this type. */
type Method = Client['get'];

/**
 * `client` with each of its nine HTTP methods guarding the two things a call gives of its own that
 * the generated client uses in place of the client's. A call's own `fetch` goes through
 * `wholeAnswer`: the client's own reads each body whole, so without this a body that can't be read
 * would fail after the answer was set and `error` would not be what `fetch` threw. A call's own
 * `responseTransformer` is followed by `hideSecretsAfter`, and a call that gives none, or gives
 * `undefined`, gets `hideSecrets` alone: so a payment's answer has its token or signature out of a
 * print and a spread, the answer as the API sent it wherever the transformer put it, and each copy
 * of it in the shapes `hide-secrets.ts` lists: array items, plain members, Map keys and values,
 * Set values, and own data members, symbol-keyed and not enumerable ones included. Anything else a
 * transformer builds is its own, outside the line: a Promise's value, a prototype, a getter's
 * value, a private field, a closure, or a secret it reads out by its name into a shape of its own.
 * Outside too: a parse mode other than JSON, where the generated client runs no transformer, and a
 * call's own `client`, which replaces this one. A call that gives no `fetch` sends with the
 * client's. The rest of the client, its interceptors, `request`, `sse` and config, is the generated
 * client's own.
 */
function withGuardedCalls(client: Client): Client {
  return {
    ...client,
    connect: guardedCall(client.connect),
    delete: guardedCall(client.delete),
    get: guardedCall(client.get),
    head: guardedCall(client.head),
    options: guardedCall(client.options),
    patch: guardedCall(client.patch),
    post: guardedCall(client.post),
    put: guardedCall(client.put),
    trace: guardedCall(client.trace),
  };
}

/** `method`, with the `fetch` and the `responseTransformer` a call gives guarded as above. */
function guardedCall(method: Method): Method {
  return <TData, TError, ThrowOnError extends boolean, TResponseStyle extends ResponseStyle>(
    options: Omit<RequestOptions<TData, TResponseStyle, ThrowOnError>, 'method'>,
  ) =>
    method<TData, TError, ThrowOnError, TResponseStyle>({
      ...options,
      fetch: options.fetch === undefined ? undefined : wholeAnswer(options.fetch),
      responseTransformer: hideSecretsAfter(options.responseTransformer),
    });
}

/** `apiKey` as an `Authorization` value; one that can't go in a header is refused without its text. */
function authorizationOf(apiKey: string): string {
  if (typeof apiKey !== 'string' || apiKey === '') throw new TypeError('Give an API key.');
  const value = `Bearer ${apiKey}`;
  try {
    new Headers().set('Authorization', value);
  } catch {
    // The platform's own error quotes the value, so it is neither thrown nor kept as the cause.
    throw new TypeError("The API key can't go in a header.");
  }
  return value;
}
