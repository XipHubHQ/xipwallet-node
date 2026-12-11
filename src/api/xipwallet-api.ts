import config from '../lib/sdk.json' with { type: 'json' };
import type { Environment } from '../lib/xipwallet.js';
import { createClient } from './client/client/client.gen.js';
import { XipWalletOperations } from './client/sdk.gen.js';
import { hideSecrets } from './hide-secrets.js';
import openapi from './openapi.json' with { type: 'json' };
import { signingFetch } from './signing-fetch.js';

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
 * as `Authorization`, and `Xip-Version` with the version of the document. A call that makes
 * something takes the caller's `Idempotency-Key`; the client makes up none.
 */
export class XipWalletApi extends XipWalletOperations {
  constructor({
    apiKey,
    environment = 'production',
    fetch: base = globalThis.fetch,
  }: XipWalletApiOptions) {
    const origin = ORIGINS[environment];
    super({
      client: createClient({
        baseUrl: origin,
        headers: { 'Xip-Version': openapi.info.version },
        fetch: signingFetch(origin, authorizationOf(apiKey), base),
        responseTransformer: hideSecrets,
      }),
    });
  }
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
