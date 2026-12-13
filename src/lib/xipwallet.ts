import {
  ACT_PATH,
  type ActArguments,
  type CollectibleArguments,
  type CollectibleResult,
  type RequestMessage,
  type SignInResult,
} from './protocol.js';
import config from './sdk.json' with { type: 'json' };
import { XipWalletError, type XipWalletErrorCode } from './xipwallet-error.js';

/**
 * XipWallet in a pop-up for each act a person takes with their wallet on a partner's page, as the
 * package's README gives it. Each act opens the pop-up at once, in the click that calls it, at the
 * app's act page; answers the pop-up's ready with its request
 * (`protocol.ts`), once an argument the partner gives as a promise is in; and settles with the act's
 * result, or rejects with a `XipWalletError`: `refused`, its cause the partner's own, where that
 * promise rejects, the pop-up closed at once. One act runs at a time. The SDK reads a message only from the pop-up it opened, from the app's origin, and
 * posts its request to that origin alone; and it watches the pop-up, so one the person closes
 * settles the act. The apps' origins, the pop-up's size and how often it is watched come from
 * `sdk.json`, and the act page's path from the protocol, which the app's route reads too.
 */

// Written out, not read from `sdk.json`, so the published declarations import no JSON: see
// `ORIGINS`.
/** Where the pop-up opens: XipWallet's app, or its development app on Base Sepolia. */
export type Environment = 'production' | 'development';

/** Each environment's app, from `sdk.json`, which must name every one. */
const ORIGINS: Readonly<Record<Environment, string>> = config.environments;

export interface XipWalletOptions {
  /** `development` opens XipWallet's development app on Base Sepolia; production by default. */
  readonly environment?: Environment;
}

export interface SignInOptions {
  /** The partner's nonce for this sign-in, or a promise of it, such as its server's answer. */
  readonly nonce: string | PromiseLike<string>;
}

export interface CollectibleOptions {
  /** The partner's registered ERC-721 contract. */
  readonly contract: string;
  /** The address the token goes to, or the address allowed to move it. */
  readonly to: string;
  readonly tokenId: bigint;
  /**
   * The partner's server's signed request for this act, as the README gives it, or a promise of it,
   * such as its server's answer; required once the partner's key is registered.
   */
  readonly request?: string | PromiseLike<string>;
}

/** An act's outcome: its result, or why it didn't go. */
type Outcome<T> = { readonly result: T } | { readonly error: XipWalletError };

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TOKEN = /^[\w-]+\.[\w-]+\.[\w-]+$/;
const TRANSACTION_HASH = /^0x[0-9a-fA-F]{64}$/;

/** Whether `value` is an object, read member by member. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** `value` as a sign-in's result; null in any other shape. */
function signInResultOf(value: unknown): SignInResult | null {
  if (!isRecord(value)) return null;
  const { address, token } = value;
  return typeof address === 'string' &&
    ADDRESS.test(address) &&
    typeof token === 'string' &&
    TOKEN.test(token)
    ? { address, token }
    : null;
}

/** `value` as a send's or an approval's result; null in any other shape. */
function collectibleResultOf(value: unknown): CollectibleResult | null {
  if (!isRecord(value)) return null;
  const { transactionHash } = value;
  return typeof transactionHash === 'string' && TRANSACTION_HASH.test(transactionHash)
    ? { transactionHash }
    : null;
}

/** The pop-up's code for an act it didn't take, read as `failed` where it is none of its three. */
function errorCodeOf(value: unknown): XipWalletErrorCode {
  return value === 'declined' || value === 'refused' ? value : 'failed';
}

/** The pop-up's size, from the config, and its place, centred on the page's window. */
function popupFeatures(): string {
  const { width, height } = config.popup;
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  return `popup,width=${width},height=${height},left=${left},top=${top}`;
}

/** An act refused before its pop-up opened, its arguments' own failure left unreported. */
function refusedAtOnce<T>(args: Promise<ActArguments>, code: XipWalletErrorCode): Promise<T> {
  args.catch(() => undefined);
  return Promise.reject(new XipWalletError(code));
}

/** A version 4 UUID's bytes. */
const UUID_BYTES = 16;

/** The four digits a UUID's variant begins with. */
const UUID_VARIANT_DIGITS = '89ab';

/**
 * A request's id as a version 4 UUID writes it, made from `getRandomValues`, which a page that isn't
 * a secure context has and `randomUUID` does not.
 */
function requestId(): string {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(UUID_BYTES)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const variant = UUID_VARIANT_DIGITS.charAt(
    Number.parseInt(hex.charAt(16), 16) % UUID_VARIANT_DIGITS.length,
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}

export class XipWallet {
  private readonly appOrigin: string;
  private popup: Window | null = null;

  constructor({ environment = 'production' }: XipWalletOptions = {}) {
    this.appOrigin = ORIGINS[environment];
  }

  /** Signs the person in, or up, and gives their wallet's address and a token for the page. */
  signIn({ nonce }: SignInOptions): Promise<SignInResult> {
    const args = Promise.resolve(nonce).then((value): ActArguments => ({
      act: 'signIn',
      nonce: value,
    }));
    return this.act(args, signInResultOf);
  }

  /** Sends one of the person's collectibles: the contract's `safeTransferFrom(wallet, to, tokenId)`. */
  sendCollectible(options: CollectibleOptions): Promise<CollectibleResult> {
    return this.act(collectibleArguments('sendCollectible', options), collectibleResultOf);
  }

  /** Approves an address to move one of the person's collectibles: `approve(to, tokenId)`. */
  approveCollectible(options: CollectibleOptions): Promise<CollectibleResult> {
    return this.act(collectibleArguments('approveCollectible', options), collectibleResultOf);
  }

  /**
   * Opens the pop-up for the act `args` names, before anything awaits, and settles with its result
   * as `resultOf` reads it. The request's id is made before the pop-up opens, so that nothing
   * between the open and the listeners can fail it.
   */
  private act<T>(args: Promise<ActArguments>, resultOf: (value: unknown) => T | null): Promise<T> {
    const open = this.popup;
    if (open !== null && !open.closed) {
      open.focus();
      return refusedAtOnce(args, 'busy');
    }
    const id = requestId();
    const popup = window.open(`${this.appOrigin}${ACT_PATH}`, '_blank', popupFeatures());
    if (popup === null) return refusedAtOnce(args, 'blocked');
    this.popup = popup;
    return new Promise<T>((resolve, reject) => {
      let request: RequestMessage | null = null;
      let isReady = false;
      let isConfirmed = false;
      let isSettled = false;
      const finish = (outcome: Outcome<T>): void => {
        if (isSettled) return;
        isSettled = true;
        window.removeEventListener('message', onMessage);
        window.clearInterval(watch);
        if (this.popup === popup) this.popup = null;
        if (!popup.closed) popup.close();
        if ('result' in outcome) resolve(outcome.result);
        else reject(outcome.error);
      };
      /**
       * Posts the request once its arguments are in and the pop-up is ready, and at each ready after.
       * A request the browser can't post, such as one holding a value a page gave that can't be
       * cloned, ends the act refused, as an argument that isn't in shape does.
       */
      const post = (): void => {
        if (!isReady || request === null || isSettled) return;
        try {
          popup.postMessage(request, this.appOrigin);
        } catch (cause: unknown) {
          finish({ error: new XipWalletError('refused', { cause }) });
        }
      };
      const onMessage = (event: MessageEvent): void => {
        if (event.source !== popup || event.origin !== this.appOrigin) return;
        const data: unknown = event.data;
        if (!isRecord(data)) return;
        if (data['type'] === 'xipwallet:ready') {
          isReady = true;
          post();
          return;
        }
        if (data['id'] !== id) return;
        if (data['type'] === 'xipwallet:confirmed') isConfirmed = true;
        if (data['type'] === 'xipwallet:error')
          finish({ error: new XipWalletError(errorCodeOf(data['code'])) });
        if (data['type'] !== 'xipwallet:result') return;
        const result = resultOf(data['result']);
        finish(
          result === null
            ? { error: new XipWalletError(isConfirmed ? 'unknown' : 'failed') }
            : { result },
        );
      };
      const watch = window.setInterval(() => {
        if (popup.closed)
          finish({ error: new XipWalletError(isConfirmed ? 'unknown' : 'declined') });
      }, config.closedPollMs);
      window.addEventListener('message', onMessage);
      args.then(
        (value) => {
          request = { type: 'xipwallet:request', id, ...value };
          post();
        },
        (cause: unknown) => finish({ error: new XipWalletError('refused', { cause }) }),
      );
    });
  }
}

/**
 * A collectible act's arguments, its token id as its decimal digits, once the partner's signed
 * request is in, where it gives one.
 */
function collectibleArguments(
  act: CollectibleArguments['act'],
  { contract, to, tokenId, request }: CollectibleOptions,
): Promise<ActArguments> {
  return Promise.resolve(request).then((signed): CollectibleArguments => ({
    act,
    contract,
    to,
    tokenId: String(tokenId),
    ...(signed === undefined ? {} : { request: signed }),
  }));
}
